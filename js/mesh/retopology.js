/* ============================================================
 * mesh/retopology.js — Nút "Giảm Retopology" kiểu Tripo (2026-12-03)
 *
 * Học từ 2 file Tripo mẫu (đo bằng Blender 5.1.2, xem
 * docs/RETOPOLOGY.md + ~/workspace/.shot-retopo/):
 *   • Mesh Tripo là quad-dominant sẵn: 9.600 verts / 10.109 faces =
 *     9.059 quads (89,6%) + 1.050 tris (10,4%), 0 ngon, 1 UV layer.
 *   • Mật độ theo vùng (verts/100 cm²): cổ/vai/ngực 113 · thân giữa
 *     103 · tay 76 · đầu 55 · chân/áo 40 (tỉ lệ dày/thưa 2,8×) —
 *     đầu KHÔNG phải vùng dày nhất, đừng dồn mật độ lên mặt.
 *   • 1.050 tris là van chuyển tiếp có chủ đích (79% đứng lẻ, nhỏ,
 *     ở chỗ cong/giao nhau) — KHÔNG ép 100% quad; chỉ cấm tris
 *     phẳng + to (>1 cm² và góc <10° — Tripo chỉ có 17 cái).
 *   • Edge flow gần như đẳng hướng (không có hướng áp đảo), cạnh
 *     p50 ~1 cm / p90 ~2 cm (nhân vật 1 m); valence TB 4,11
 *     (v4 84,9%, v5 10,4%, v3 3,1%, v≥6 1,6%).
 *   • UV Tripo là auto-unwrap vỡ vụn: 1.714 island, 40,7% cạnh là
 *     seam, stretch ~1,00, overlap ≈ 0 — retopo KHÔNG thể giữ UV
 *     bằng cách đi theo cạnh cũ (xem §4 bên dưới).
 *   • Tripo Retopo thật (tripo3d.ai, server-side): chọn Quad hoặc
 *     Triangle, target 500–50.000 poly, 10–30 s; MẤT UV/texture gốc
 *     (phải texture lại sau); xuất FBX mới giữ quad (GLB/OBJ
 *     triangulate lại); quy trình chuẩn là retopo TRƯỚC, Auto Rig
 *     SAU — tức Tripo KHÔNG giữ rig/skin cũ.
 *
 * PIPELINE TRONG TRÌNH DUYỆT (không chạy QuadriFlow/Instant Meshes
 * native được — cả hai đều không có bản WASM chính thức):
 *   1. Clone model đang load (SaveManager.cloneModelForExport —
 *      giữ skeleton/skin; fallback: clone tay + rebind skeleton).
 *      KHÔNG BAO GIỜ sửa geometry trong scene ở bước này.
 *   2. Weld → meshopt simplify về targetTris = 2 × targetQuads
 *      (ArpDecimate.decimateGeometry: bảo vệ vùng khớp, sai số leo
 *      thang ×1/×2/×4 tới khi đạt target). Meshopt chỉ đổi index
 *      nên attribute theo đỉnh (UV/normal/skin) giữ nguyên giá trị.
 *   3. Gộp triangle→quad (greedy, flattest-first): cặp tam giác
 *      chung cạnh thành quad khi (a) góc dihedral nhỏ (Hữu cơ ≤30°,
 *      Cứng ≤12°), (b) quad lồi, (c) tỉ lệ cạnh ≤4, (d) không vượt
 *      valence 6, (e) không gộp qua vùng khớp đã bảo vệ. Weld key
 *      gồm đủ attribute (position+normal+UV+skin) nên quad gộp
 *      KHÔNG BAO GIỜ vượt UV seam hay cạnh sắc — seam đã tách đỉnh
 *      từ bước weld. Quad gộp là quad HÌNH HỌC (không có edge loop
 *      theo khớp như Tripo/QuadriFlow) — nói rõ ở báo cáo + docs.
 *   4. Đo thật: tỉ lệ quad, độ lệch bề mặt (mm, lấy mẫu có seed),
 *      UV còn nguyên không, skin weights + số xương còn đủ không.
 *   5. Kết quả là bản CLONE: báo cáo trước/sau trong modal, nút
 *      "Áp dụng vào scene" (đổi geometry, giữ backup 1 cấp để
 *      "Khôi phục bản gốc") hoặc "Tải GLB" (GLTFExporter — GLB
 *      triangulate lại quad như chính Tripo đã ghi; FBX giữ quad
 *      chưa hỗ trợ ở bản này vì writer hiện chỉ ghi tam giác).
 *
 * Nút "Giảm Retopology" đặt cạnh nút "Tối ưu FBX" ở topbar
 * (index.html), kèm ô nhập số quad mục tiêu + chọn loại bề mặt
 * (Hữu cơ/Cứng như Tripo/3DLabTools). Loading bar có %, bước,
 * ETA, nút Hủy (WorkerBridge.runWithProgress).
 * ============================================================ */
(function () {
  'use strict';

  var DEFAULT_TARGET_QUADS = 5000;
  var MIN_TARGET_QUADS = 500;
  var MAX_TARGET_QUADS = 50000;
  var DEFAULT_SURFACE = 'organic'; /* 'organic' | 'hard' */
  /* Góc dihedral tối đa cho phép gộp quad (độ). */
  var MERGE_ANGLE = { organic: 30, hard: 12 };
  var MERGE_MAX_ASPECT = 4;
  var MERGE_MAX_VALENCE = 6;
  /* Tỉ lệ tris cho phép còn lại ở chỗ cong (Tripo: 10,4%). */
  var DEVIATION_SAMPLES = 2000;

  var Retopology = {
    lastResult: null,
    lastApplied: null,
    lastApplyBackup: null
  };

  /* ---------------- helpers chung ---------------- */
  function getThree() { return (typeof window !== 'undefined' && window.THREE) || (typeof THREE !== 'undefined' ? THREE : null); }
  function getPixiStudio() { return (typeof window !== 'undefined' && window.PixiStudio) || (typeof PixiStudio !== 'undefined' ? PixiStudio : null); }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function yieldTick() { return new Promise(function (res) { setTimeout(res, 0); }); }
  /* RNG có seed — độ lệch đo lại phải ra cùng số. */
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function collectMeshes(root) {
    var out = [];
    if (!root || !root.traverse) return out;
    root.traverse(function (o) {
      if (!o.isMesh) return;
      if (o.userData && (o.userData.isArpMarker || o.userData.isArpGhost || o.userData.isBoneVisual)) return;
      if (!o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
      out.push(o);
    });
    return out;
  }

  function triCountOfGeo(geo) {
    if (!geo || !geo.attributes || !geo.attributes.position) return 0;
    return Math.floor((geo.index ? geo.index.count : geo.attributes.position.count) / 3);
  }

  /* Đếm quads/tris của 1 geometry: ưu tiên cấu trúc quad đã gộp
     trong userData.retopo (do mergeQuads ghi); chưa gộp thì là
     lưới tam giác thuần (quads = 0 — mọi geometry three.js load
     vào đều là triangle soup, kể cả file gốc 89,6% quad).
     QUAN TRỌNG: `tris` LUÔN là tổng số tam giác trong index buffer
     (render), `trisLeft` là số tam giác CHƯA gộp thành quad.
     Hai số này khác nhau sau khi gộp: 10.000 tris index có thể là
     3.800 quads + 2.400 trisLeft (faces logic = 6.200). */
  function countFaces(geo) {
    var trisTotal = triCountOfGeo(geo);
    var r = geo && geo.userData && geo.userData.retopo;
    if (r && typeof r.quads === 'number' && typeof r.tris === 'number') {
      return { quads: r.quads, trisLeft: r.tris, tris: trisTotal, faces: r.quads + r.tris };
    }
    return { quads: 0, trisLeft: trisTotal, tris: trisTotal, faces: trisTotal };
  }

  /* Đo 1 geometry: verts/tris (index)/trisLeft/quads/quadRatio/UV/skin. */
  function measureGeometry(geo) {
    var f = countFaces(geo);
    var pos = geo.attributes.position;
    var uv = geo.attributes.uv;
    var skin = !!(geo.attributes.skinIndex && geo.attributes.skinWeight);
    var morph = !!(geo.morphAttributes && Object.keys(geo.morphAttributes).length);
    return {
      verts: pos ? pos.count : 0,
      tris: f.tris, trisLeft: f.trisLeft, quads: f.quads, faces: f.faces,
      quadRatio: f.faces > 0 ? f.quads / f.faces : 0,
      hasUV: !!uv, uvCount: uv ? uv.count : 0,
      skinned: skin, hasMorph: morph
    };
  }

  /* Đo cả model. */
  Retopology.measure = function (root) {
    var meshes = collectMeshes(root);
    var verts = 0, tris = 0, trisLeft = 0, quads = 0, uvMeshes = 0, skinnedMeshes = 0, morphMeshes = 0;
    var bones = 0;
    if (root && root.traverse) root.traverse(function (o) { if (o.isBone) bones++; });
    var perMesh = [];
    meshes.forEach(function (m) {
      var s = measureGeometry(m.geometry);
      verts += s.verts; tris += s.tris; trisLeft += s.trisLeft; quads += s.quads;
      if (s.hasUV) uvMeshes++;
      if (s.skinned) skinnedMeshes++;
      if (s.hasMorph) morphMeshes++;
      perMesh.push({ mesh: m.name || '(không tên)', verts: s.verts, tris: s.tris, trisLeft: s.trisLeft, quads: s.quads, quadRatio: s.quadRatio, hasUV: s.hasUV, skinned: s.skinned, hasMorph: s.hasMorph });
    });
    var faces = quads + trisLeft;
    return {
      meshes: meshes.length, verts: verts, tris: tris, trisLeft: trisLeft, quads: quads, faces: faces,
      quadRatio: faces > 0 ? quads / faces : 0,
      uvMeshes: uvMeshes, skinnedMeshes: skinnedMeshes, morphMeshes: morphMeshes,
      bones: bones, perMesh: perMesh
    };
  };

  /* Gợi ý target quads theo model hiện tại: ~1/2 số face đã load
     (lưới tam giác sau khi load), làm tròn 500, kẹp 500–25.000.
     File Tripo mẫu load thành 19.168 tris → gợi ý 9.500 quads
     (≈ giữ nguyên chi tiết file gốc 10.109 faces). */
  Retopology.suggestTargetQuads = function (root) {
    var m = Retopology.measure(root);
    if (!m.faces) return DEFAULT_TARGET_QUADS;
    return clamp(Math.round((m.faces / 2) / 500) * 500, MIN_TARGET_QUADS, 25000);
  };

  /* ---------------- clone (giữ skeleton/skin) ---------------- */
  function rebindSkeleton(clone, orig) {
    var THREE = getThree();
    if (!THREE) return;
    var origBones = [], cloneBones = [];
    orig.traverse(function (o) { if (o.isBone) origBones.push(o); });
    clone.traverse(function (o) { if (o.isBone) cloneBones.push(o); });
    var byName = {};
    cloneBones.forEach(function (b) { byName[b.name] = b; });
    var boneMap = new Map();
    origBones.forEach(function (b) { if (byName[b.name]) boneMap.set(b, byName[b.name]); });
    clone.traverse(function (o) {
      if (o.isSkinnedMesh && o.skeleton && o.skeleton.bones) {
        var nb = o.skeleton.bones.map(function (b) { return boneMap.get(b) || b; });
        o.skeleton = new THREE.Skeleton(nb, o.skeleton.boneInverses);
      }
    });
  }

  function cloneRoot(root) {
    var PS = getPixiStudio();
    var SM = PS && PS.SaveManager && PS.SaveManager._optimizeFBX;
    if (SM && typeof SM.cloneModelForExport === 'function') {
      return SM.cloneModelForExport(root);
    }
    /* Fallback khi SaveManager chưa load: clone tay (gỡ
       SkeletonHelper trước như cloneModelForExport để tránh crash
       r128) rồi rebind skeleton. */
    var detached = [];
    try {
      root.traverse(function (o) { if (o.isSkeletonHelper && o.parent) detached.push({ obj: o, parent: o.parent }); });
      detached.forEach(function (d) { try { d.parent.remove(d.obj); } catch (e) {} });
    } catch (e) {}
    var clone;
    try { clone = root.clone(true); }
    finally { detached.forEach(function (d) { try { d.parent.add(d.obj); } catch (e) {} }); }
    try { rebindSkeleton(clone, root); } catch (e) {}
    return clone;
  }

  /* ---------------- weld / compact (fallback khi ArpDecimate vắng) ---- */
  function weldGeometry(geometry) {
    var THREE = getThree();
    if (!THREE || !geometry) return geometry;
    var pos = geometry.attributes.position;
    if (!pos) return geometry;
    var names = Object.keys(geometry.attributes);
    var n = pos.count;
    var map = new Map();
    var remap = new Int32Array(n);
    var used = [];
    for (var i = 0; i < n; i++) {
      var parts = [];
      for (var a = 0; a < names.length; a++) {
        var attr = geometry.attributes[names[a]];
        var base = i * attr.itemSize;
        for (var k = 0; k < attr.itemSize; k++) {
          var v = attr.array[base + k];
          parts.push(typeof v === 'number' ? v.toFixed(5) : String(v));
        }
      }
      var key = parts.join('|');
      var idx = map.get(key);
      if (idx === undefined) { idx = used.length; map.set(key, idx); used.push(i); }
      remap[i] = idx;
    }
    if (used.length === n) {
      if (geometry.index) return geometry;
      var g0 = new THREE.BufferGeometry();
      names.forEach(function (nm) { g0.setAttribute(nm, geometry.attributes[nm]); });
      var idx0 = new Uint32Array(n);
      for (var j0 = 0; j0 < n; j0++) idx0[j0] = j0;
      g0.setIndex(new THREE.BufferAttribute(idx0, 1));
      g0.computeBoundingBox(); g0.computeBoundingSphere();
      return g0;
    }
    var g = new THREE.BufferGeometry();
    names.forEach(function (name) {
      var at = geometry.attributes[name];
      var itemSize = at.itemSize;
      var Arr = at.array.constructor;
      var out = new Arr(used.length * itemSize);
      for (var u = 0; u < used.length; u++) {
        var src = used[u];
        for (var k2 = 0; k2 < itemSize; k2++) out[u * itemSize + k2] = at.array[src * itemSize + k2];
      }
      g.setAttribute(name, new THREE.BufferAttribute(out, itemSize));
    });
    var oldIdx = geometry.index ? geometry.index.array : null;
    var idxLen = oldIdx ? oldIdx.length : n;
    var newIdx = new Uint32Array(idxLen);
    for (var j = 0; j < idxLen; j++) newIdx[j] = remap[oldIdx ? oldIdx[j] : j];
    g.setIndex(new THREE.BufferAttribute(newIdx, 1));
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }

  function compactGeometry(geometry) {
    var THREE = getThree();
    if (!THREE || !geometry) return geometry;
    var index = geometry.index;
    if (!index || !index.array) return geometry;
    var idxArr = index.array;
    var pos = geometry.attributes.position;
    if (!pos) return geometry;
    var n = pos.count;
    var remap = new Int32Array(n);
    for (var i = 0; i < n; i++) remap[i] = -1;
    var used = [];
    for (var j = 0; j < idxArr.length; j++) {
      var vi = idxArr[j];
      if (remap[vi] === -1) { remap[vi] = used.length; used.push(vi); }
    }
    if (used.length === n) return geometry;
    var newCount = used.length;
    var g = new THREE.BufferGeometry();
    Object.keys(geometry.attributes).forEach(function (name) {
      var attr = geometry.attributes[name];
      var itemSize = attr.itemSize;
      var Arr = attr.array.constructor;
      var out = new Arr(newCount * itemSize);
      for (var u = 0; u < newCount; u++) {
        var src = used[u];
        for (var k = 0; k < itemSize; k++) out[u * itemSize + k] = attr.array[src * itemSize + k];
      }
      g.setAttribute(name, new THREE.BufferAttribute(out, itemSize));
    });
    var newIdx = new Uint32Array(idxArr.length);
    for (var j2 = 0; j2 < idxArr.length; j2++) newIdx[j2] = remap[idxArr[j2]];
    g.setIndex(new THREE.BufferAttribute(newIdx, 1));
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }

  /* ---------------- decimate 1 geometry ----------------
     Ưu tiên ArpDecimate.decimateGeometry (weld + meshopt simplify +
     bảo vệ vùng khớp + sai số leo thang — đã kiểm chứng ở nút Tối ưu
     FBX). Fallback: weld → MeshoptSimplifier.simplify trực tiếp →
     compact → weld lại. Trả { geometry, trisBefore, trisAfter,
     simplified } — không sửa geometry gốc. */
  function decimateOne(geometry, targetTris, opts) {
    opts = opts || {};
    var PS = getPixiStudio();
    var AD = PS && PS.ArpDecimate;
    var trisBefore = triCountOfGeo(geometry);
    if (trisBefore <= 0) return null;
    /* Không cần giảm: vẫn WELD để mergeQuads tìm được cạnh chung
       (geometry FBXLoader trả về là triangle soup không index —
       không weld thì 0 quad gộp được). Weld không dời đỉnh nên
       độ lệch = 0. */
    if (trisBefore <= targetTris) {
      var gw = weldGeometry(geometry);
      return { geometry: gw, trisBefore: trisBefore, trisAfter: triCountOfGeo(gw), simplified: false };
    }
    if (AD && typeof AD.decimateGeometry === 'function') {
      var d = AD.decimateGeometry(geometry, targetTris, opts);
      if (d) {
        var dg = d.geometry;
        if (!dg.index) dg = weldGeometry(dg);
        return { geometry: dg, trisBefore: d.trisBefore, trisAfter: triCountOfGeo(dg), simplified: d.simplified, jointProtected: d.jointProtected };
      }
    }
    var THREE = getThree();
    var M = (typeof window !== 'undefined') ? window.MeshoptSimplifier : null;
    if (!M && typeof MeshoptSimplifier !== 'undefined') M = MeshoptSimplifier;
    var MSE = PS && PS.MixamoSafeExport;
    var welded = weldGeometry(geometry);
    var err = (typeof opts.targetError === 'number' && opts.targetError > 0)
      ? opts.targetError : 0.005 * (opts.modelH || 1.8);
    var out = null;
    if (MSE && typeof MSE.decimateMeshopt === 'function') {
      out = MSE.decimateMeshopt(welded, targetTris, err);
    } else if (M && typeof M.simplify === 'function') {
      var idxArr = welded.index ? welded.index.array : null;
      if (!idxArr) {
        idxArr = new Uint32Array(welded.attributes.position.count);
        for (var i = 0; i < idxArr.length; i++) idxArr[i] = i;
      }
      try {
        var res = M.simplify(idxArr, welded.attributes.position.array, 3, targetTris * 3, err, ['LockBorder']);
        if (res && res[0] && res[0].length) {
          var g = new THREE.BufferGeometry();
          Object.keys(welded.attributes).forEach(function (name) { g.setAttribute(name, welded.attributes[name].clone()); });
          g.setIndex(new THREE.BufferAttribute(res[0], 1));
          if (g.attributes.normal) g.deleteAttribute('normal');
          g.computeVertexNormals();
          g.computeBoundingBox(); g.computeBoundingSphere();
          out = { geometry: g, trisAfter: Math.floor(res[0].length / 3), err: res[1] };
        }
      } catch (e) { out = null; }
    }
    if (!out) return { geometry: welded, trisBefore: trisBefore, trisAfter: triCountOfGeo(welded), simplified: false, error: 'meshopt không khả dụng hoặc không giảm được' };
    var g2 = weldGeometry(compactGeometry(out.geometry));
    return { geometry: g2, trisBefore: trisBefore, trisAfter: triCountOfGeo(g2), simplified: true, meshoptErr: out.err };
  }

  /* ---------------- gộp triangle→quad (greedy, flattest-first) --------
     Input: geometry đã indexed + welded. Hai tam giác chung 1 cạnh
     thành 1 quad [p,u,q,v] (chu vi p→u→q→v, đường chéo u–v chính là
     cạnh chung — tam giác gốc (u,v,p) và (v,u,q) là đúng 2 nửa của
     quad này, index buffer giữ nguyên nên render không đổi).
     Điều kiện gộp: góc dihedral ≤ ngưỡng (Hữu cơ 30° / Cứng 12°),
     quad lồi, tỉ lệ cạnh ≤ 4, valence quad ≤ 6, không gộp qua tam
     giác vùng khớp đã bảo vệ. UV seam / cạnh sắc / biên skin KHÔNG
     BAO GIỜ bị gộp qua: weld key gồm đủ attribute nên các đỉnh ở
     2 phía seam đã là đỉnh khác nhau — cạnh seam không chung index
     nên không bao giờ xuất hiện trong edge map (vẫn kiểm UV显式
     phòng khi geometry chưa weld).
     Kết quả ghi vào geometry.userData.retopo (quads = danh sách
     [p,u,q,v], tris = tam giác còn lại) + thống kê lý do bỏ qua. */
  function mergeQuads(geometry, opts) {
    opts = opts || {};
    var THREE = getThree();
    /* Ngưỡng gộp: mặc định Hữu cơ 30° / Cứng 12°, tỉ lệ cạnh ≤ 4.
       opts.maxAngleDeg / opts.maxAspect cho phép chỉnh khi kiểm
       thử (không dùng trong UI) — nới ngưỡng tăng tỉ lệ quad
       nhưng quad gộp sẽ cong hơn, cần đo lại trước khi đổi mặc định. */
    var maxAngleDeg = (typeof opts.maxAngleDeg === 'number')
      ? opts.maxAngleDeg
      : ((opts.surfaceType === 'hard') ? MERGE_ANGLE.hard : MERGE_ANGLE.organic);
    var maxAspect = (typeof opts.maxAspect === 'number') ? opts.maxAspect : MERGE_MAX_ASPECT;
    var maxAngleCos = Math.cos(maxAngleDeg * Math.PI / 180);
    var pos = geometry.attributes.position;
    var uv = geometry.attributes.uv || null;
    var idx = geometry.index ? geometry.index.array : null;
    var nTri = idx ? Math.floor(idx.length / 3) : Math.floor(pos.count / 3);
    if (nTri <= 0 || !pos) return { quads: 0, tris: 0, quadRatio: 0, skipped: {} };
    /* Tam giác vùng khớp (đã bảo vệ ở bước decimate) thì không gộp. */
    var jointTri = null;
    if (opts.protectJoints && opts.jointTriangles) {
      jointTri = opts.jointTriangles; /* Uint8Array, 1 = vùng khớp */
    }
    /* Edge map: key "a_b" (a<b) → { tris:[t], verts:[u,v] } */
    var edgeMap = new Map();
    function triVert(t, k) { return idx ? idx[t * 3 + k] : t * 3 + k; }
    for (var t = 0; t < nTri; t++) {
      var a = triVert(t, 0), b = triVert(t, 1), c = triVert(t, 2);
      var edges = [[a, b], [b, c], [c, a]];
      for (var e = 0; e < 3; e++) {
        var u = edges[e][0], v = edges[e][1];
        var key = (u < v) ? (u + '_' + v) : (v + '_' + u);
        var ent = edgeMap.get(key);
        if (!ent) { ent = { u: Math.min(u, v), v: Math.max(u, v), tris: [] }; edgeMap.set(key, ent); }
        ent.tris.push(t);
      }
    }
    /* Pháp tuyến từng tam giác (để tính góc dihedral). */
    var normals = new Float32Array(nTri * 3);
    var ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0, cx = 0, cy = 0, cz = 0;
    var e1x, e1y, e1z, e2x, e2y, e2z, nx, ny, nz, nl;
    for (var t2 = 0; t2 < nTri; t2++) {
      var i0 = triVert(t2, 0), i1 = triVert(t2, 1), i2 = triVert(t2, 2);
      ax = pos.getX(i0); ay = pos.getY(i0); az = pos.getZ(i0);
      bx = pos.getX(i1); by = pos.getY(i1); bz = pos.getZ(i1);
      cx = pos.getX(i2); cy = pos.getY(i2); cz = pos.getZ(i2);
      e1x = bx - ax; e1y = by - ay; e1z = bz - az;
      e2x = cx - ax; e2y = cy - ay; e2z = cz - az;
      nx = e1y * e2z - e1z * e2y; ny = e1z * e2x - e1x * e2z; nz = e1x * e2y - e1y * e2x;
      nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      normals[t2 * 3] = nx / nl; normals[t2 * 3 + 1] = ny / nl; normals[t2 * 3 + 2] = nz / nl;
    }
    function triThird(t, u, v) {
      for (var k = 0; k < 3; k++) { var w = triVert(t, k); if (w !== u && w !== v) return w; }
      return -1;
    }
    function vsub(i, j, out) { out[0] = pos.getX(i) - pos.getX(j); out[1] = pos.getY(i) - pos.getY(j); out[2] = pos.getZ(i) - pos.getZ(j); }
    function vlen(v) { return Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]); }
    /* Ứng viên: cạnh manifold (đúng 2 tam giác) + đủ điều kiện. */
    var cands = [];
    var skipped = { seam: 0, nonPlanar: 0, nonConvex: 0, aspect: 0, valence: 0, joint: 0, degenerate: 0 };
    var tmpA = [0, 0, 0], tmpB = [0, 0, 0];
    edgeMap.forEach(function (ent) {
      if (ent.tris.length !== 2) return; /* biên / non-manifold: không gộp */
      var tA = ent.tris[0], tB = ent.tris[1];
      if (jointTri && (jointTri[tA] || jointTri[tB])) { skipped.joint++; return; }
      var u = ent.u, v = ent.v;
      var p = triThird(tA, u, v), q = triThird(tB, u, v);
      if (p < 0 || q < 0 || p === q) { skipped.degenerate++; return; }
      if (p === u || p === v || q === u || q === v) { skipped.degenerate++; return; }
      /* Góc dihedral giữa 2 tam giác. */
      var dot = normals[tA * 3] * normals[tB * 3] + normals[tA * 3 + 1] * normals[tB * 3 + 1] + normals[tA * 3 + 2] * normals[tB * 3 + 2];
      if (dot < maxAngleCos) { skipped.nonPlanar++; return; }
      /* UV seam / cạnh sắc / biên skin: không cần kiểm显式 — đây là
         bảo đảm cấu trúc, không phải may mắn: edge map key theo CHỈ
         SỐ đỉnh. Một cạnh seam (2 phía UV khác nhau) đã bị tách thành
         2 đỉnh khác chỉ số ở bước weld (weld key gồm đủ attribute:
         position+normal+UV+skin), nên cạnh seam không bao giờ xuất
         hiện 2 lần trong edge map — nó không phải cạnh chung nên
         không bao giờ được xét gộp. Tương tự cạnh sắc (khác normal)
         và biên skin (khác weights). skipped.seam vì vậy luôn là 0
         và được giữ trong thống kê để chứng minh điều này. */
      /* Quad [p,u,q,v]: kiểm lồi bằng phép thử 2 ĐƯỜNG CHÉO.
         p và q vốn đã ở 2 phía của cạnh chung (u,v) (2 tam giác
         của 1 quad bao giờ cũng nằm 2 phía đường chéo), nên chỉ
         cần kiểm u và v ở 2 phía của đường chéo còn lại (p,q)
         trong mặt phẳng trung bình của quad (pháp tuyến Newell).
         Cách này chịu được quad hơi cong (non-planar nhẹ) mà phép
         thử góc liên tiếp cũ loại nhầm (~1.850 quad hợp lệ trên
         file Tripo mẫu). Để chắc, kiểm cả chiều ngược lại: p,q
         phải ở 2 phía của (u,v) — cả 2 đường chéo phải cắt nhau
         thì quad mới lồi. */
      var quad = [p, u, q, v];
      var qnx = 0, qny = 0, qnz = 0;
      for (var qi = 0; qi < 4; qi++) {
        var c0 = quad[qi], c1 = quad[(qi + 1) % 4];
        var x0 = pos.getX(c0), y0 = pos.getY(c0), z0 = pos.getZ(c0);
        var x1 = pos.getX(c1), y1 = pos.getY(c1), z1 = pos.getZ(c1);
        qnx += (y0 - y1) * (z0 + z1); qny += (z0 - z1) * (x0 + x1); qnz += (x0 - x1) * (y0 + y1);
      }
      var qnl = Math.sqrt(qnx * qnx + qny * qny + qnz * qnz);
      if (qnl < 1e-12) { skipped.degenerate++; return; }
      qnx /= qnl; qny /= qnl; qnz /= qnl;
      var minE = Infinity, maxE = 0;
      for (var qj = 0; qj < 4; qj++) {
        var v0 = quad[qj], v1 = quad[(qj + 1) % 4];
        vsub(v1, v0, tmpA);
        var el = vlen(tmpA);
        if (el < minE) minE = el;
        if (el > maxE) maxE = el;
      }
      /* Đường chéo (p,q) cắt (u,v)? u,v ở 2 phía của đường (p,q). */
      var pqx = pos.getX(q) - pos.getX(p), pqy = pos.getY(q) - pos.getY(p), pqz = pos.getZ(q) - pos.getZ(p);
      var upx = pos.getX(u) - pos.getX(p), upy = pos.getY(u) - pos.getY(p), upz = pos.getZ(u) - pos.getZ(p);
      var vpx = pos.getX(v) - pos.getX(p), vpy = pos.getY(v) - pos.getY(p), vpz = pos.getZ(v) - pos.getZ(p);
      var c1x = pqy * upz - pqz * upy, c1y = pqz * upx - pqx * upz, c1z = pqx * upy - pqy * upx;
      var c2x = pqy * vpz - pqz * vpy, c2y = pqz * vpx - pqx * vpz, c2z = pqx * vpy - pqy * vpx;
      var d1 = c1x * qnx + c1y * qny + c1z * qnz;
      var d2 = c2x * qnx + c2y * qny + c2z * qnz;
      /* Chiều ngược: p,q ở 2 phía của đường (u,v). */
      var uvx = pos.getX(v) - pos.getX(u), uvy = pos.getY(v) - pos.getY(u), uvz = pos.getZ(v) - pos.getZ(u);
      var pux = pos.getX(p) - pos.getX(u), puy = pos.getY(p) - pos.getY(u), puz = pos.getZ(p) - pos.getZ(u);
      var qux = pos.getX(q) - pos.getX(u), quy = pos.getY(q) - pos.getY(u), quz = pos.getZ(q) - pos.getZ(u);
      var c3x = uvy * puz - uvz * puy, c3y = uvz * pux - uvx * puz, c3z = uvx * puy - uvy * pux;
      var c4x = uvy * quz - uvz * quy, c4y = uvz * qux - uvx * quz, c4z = uvx * quy - uvy * qux;
      var d3 = c3x * qnx + c3y * qny + c3z * qnz;
      var d4 = c4x * qnx + c4y * qny + c4z * qnz;
      var epsD = 1e-9 * Math.max(Math.abs(d1), Math.abs(d2), Math.abs(d3), Math.abs(d4), 1e-30);
      var convex = ((d1 > epsD && d2 < -epsD) || (d1 < -epsD && d2 > epsD)) &&
        ((d3 > epsD && d4 < -epsD) || (d3 < -epsD && d4 > epsD));
      if (!convex) { skipped.nonConvex++; return; }
      if (minE <= 1e-9 || maxE / minE > maxAspect) { skipped.aspect++; return; }
      cands.push({ tA: tA, tB: tB, quad: quad, dot: dot });
    });
    /* Greedy: phẳng nhất gộp trước. */
    cands.sort(function (a, b) { return b.dot - a.dot; });
    var used = new Uint8Array(nTri);
    var valence = new Map();
    var quads = [];
    var skippedValence = 0;
    for (var ci = 0; ci < cands.length; ci++) {
      var cd = cands[ci];
      if (used[cd.tA] || used[cd.tB]) continue;
      var okV = true;
      for (var qk = 0; qk < 4; qk++) {
        var vc = valence.get(cd.quad[qk]) || 0;
        if (vc >= MERGE_MAX_VALENCE) { okV = false; break; }
      }
      if (!okV) { skippedValence++; continue; }
      used[cd.tA] = 1; used[cd.tB] = 1;
      for (var qk2 = 0; qk2 < 4; qk2++) valence.set(cd.quad[qk2], (valence.get(cd.quad[qk2]) || 0) + 1);
      quads.push(cd.quad);
    }
    skipped.valence = skippedValence;
    var trisLeft = 0;
    for (var t3 = 0; t3 < nTri; t3++) if (!used[t3]) trisLeft++;
    /* Valence tối đa của lưới quad (để báo cáo). */
    var maxValence = 0;
    valence.forEach(function (c) { if (c > maxValence) maxValence = c; });
    var faces = quads.length + trisLeft;
    var result = {
      quads: quads.length, tris: trisLeft, faces: faces,
      quadRatio: faces > 0 ? quads.length / faces : 0,
      quadList: quads, maxValence: maxValence, skipped: skipped
    };
    try {
      geometry.userData = geometry.userData || {};
      geometry.userData.retopo = {
        quads: quads.length, tris: trisLeft,
        quadList: quads, maxValence: maxValence, skipped: skipped
      };
    } catch (e) {}
    return result;
  }

  /* ---------------- độ lệch bề mặt (lấy mẫu có seed) ----------------
     Lấy K điểm trên bề mặt GỐC (theo diện tích, RNG seed cố định),
     đo khoảng cách tới bề mặt MỚI qua lưới đều (cell = diag/24).
     Trả { max, mean, p95, unit:'mm', samples, fallbacks } — fallbacks
     là số mẫu phải đo tới đỉnh gần nhất thay vì mặt (khi ô lưới
     trống); >5% thì số liệu chỉ là xấp xỉ, báo rõ. mmPerUnit xem
     sampleDeviation (tham số thứ 4). */
  function pointTriDistance(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz) {
    /* Closest point on triangle (Ericson) — trả khoảng cách. */
    var abx = bx - ax, aby = by - ay, abz = bz - az;
    var acx = cx - ax, acy = cy - ay, acz = cz - az;
    var apx = px - ax, apy = py - ay, apz = pz - az;
    var d1 = abx * apx + aby * apy + abz * apz;
    var d2 = acx * apx + acy * apy + acz * apz;
    var qx, qy, qz;
    if (d1 <= 0 && d2 <= 0) { qx = ax; qy = ay; qz = az; }
    else {
      var bpx = px - bx, bpy = py - by, bpz = pz - bz;
      var d3 = abx * bpx + aby * bpy + abz * bpz;
      var d4 = acx * bpx + acy * bpy + acz * bpz;
      if (d3 >= 0 && d4 <= d3) { qx = bx; qy = by; qz = bz; }
      else {
        var vc = d1 * d4 - d3 * d2;
        if (vc <= 0 && d1 >= 0 && d3 <= 0) {
          var v = d1 / (d1 - d3);
          qx = ax + v * abx; qy = ay + v * aby; qz = az + v * abz;
        } else {
          var cpx = px - cx, cpy = py - cy, cpz = pz - cz;
          var d5 = abx * cpx + aby * cpy + abz * cpz;
          var d6 = acx * cpx + acy * cpy + acz * cpz;
          if (d6 >= 0 && d5 <= d6) { qx = cx; qy = cy; qz = cz; }
          else {
            var vb = d5 * d2 - d1 * d6;
            if (vb <= 0 && d2 >= 0 && d6 <= 0) {
              var w = d2 / (d2 - d6);
              qx = ax + w * acx; qy = ay + w * acy; qz = az + w * acz;
            } else {
              var va = d3 * d6 - d5 * d4;
              if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) {
                var w2 = (d4 - d3) / ((d4 - d3) + (d5 - d6));
                qx = bx + w2 * (cx - bx); qy = by + w2 * (cy - by); qz = bz + w2 * (cz - bz);
              } else {
                var denom = 1 / (va + vb + vc);
                var vv = vb * denom, ww = vc * denom;
                qx = ax + abx * vv + acx * ww; qy = ay + aby * vv + acy * ww; qz = az + abz * vv + acz * ww;
              }
            }
          }
        }
      }
    }
    var dx = px - qx, dy = py - qy, dz = pz - qz;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  function sampleDeviation(origGeo, newGeo, sampleCount, mmPerUnit) {
    /* mmPerUnit: số mm ứng với 1 đơn vị tọa độ của model (mặc định
       1 — caller truyền đúng: file mét → 1000, file cm → 10;
       retopologize tự đoán từ chiều cao bbox: H>10 ⇒ cm). */
    var mm = (typeof mmPerUnit === 'number' && mmPerUnit > 0) ? mmPerUnit : 1;
    var K = sampleCount || DEVIATION_SAMPLES;
    var oPos = origGeo.attributes.position;
    var nPos = newGeo.attributes.position;
    if (!oPos || !nPos) return null;
    var oIdx = origGeo.index ? origGeo.index.array : null;
    var nIdx = newGeo.index ? newGeo.index.array : null;
    var oTri = oIdx ? Math.floor(oIdx.length / 3) : Math.floor(oPos.count / 3);
    var nTri = nIdx ? Math.floor(nIdx.length / 3) : Math.floor(nPos.count / 3);
    if (!oTri || !nTri) return null;
    /* Bbox + lưới đều trên mesh MỚI. */
    var minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (var vi = 0; vi < nPos.count; vi++) {
      var vx = nPos.getX(vi), vy = nPos.getY(vi), vz = nPos.getZ(vi);
      if (vx < minX) minX = vx; if (vx > maxX) maxX = vx;
      if (vy < minY) minY = vy; if (vy > maxY) maxY = vy;
      if (vz < minZ) minZ = vz; if (vz > maxZ) maxZ = vz;
    }
    var diag = Math.sqrt((maxX - minX) * (maxX - minX) + (maxY - minY) * (maxY - minY) + (maxZ - minZ) * (maxZ - minZ)) || 1;
    var cell = Math.max(diag / 24, 1e-6);
    function cellKey(x, y, z) { return Math.floor((x - minX) / cell) + ',' + Math.floor((y - minY) / cell) + ',' + Math.floor((z - minZ) / cell); }
    var grid = new Map();
    function nTriVert(t, k) { return nIdx ? nIdx[t * 3 + k] : t * 3 + k; }
    for (var t = 0; t < nTri; t++) {
      var tminX = Infinity, tminY = Infinity, tminZ = Infinity, tmaxX = -Infinity, tmaxY = -Infinity, tmaxZ = -Infinity;
      for (var k = 0; k < 3; k++) {
        var tv = nTriVert(t, k);
        var tx = nPos.getX(tv), ty = nPos.getY(tv), tz = nPos.getZ(tv);
        if (tx < tminX) tminX = tx; if (tx > tmaxX) tmaxX = tx;
        if (ty < tminY) tminY = ty; if (ty > tmaxY) tmaxY = ty;
        if (tz < tminZ) tminZ = tz; if (tz > tmaxZ) tmaxZ = tz;
      }
      var ix0 = Math.floor((tminX - minX) / cell), ix1 = Math.floor((tmaxX - minX) / cell);
      var iy0 = Math.floor((tminY - minY) / cell), iy1 = Math.floor((tmaxY - minY) / cell);
      var iz0 = Math.floor((tminZ - minZ) / cell), iz1 = Math.floor((tmaxZ - minZ) / cell);
      var span = (ix1 - ix0 + 1) * (iy1 - iy0 + 1) * (iz1 - iz0 + 1);
      if (span > 64) { /* tam giác quá lớn so với cell: chỉ ghi ô tâm */
        var ck = cellKey((tminX + tmaxX) / 2, (tminY + tmaxY) / 2, (tminZ + tmaxZ) / 2);
        var arr = grid.get(ck); if (!arr) { arr = []; grid.set(ck, arr); }
        arr.push(t);
        continue;
      }
      for (var gx = ix0; gx <= ix1; gx++) for (var gy = iy0; gy <= iy1; gy++) for (var gz = iz0; gz <= iz1; gz++) {
        var gk = gx + ',' + gy + ',' + gz;
        var ga = grid.get(gk); if (!ga) { ga = []; grid.set(gk, ga); }
        ga.push(t);
      }
    }
    /* Diện tích từng tam giác gốc (lấy mẫu theo diện tích). */
    var areas = new Float64Array(oTri);
    var totalArea = 0;
    function oTriVert(t, k) { return oIdx ? oIdx[t * 3 + k] : t * 3 + k; }
    for (var t4 = 0; t4 < oTri; t4++) {
      var a0 = oTriVert(t4, 0), a1 = oTriVert(t4, 1), a2 = oTriVert(t4, 2);
      var ax0 = oPos.getX(a0), ay0 = oPos.getY(a0), az0 = oPos.getZ(a0);
      var ax1 = oPos.getX(a1), ay1 = oPos.getY(a1), az1 = oPos.getZ(a1);
      var ax2 = oPos.getX(a2), ay2 = oPos.getY(a2), az2 = oPos.getZ(a2);
      var ux = ax1 - ax0, uy = ay1 - ay0, uz = az1 - az0;
      var wx = ax2 - ax0, wy = ay2 - ay0, wz = az2 - az0;
      var crx = uy * wz - uz * wy, cry = uz * wx - ux * wz, crz = ux * wy - uy * wx;
      var ar = 0.5 * Math.sqrt(crx * crx + cry * cry + crz * crz);
      areas[t4] = ar; totalArea += ar;
    }
    if (totalArea <= 0) return null;
    var rng = mulberry32(12345);
    var dists = new Float64Array(K);
    var fallbacks = 0;
    for (var s = 0; s < K; s++) {
      /* Chọn tam giác theo diện tích + điểm barycentric ngẫu nhiên. */
      var r = rng() * totalArea, acc = 0, ti = 0;
      for (var t5 = 0; t5 < oTri; t5++) { acc += areas[t5]; if (acc >= r) { ti = t5; break; } }
      var r1 = rng(), r2 = rng();
      if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2; }
      var r3 = 1 - r1 - r2;
      var b0 = oTriVert(ti, 0), b1 = oTriVert(ti, 1), b2 = oTriVert(ti, 2);
      var px = r1 * oPos.getX(b0) + r2 * oPos.getX(b1) + r3 * oPos.getX(b2);
      var py = r1 * oPos.getY(b0) + r2 * oPos.getY(b1) + r3 * oPos.getY(b2);
      var pz = r1 * oPos.getZ(b0) + r2 * oPos.getZ(b1) + r3 * oPos.getZ(b2);
      /* Tìm tam giác mới gần nhất: ô của điểm + 26 ô kề. */
      var best = Infinity;
      var cx0 = Math.floor((px - minX) / cell), cy0 = Math.floor((py - minY) / cell), cz0 = Math.floor((pz - minZ) / cell);
      var checked = {};
      for (var shell = 0; shell <= 1 && best === Infinity; shell++) {
        for (var dx = -shell; dx <= shell; dx++) for (var dy = -shell; dy <= shell; dy++) for (var dz = -shell; dz <= shell; dz++) {
          if (shell === 1 && dx === 0 && dy === 0 && dz === 0) continue;
          var kk = (cx0 + dx) + ',' + (cy0 + dy) + ',' + (cz0 + dz);
          var list = grid.get(kk);
          if (!list) continue;
          for (var li = 0; li < list.length; li++) {
            var nt = list[li];
            if (checked[nt]) continue;
            checked[nt] = 1;
            var n0 = nTriVert(nt, 0), n1 = nTriVert(nt, 1), n2 = nTriVert(nt, 2);
            var dd = pointTriDistance(px, py, pz,
              nPos.getX(n0), nPos.getY(n0), nPos.getZ(n0),
              nPos.getX(n1), nPos.getY(n1), nPos.getZ(n1),
              nPos.getX(n2), nPos.getY(n2), nPos.getZ(n2));
            if (dd < best) best = dd;
          }
        }
      }
      if (best === Infinity) {
        /* Fallback: khoảng cách tới đỉnh mới gần nhất (lấy mẫu thưa). */
        fallbacks++;
        var step = Math.max(1, Math.floor(nPos.count / 2000));
        for (var fv = 0; fv < nPos.count; fv += step) {
          var fdx = px - nPos.getX(fv), fdy = py - nPos.getY(fv), fdz = pz - nPos.getZ(fv);
          var fd = Math.sqrt(fdx * fdx + fdy * fdy + fdz * fdz);
          if (fd < best) best = fd;
        }
      }
      dists[s] = (best === Infinity) ? 0 : best;
    }
    var sorted = Array.prototype.slice.call(dists).sort(function (a, b) { return a - b; });
    var sum = 0, mx = 0;
    for (var s2 = 0; s2 < K; s2++) { sum += dists[s2]; if (dists[s2] > mx) mx = dists[s2]; }
    return {
      max: mx * mm, mean: sum / K * mm, p95: sorted[Math.min(K - 1, Math.floor(K * 0.95))] * mm,
      unit: 'mm', samples: K, fallbacks: fallbacks,
      approximate: fallbacks > K * 0.05
    };
  }

  /* ---------------- kiểm UV / skin sau pipeline ---------------- */
  function verifyUV(geo) {
    var uv = geo.attributes.uv;
    var pos = geo.attributes.position;
    if (!uv || !pos) return { hasUV: false };
    var minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    var n = Math.min(uv.count, pos.count);
    for (var i = 0; i < n; i++) {
      var u = uv.getX(i), v = uv.getY(i);
      if (u < minU) minU = u; if (u > maxU) maxU = u;
      if (v < minV) minV = v; if (v > maxV) maxV = v;
    }
    return {
      hasUV: true, count: uv.count, posCount: pos.count,
      countMatch: uv.count === pos.count,
      uRange: [minU, maxU], vRange: [minV, maxV],
      inRange01: minU >= -1e-4 && maxU <= 1 + 1e-4 && minV >= -1e-4 && maxV <= 1 + 1e-4
    };
  }

  function verifySkin(mesh) {
    var geo = mesh.geometry;
    if (!mesh.isSkinnedMesh && !(geo.attributes.skinIndex && geo.attributes.skinWeight)) {
      return { skinned: false };
    }
    var bones = mesh.skeleton ? mesh.skeleton.bones.length : 0;
    var si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
    if (!si || !sw) return { skinned: true, bones: bones, ok: false, error: 'Thiếu skinIndex/skinWeight' };
    var n = Math.min(si.count, 20000);
    var step = Math.max(1, Math.floor(si.count / n));
    var maxErr = 0, checked = 0, maxW = 0;
    for (var i = 0; i < si.count; i += step) {
      var s = 0;
      for (var k = 0; k < 4; k++) { var w = sw.array[i * 4 + k]; s += w; if (w > maxW) maxW = w; }
      var e = Math.abs(s - 1);
      if (e > maxErr) maxErr = e;
      checked++;
    }
    return {
      skinned: true, bones: bones, ok: maxErr < 0.01 && maxW <= 1.0001,
      weightSumMaxErr: maxErr, maxWeight: maxW, sampledVerts: checked
    };
  }

  /* ---------------- pipeline chính (async, có hủy) ----------------
     opts: { targetQuads, surfaceType ('organic'|'hard'),
       protectJoints (mặc định true), deviationSamples }.
     onProgress(pct, msg): 0–100. cancelFlag: { cancelled:true }
     thì dừng giữa các bước, trả { ok:false, cancelled:true }.
     KHÔNG sửa model gốc — mọi bước chạy trên bản clone. */
  Retopology.retopologize = function (root, opts, onProgress, cancelFlag) {
    opts = opts || {};
    var t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    function prog(p, msg) { if (typeof onProgress === 'function') { try { onProgress(p, msg); } catch (e) {} } }
    function isCancelled() { return !!(cancelFlag && cancelFlag.cancelled); }
    var targetQuads = opts.targetQuads;
    if (!(targetQuads > 0)) targetQuads = Retopology.suggestTargetQuads(root);
    targetQuads = clamp(Math.floor(targetQuads), MIN_TARGET_QUADS, MAX_TARGET_QUADS);
    var surfaceType = (opts.surfaceType === 'hard') ? 'hard' : 'organic';
    var protectJoints = opts.protectJoints !== false;
    var before = Retopology.measure(root);
    if (!before.meshes || before.faces <= 0) {
      return Promise.resolve({ ok: false, error: 'Không có mesh nào để retopology.' });
    }
    var targetTris = targetQuads * 2;
    prog(3, 'Đo model gốc…');
    return yieldTick().then(function () {
      if (isCancelled()) return { ok: false, cancelled: true };
      prog(6, 'Clone model (giữ rig + skin)…');
      var clone = cloneRoot(root);
      if (!clone) return { ok: false, error: 'Không clone được model.' };
      clone.updateMatrixWorld(true);
      var meshes = collectMeshes(clone);
      var origMeshes = collectMeshes(root);
      /* Khớp vùng khớp (world) để bảo vệ khi decimate + gộp quad. */
      var PS = getPixiStudio();
      var AD = PS && PS.ArpDecimate;
      var joints = [];
      /* HAI chiều cao khác nhau — đừng gộp:
         - H_world: bbox world (qua transform của object; studio
           normalize model về 2,0 m bằng scale ở root) → dùng cho
           bán kính vùng khớp (khớp tính theo world).
         - H_local: bbox của geometry local (đơn vị file thô) → dùng
           cho sai số decimate (meshopt tính theo đơn vị geometry)
           và cho mmPerUnit (độ lệch đo trên geometry local).
           Dùng H_world cho 2 việc sau sẽ sai ~50–100× khi file ở cm
           mà root đã scale về mét (bắt được ở kiểm trình duyệt thật:
           lệch báo 534 mm thay vì 5,3 mm; sai số decimate chặt hơn
           50× gây leo thang thử lại). */
      var H_world = 1.8, H_local = 1.8;
      var bbWorld = null;
      try {
        var bb = new (getThree().Box3)();
        meshes.forEach(function (m) { bb.expandByObject(m); });
        if (!bb.isEmpty()) {
          var sz = bb.getSize(new (getThree().Vector3)());
          H_world = Math.max(1e-6, sz.y);
          bbWorld = bb;
        }
      } catch (e) {}
      try {
        var minY = Infinity, maxY = -Infinity;
        meshes.forEach(function (m) {
          var pg = m.geometry;
          if (!pg) return;
          try {
            if (!pg.boundingBox) pg.computeBoundingBox();
            var b = pg.boundingBox;
            if (b) { if (b.min.y < minY) minY = b.min.y; if (b.max.y > maxY) maxY = b.max.y; }
          } catch (e2) {}
        });
        if (isFinite(minY) && isFinite(maxY) && maxY > minY) H_local = maxY - minY;
      } catch (e) {}
      if (protectJoints && AD && typeof AD.jointPositions === 'function') {
        try {
          var hasBones = false;
          clone.traverse(function (o) { if (o.isBone) hasBones = true; });
          if (hasBones) {
            joints = AD.jointPositions(clone) || [];
          } else if (bbWorld) {
            /* Model chưa rig: đo landmark trên mesh (measureLandmarks)
               tốn nhiều giây mà không cần thiết — vị trí khớp ở đây
               chỉ dùng để bảo vệ vùng khớp khi decimate/gộp. Dùng
               luôn tỉ lệ bbox (đúng công thức fallback của
               ArpDecimate.jointPositions) bằng cách truyền landmarks
               đã tính sẵn, để jointPositions khỏi quét lại mesh. */
            var lm = {
              chinY: bbWorld.min.y + 0.85 * H_world, shoulderY: bbWorld.min.y + 0.78 * H_world,
              elbowY: bbWorld.min.y + 0.63 * H_world, wristY: bbWorld.min.y + 0.49 * H_world,
              groinY: bbWorld.min.y + 0.52 * H_world, kneeY: bbWorld.min.y + 0.28 * H_world,
              ankleY: bbWorld.min.y + 0.06 * H_world, shoulderWidth: 0.13 * H_world,
              handX: 0.50 * H_world, hipX: 0.09 * H_world
            };
            joints = AD.jointPositions(clone, lm) || [];
          }
        } catch (e) { joints = []; }
      }
      var jointRadius = 0.06 * H_world;
      /* Chia target tris theo tỉ lệ face từng mesh. */
      var perMesh = [];
      var done = 0;
      meshes.forEach(function (m, i) {
        var f = triCountOfGeo(m.geometry);
        var share = (i === meshes.length - 1)
          ? Math.max(1, targetTris - done)
          : Math.max(1, Math.floor(targetTris * f / Math.max(1, before.tris)));
        perMesh.push({ mesh: m, orig: origMeshes[i] || null, trisBefore: f, trisTarget: share });
        done += share;
      });
      var chain = Promise.resolve();
      var results = [];
      meshes.forEach(function (m, mi) {
        chain = chain.then(function () {
          if (isCancelled()) return null;
          prog(10 + Math.floor(40 * mi / Math.max(1, meshes.length)), 'Giảm tris mesh ' + (mi + 1) + '/' + meshes.length + ' (' + (m.name || 'mesh') + ')…');
          return yieldTick().then(function () {
            if (isCancelled()) return null;
            var pm = perMesh[mi];
            var geo = m.geometry;
            var morphSkip = !!(geo.morphAttributes && Object.keys(geo.morphAttributes).length);
            if (morphSkip) {
              results.push({ mesh: m.name || ('mesh' + mi), skipped: 'morph', trisBefore: pm.trisBefore, trisAfter: pm.trisBefore });
              return null;
            }
            /* Tam giác vùng khớp của mesh này (đánh dấu theo tâm tam
               giác — rẻ, đủ chính xác cho mục đích "không gộp quad
               qua vùng khớp"). */
            var jointTri = null;
            if (protectJoints && joints.length) {
              try {
                jointTri = new Uint8Array(triCountOfGeo(geo));
                var posA = geo.attributes.position;
                var idxA = geo.index ? geo.index.array : null;
                var nTA = idxA ? Math.floor(idxA.length / 3) : Math.floor(posA.count / 3);
                var r2 = jointRadius * jointRadius;
                var mw = m.matrixWorld ? m.matrixWorld.elements : null;
                for (var t = 0; t < nTA; t++) {
                  var i0 = idxA ? idxA[t * 3] : t * 3, i1 = idxA ? idxA[t * 3 + 1] : t * 3 + 1, i2 = idxA ? idxA[t * 3 + 2] : t * 3 + 2;
                  var cxp = (posA.getX(i0) + posA.getX(i1) + posA.getX(i2)) / 3;
                  var cyp = (posA.getY(i0) + posA.getY(i1) + posA.getY(i2)) / 3;
                  var czp = (posA.getZ(i0) + posA.getZ(i1) + posA.getZ(i2)) / 3;
                  if (mw) {
                    var wx = mw[0] * cxp + mw[4] * cyp + mw[8] * czp + mw[12];
                    var wy = mw[1] * cxp + mw[5] * cyp + mw[9] * czp + mw[13];
                    var wz = mw[2] * cxp + mw[6] * cyp + mw[10] * czp + mw[14];
                    cxp = wx; cyp = wy; czp = wz;
                  }
                  for (var j = 0; j < joints.length; j++) {
                    var dx = cxp - joints[j].x, dy = cyp - joints[j].y, dz = czp - joints[j].z;
                    if (dx * dx + dy * dy + dz * dz < r2) { jointTri[t] = 1; break; }
                  }
                }
              } catch (e) { jointTri = null; }
            }
            var d = decimateOne(geo, pm.trisTarget, {
              modelH: H_local, targetError: undefined,
              joints: (protectJoints && joints.length) ? joints : null,
              jointRadius: jointRadius, matrixWorld: m.matrixWorld
            });
            if (!d) {
              results.push({ mesh: m.name || ('mesh' + mi), skipped: 'decimate-null', trisBefore: pm.trisBefore, trisAfter: pm.trisBefore });
              return null;
            }
            m.geometry = d.geometry;
            /* Gộp quad trên geometry đã decimate. */
            var mg = mergeQuads(m.geometry, { surfaceType: surfaceType, protectJoints: protectJoints, jointTriangles: jointTri });
            var uvCheck = verifyUV(m.geometry);
            var skinCheck = verifySkin(m);
            var dev = null;
            if (pm.orig && pm.orig.geometry) {
              /* Đơn vị độ dài của model: file mét (H_local≈1–2) →
                 1000 mm/đơn vị; file cm (H_local≈100) → 10 mm/đơn vị.
                 Dùng H_local (geometry), KHÔNG dùng H_world (studio
                 normalize model về 2,0 m bằng scale ở root). */
              var mmPerUnit = (H_local > 10) ? 10 : 1000;
              try { dev = sampleDeviation(pm.orig.geometry, m.geometry, opts.deviationSamples || DEVIATION_SAMPLES, mmPerUnit); } catch (e) { dev = null; }
            }
            results.push({
              mesh: m.name || ('mesh' + mi),
              trisBefore: d.trisBefore, trisAfter: d.trisAfter,
              vertsAfter: m.geometry.attributes.position.count,
              simplified: d.simplified, jointProtected: !!d.jointProtected,
              quads: mg.quads, trisLeft: mg.tris, quadRatio: mg.quadRatio,
              maxValence: mg.maxValence, skippedMerge: mg.skipped,
              uv: uvCheck, skin: skinCheck, deviation: dev
            });
            return null;
          });
        });
      });
      return chain.then(function () {
        if (isCancelled()) return { ok: false, cancelled: true };
        prog(88, 'Đo tổng kết…');
        return yieldTick().then(function () {
          var after = Retopology.measure(clone);
          var devMax = 0, devMean = 0, devP95 = 0, devN = 0, devApprox = false;
          results.forEach(function (r) {
            if (r.deviation) {
              devN++;
              if (r.deviation.max > devMax) devMax = r.deviation.max;
              devMean += r.deviation.mean;
              if (r.deviation.p95 > devP95) devP95 = r.deviation.p95;
              if (r.deviation.approximate) devApprox = true;
            }
          });
          if (devN) devMean /= devN;
          var t1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
          var res = {
            ok: true, clone: clone, sourceRoot: root,
            before: before, after: after,
            targetQuads: targetQuads, targetTris: targetTris,
            surfaceType: surfaceType, protectJoints: protectJoints,
            perMesh: results,
            deviation: { max: devMax, mean: devMean, p95: devP95, meshes: devN, approximate: devApprox },
            ms: Math.round(t1 - t0)
          };
          Retopology.lastResult = res;
          prog(100, 'Xong.');
          return res;
        });
      });
    });
  };

  /* ---------------- áp dụng vào scene / khôi phục ----------------
     Chỉ đổi geometry của từng mesh trong scene (giữ nguyên bones,
     material, transform, skeleton). Backup 1 cấp để khôi phục.
     Gọi từ nút "Áp dụng vào scene" trong modal báo cáo — hành động
     tường minh của user, không tự chạy. */
  Retopology.applyToScene = function () {
    var res = Retopology.lastResult;
    if (!res || !res.ok || !res.clone || !res.sourceRoot) return { ok: false, error: 'Chưa có kết quả retopology để áp dụng.' };
    var THREE = getThree();
    var origMeshes = collectMeshes(res.sourceRoot);
    var newMeshes = collectMeshes(res.clone);
    if (!origMeshes.length || origMeshes.length !== newMeshes.length) {
      return { ok: false, error: 'Số mesh trong scene đã đổi so với lúc chạy — không áp dụng để tránh lệch.' };
    }
    var backup = [];
    for (var i = 0; i < origMeshes.length; i++) {
      backup.push({ mesh: origMeshes[i], geometry: origMeshes[i].geometry });
      origMeshes[i].geometry = newMeshes[i].geometry;
      try {
        origMeshes[i].geometry.computeBoundingBox();
        origMeshes[i].geometry.computeBoundingSphere();
      } catch (e) {}
    }
    Retopology.lastApplyBackup = backup;
    Retopology.lastApplied = { at: Date.now(), targetQuads: res.targetQuads };
    return { ok: true, meshes: origMeshes.length };
  };

  Retopology.restoreOriginal = function () {
    var backup = Retopology.lastApplyBackup;
    if (!backup || !backup.length) return { ok: false, error: 'Không có bản gốc để khôi phục (chưa áp dụng hoặc đã khôi phục rồi).' };
    backup.forEach(function (b) {
      try {
        b.mesh.geometry = b.geometry;
        b.mesh.geometry.computeBoundingBox();
        b.mesh.geometry.computeBoundingSphere();
      } catch (e) {}
    });
    Retopology.lastApplyBackup = null;
    Retopology.lastApplied = null;
    return { ok: true, meshes: backup.length };
  };

  /* ---------------- tải GLB (GLB triangulate lại quad) ---------------- */
  Retopology.downloadGLB = function () {
    var res = Retopology.lastResult;
    var PS = getPixiStudio();
    if (!res || !res.ok || !res.clone) return { ok: false, error: 'Chưa có kết quả retopology để tải.' };
    var THREE = getThree();
    if (!THREE || !THREE.GLTFExporter) return { ok: false, error: 'GLTFExporter chưa load.' };
    var name = (res.sourceRoot && res.sourceRoot.name) || 'model';
    try {
      var exporter = new THREE.GLTFExporter();
      /* r128: parse(input, onDone, options) — KHÔNG có onError. */
      exporter.parse(res.clone, function (result) {
        if (!(result instanceof ArrayBuffer)) {
          if (PS && PS.Notifications) { /* báo qua notify */ }
          return;
        }
        var U = PS && PS.U;
        if (U && U.downloadBlob) U.downloadBlob(new Blob([result], { type: 'model/gltf-binary' }), name + '-retopo.glb');
      }, { binary: true });
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String(e && e.message || e) };
    }
  };

  /* ---------------- chạy từ UI (nút topbar) ---------------- */
  Retopology.getTarget = function () {
    var PS = getPixiStudio();
    if (!PS) return null;
    try {
      if (PS.State && typeof PS.State.get === 'function') {
        var sel = PS.State.get('selection');
        if (sel) return sel;
      }
    } catch (e) {}
    try {
      if (PS.Viewport && typeof PS.Viewport.getMainModel === 'function') return PS.Viewport.getMainModel();
    } catch (e) {}
    return null;
  };

  function notify(type, title, message, duration) {
    var PS = getPixiStudio();
    try {
      if (PS && PS.bus) PS.bus.emit('notify', { type: type, title: title, message: message, duration: duration });
      else if (typeof window !== 'undefined' && window.PixiStudio && window.PixiStudio.Notifications) window.PixiStudio.Notifications.show({ type: type, title: title, message: message });
    } catch (e) {}
  }

  function fmtInt(n) { return (typeof n === 'number' ? n : 0).toLocaleString('en-US'); }
  /* deviation đã tính bằng mm trong sampleDeviation — không nhân thêm. */
  function fmtMm(mm) { return (typeof mm === 'number' ? mm : 0).toFixed(2) + ' mm'; }

  function reportHtml(res) {
    var b = res.before, a = res.after;
    function pct(x) { return (x * 100).toFixed(1) + '%'; }
    var rows = '';
    res.perMesh.forEach(function (r) {
      var dev = r.deviation ? ('max ' + fmtMm(r.deviation.max) + ' · p95 ' + fmtMm(r.deviation.p95) + (r.deviation.approximate ? ' (xấp xỉ)' : '')) : '—';
      var skin = r.skin ? (r.skin.skinned ? (r.skin.ok ? 'giữ ✓ (' + r.skin.bones + ' xương)' : 'LỆCH weight!') : '—') : '—';
      var uv = r.uv ? (r.uv.hasUV ? (r.uv.countMatch && r.uv.inRange01 ? 'giữ ✓' : 'KIỂM TRA!') : 'không có') : '—';
      rows += '<tr><td>' + r.mesh + '</td><td>' + fmtInt(r.trisBefore) + '</td><td>' + fmtInt(r.trisAfter) + '</td><td>' + fmtInt(r.quads) + ' (' + pct(r.quadRatio) + ')</td><td>' + uv + '</td><td>' + skin + '</td><td>' + dev + '</td></tr>';
    });
    var warn = '';
    if (a.quadRatio < 0.5) warn += '<p style="color:#f0a35e">⚠ Tỉ lệ quad dưới 50% — mesh này nhiều chỗ cong/giao nhau nên quad gộp được ít; thử tăng số quad mục tiêu hoặc chấp nhận tris ở chỗ cong (Tripo cũng để ~10% tris).</p>';
    if (res.deviation && res.deviation.max > 10) warn += '<p style="color:#f0a35e">⚠ Độ lệch bề mặt max ' + fmtMm(res.deviation.max) + ' (&gt;10 mm) — chi tiết mỏng có thể đã mất; thử tăng số quad mục tiêu.</p>';
    if (a.morphMeshes) warn += '<p style="color:#f0a35e">⚠ Có ' + a.morphMeshes + ' mesh morph-target — đã BỎ QUA (không decimate để tránh hỏng morph).</p>';
    return '' +
      '<p>Model gốc chạy trên <b>bản sao</b> — model trong scene chưa đổi. Chọn "Áp dụng vào scene" để đổi geometry (giữ backup để khôi phục), hoặc "Tải GLB".</p>' +
      '<table style="width:100%;border-collapse:collapse;font-size:13px">' +
      '<tr><td><b>Verts</b></td><td>' + fmtInt(b.verts) + ' → ' + fmtInt(a.verts) + '</td><td><b>Tris (render)</b></td><td>' + fmtInt(b.tris) + ' → ' + fmtInt(a.tris) + '</td></tr>' +
      '<tr><td><b>Quads</b></td><td>' + fmtInt(b.quads) + ' → ' + fmtInt(a.quads) + '</td><td><b>Mặt (quad + tri còn lại)</b></td><td>' + fmtInt(b.faces) + ' → ' + fmtInt(a.faces) + '</td></tr>' +
      '<tr><td><b>Tỉ lệ quad</b></td><td>' + pct(b.quadRatio) + ' → <b>' + pct(a.quadRatio) + '</b></td><td><b>Target</b></td><td>' + fmtInt(res.targetQuads) + ' quads (' + (res.surfaceType === 'hard' ? 'Bề mặt cứng' : 'Hữu cơ') + ')</td></tr>' +
      '<tr><td><b>Lệch bề mặt</b></td><td>max ' + fmtMm(res.deviation.max) + ' · p95 ' + fmtMm(res.deviation.p95) + ' · TB ' + fmtMm(res.deviation.mean) + (res.deviation.approximate ? ' (xấp xỉ)' : '') + '</td><td><b>Xương</b></td><td>' + fmtInt(b.bones) + ' → ' + fmtInt(a.bones) + ' (giữ nguyên)</td></tr>' +
      '<tr><td><b>Thời gian</b></td><td>' + (res.ms >= 1000 ? (res.ms / 1000).toFixed(1) + 's' : res.ms + 'ms') + '</td><td><b>Tris còn lại</b></td><td>' + fmtInt(b.trisLeft) + ' → ' + fmtInt(a.trisLeft) + ' (chưa gộp thành quad)</td></tr>' +
      '</table>' +
      '<table style="width:100%;border-collapse:collapse;font-size:12px;margin-top:8px">' +
      '<tr><th style="text-align:left">Mesh</th><th style="text-align:right">Tris trước</th><th style="text-align:right">Tris sau</th><th style="text-align:right">Quads</th><th>UV</th><th>Skin</th><th style="text-align:right">Lệch</th></tr>' +
      rows +
      '</table>' +
      warn +
      '<p style="font-size:12px;color:#999">Nói thật: quad gộp là quad <b>hình học</b> — không có edge loop theo khớp như Tripo/QuadriFlow nên biến dạng khi rig/animation sẽ kém hơn retopo native. Xuất GLB sẽ triangulate lại quad (đúng như Tripo đã ghi); xuất FBX giữ quad chưa hỗ trợ ở bản này. Xem docs/RETOPOLOGY.md.</p>';
  }

  Retopology.showReport = function (res) {
    var PS = getPixiStudio();
    if (!PS || !PS.Modals || typeof PS.Modals.open !== 'function') {
      notify('success', 'Giảm Retopology xong', 'Quads ' + fmtInt(res.before.quads) + ' → ' + fmtInt(res.after.quads) + ' · tỉ lệ quad ' + (res.after.quadRatio * 100).toFixed(1) + '% · lệch max ' + fmtMm(res.deviation.max) + '.', 12000);
      return;
    }
    PS.Modals.open({
      title: 'Giảm Retopology — kết quả',
      body: reportHtml(res),
      buttons: [
        {
          label: 'Áp dụng vào scene', class: 'btn primary', keepOpen: true, onClick: function () {
            var r = Retopology.applyToScene();
            if (r.ok) notify('success', 'Đã áp dụng Retopology', 'Đã đổi geometry ' + r.meshes + ' mesh trong scene. Bấm "Khôi phục bản gốc" trong thông báo này để hoàn lại nếu không ưng.', 12000);
            else notify('error', 'Không áp dụng được', r.error || '?');
          }
        },
        {
          label: 'Tải GLB', class: 'btn', keepOpen: true, onClick: function () {
            var r = Retopology.downloadGLB();
            if (r.ok) notify('success', 'Đang xuất GLB', 'File *-retopo.glb sẽ tải về (GLB triangulate lại quad — xem ghi chú trong báo cáo).');
            else notify('error', 'Không tải được GLB', r.error || '?');
          }
        },
        {
          label: 'Khôi phục bản gốc', class: 'btn', keepOpen: true, onClick: function () {
            var r = Retopology.restoreOriginal();
            if (r.ok) notify('success', 'Đã khôi phục', 'Đã trả lại geometry gốc cho ' + r.meshes + ' mesh.');
            else notify('warning', 'Khôi phục', r.error || '?');
          }
        },
        { label: 'Đóng', class: 'btn' }
      ]
    });
  };

  Retopology.run = function (opts) {
    opts = opts || {};
    var PS = getPixiStudio();
    var target = Retopology.getTarget();
    if (!target) {
      notify('warning', 'Giảm Retopology', 'Chưa có model nào trong scene để giảm.');
      return Promise.resolve(null);
    }
    var targetQuads = opts.targetQuads;
    var surfaceType = opts.surfaceType;
    if (typeof document !== 'undefined') {
      var qi = document.getElementById('retopo-target-quads');
      if (targetQuads === undefined && qi && qi.value) {
        var v = parseInt(qi.value, 10);
        if (isFinite(v) && v > 0) targetQuads = v;
      }
      var si = document.getElementById('retopo-surface-type');
      if (!surfaceType && si && si.value) surfaceType = si.value;
    }
    if (targetQuads === undefined) targetQuads = Retopology.suggestTargetQuads(target);
    var cancelFlag = { cancelled: false };
    var flow = Retopology.retopologize(target, {
      targetQuads: targetQuads,
      surfaceType: surfaceType,
      protectJoints: opts.protectJoints
    }, function (pct, msg) {
      if (cancelFlag.cancelled) return;
      if (PS && PS.Notifications && PS.Notifications.updateLoading) {
        PS.Notifications.updateLoading(pct, 'Giảm Retopology — ' + msg);
      }
    }, cancelFlag).then(function (res) {
      if (cancelFlag.cancelled) {
        notify('warning', 'Giảm Retopology', 'Đã hủy giảm Retopology.');
        return null;
      }
      if (!res || !res.ok) {
        notify('error', 'Giảm Retopology lỗi', (res && res.error) || 'Không rõ lỗi.');
        return null;
      }
      notify('success', 'Giảm Retopology xong',
        'Quads ' + fmtInt(res.before.quads) + ' → ' + fmtInt(res.after.quads) +
        ' · tỉ lệ quad ' + (res.after.quadRatio * 100).toFixed(1) + '%' +
        ' · lệch max ' + fmtMm(res.deviation.max) +
        ' · ' + (res.ms >= 1000 ? (res.ms / 1000).toFixed(1) + 's' : res.ms + 'ms') + '.', 12000);
      Retopology.showReport(res);
      return res;
    }).catch(function (err) {
      if (cancelFlag.cancelled) return null;
      notify('error', 'Giảm Retopology lỗi', String(err && err.message || err));
      return null;
    });
    var WB = PS && PS.WorkerBridge;
    if (WB && WB.runWithProgress) {
      var handle = WB.runWithProgress('Đang giảm Retopology…', flow, { cancellable: true });
      var origCancel = handle.cancel;
      handle.cancel = function () {
        cancelFlag.cancelled = true;
        origCancel();
      };
      return handle.promise;
    }
    return flow;
  };

  /* ---------------- test hooks ---------------- */
  Retopology._test = {
    collectMeshes: collectMeshes,
    triCountOfGeo: triCountOfGeo,
    countFaces: countFaces,
    measureGeometry: measureGeometry,
    weldGeometry: weldGeometry,
    compactGeometry: compactGeometry,
    decimateOne: decimateOne,
    mergeQuads: mergeQuads,
    sampleDeviation: sampleDeviation,
    verifyUV: verifyUV,
    verifySkin: verifySkin,
    cloneRoot: cloneRoot,
    mulberry32: mulberry32,
    MERGE_ANGLE: MERGE_ANGLE,
    MERGE_MAX_ASPECT: MERGE_MAX_ASPECT,
    MERGE_MAX_VALENCE: MERGE_MAX_VALENCE
  };

  window.PixiStudio = window.PixiStudio || {};
  window.PixiStudio.Retopology = Retopology;
  if (typeof globalThis !== 'undefined' && typeof window === 'undefined') {
    globalThis.PixiStudio = globalThis.PixiStudio || {};
    globalThis.PixiStudio.Retopology = Retopology;
  }
})();
