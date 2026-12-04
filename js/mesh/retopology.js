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
 *   2. Weld → meshopt simplify về T_mid = 1,2 × targetTris
 *      (ArpDecimate.decimateGeometry: bảo vệ vùng khớp, sai số leo
 *      thang ×1/×2/×4 tới khi đạt target). Meshopt chỉ đổi index
 *      nên attribute theo đỉnh (UV/normal/skin) giữ nguyên giá trị.
 *      Vòng 2: vá 1 dòng wrapper meshopt (vertex_count gấp 3×) —
 *      xem js/vendor/meshopt_simplifier.js.
 *   3. Gộp triangle→quad (greedy): cặp tam giác chung cạnh thành
 *      quad khi (a) góc dihedral nhỏ (Hữu cơ ≤30°, Cứng ≤12°),
 *      (b) quad lồi, (c) tỉ lệ cạnh ≤4, (d) không vượt valence 6,
 *      (e) không gộp qua vùng khớp đã bảo vệ. Vòng 2 chấm điểm V1b
 *      (dot + (r−1), r = cạnh chung / TB cạnh ngoài — đường chéo
 *      quad gốc dài ~√2× cạnh bên) thay vì phẳng-nhất thuần; quad
 *      gốc FBX (nếu có, xem § đường 1) được seed TRƯỚC lượt greedy.
 *      Sau gộp giữa: collapse cạnh của tris CHƯA gộp tới targetTris
 *      (mỗi collapse −2 tris, 0 quad mất; cap 2,5× cạnh trung vị +
 *      cổng pháp tuyến 60° + không chạm component <16 tris), theo
 *      CHUNK 200 lần — sau mỗi chunk đo lại cổng độ lệch vs gốc,
 *      chunk nào vượt thì bỏ chunk đó và dừng (giữ các chunk an toàn
 *      trước đó), rồi gộp cuối nới 45°/tỉ lệ 6. Sau MỖI stage phá bề
 *      mặt (decimate, từng chunk collapse) đo lại độ lệch vs gốc:
 *      vượt cổng (p95 >3 mm hoặc max >10 mm) thì GIỮ output stage
 *      trước + báo rõ — decimate vượt cổng thì thử lại ở target trung
 *      gian (bisect, tối đa 3 vòng). Mesh <200 tris không bao giờ
 *      decimate/collapse.
 *      Weld key gồm đủ attribute (position+normal+UV+skin) nên quad
 *      gộp KHÔNG BAO GIỜ vượt UV seam hay cạnh sắc — seam đã tách
 *      đỉnh từ bước weld. Quad gộp là quad HÌNH HỌC (không có edge
 *      loop theo khớp như Tripo/QuadriFlow) — nói rõ ở báo cáo + docs.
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
  /* --- SỬA VỠ (2026-12-04, xem docs/RETOPOLOGY.md § vỡ + REPORT phase 2) ---
     "Vỡ" là decimate/collapse dời bề mặt hàng mm–cm khi target < ~½ tris
     gốc (coco 47k→12k đã lệch max 72 mm) + mesh nhỏ bị chia budget theo
     tỉ lệ rồi collapse tới 2 tris. Chặn bằng cổng đo, không bằng tin tưởng:
     - MIN_MESH_TRIS: mesh dưới ngưỡng này KHÔNG BAO GIỜ decimate/collapse
       (chỉ weld + gộp quad) — phụ kiện (mắt, nút, kiếm…) sống sót ở mọi target.
     - DEV_GATE_*: sau MỖI stage phá bề mặt (decimate, từng chunk
       collapse) đo lại độ lệch vs gốc; vượt cổng thì GIỮ output của
       stage/chunk trước đó và báo rõ (không giao mesh hỏng trong
       im lặng). Ngưỡng hiệu chỉnh bằng số đo thật (probe-exp):
       decimate sạch ≤ ~6 mm max / ≤3 mm p95; decimate vỡ ≥12 mm
       max / ≥5 mm p95; collapse cap cũ 2,5× thêm tới +10 mm.
     - COLLAPSE_CAP_MULT: cap dài cạnh collapse 2,5× cạnh trung vị (giá trị
       v2). Đo thật: cap 0,5× tuy gần như không thêm lệch (convert
       2,26→2,26 mm) nhưng tốn ~5 điểm quad (convert @5000: 65,0→59,9%,
       dưới ngưỡng nhiệm vụ ≥65%); cap 2,5× giữ nguyên quad% v2 ở chỗ
       cổng đạt (convert @5000: 6,15 mm, p95 1,31 — trong cổng) và cổng
       theo chunk sẽ dừng ở chỗ vỡ (lenhhosung 12,94 mm, kiem hiep
       16,64 mm ở lượt collapse nguyên — giữ chunk an toàn thay vì
       rollback cả). Cap là heuristic, cổng mới là giới hạn an toàn
       thật.
     - MIN_COMPONENT_TRIS: collapse không chạm component <16 tris (đảo rời
       2-tri bị collapse ăn sạch 6→0 tris ở minimal repro).
     - DECIMATE_BISECT_ROUNDS: decimate vượt cổng thì thử lại ở target trung
       gian (trung bình nhân) tối đa 3 vòng, giữ mức giảm lớn nhất còn sạch. */
  var MIN_MESH_TRIS = 200;
  var DEV_GATE_MAX_MM = 10;
  var DEV_GATE_P95_MM = 3;
  var COLLAPSE_CAP_MULT = 2.5;
  /* Số lần collapse tối đa mỗi chunk đo cổng (xem (b) trong
     retopologize): chunk càng nhỏ thì dừng càng sát cổng nhưng đo
     càng nhiều lần. 200 là đủ nhỏ so với 1.000–2.000 lần cần thiết. */
  var COLLAPSE_CHUNK = 200;
  var MIN_COMPONENT_TRIS = 16;
  var DECIMATE_BISECT_ROUNDS = 3;
  /* Lưới đều của sampleDeviation chỉ đáng tin khi mỗi tam giác ghi đủ ô:
     tam giác span >64 ô trước đây chỉ ghi ô tâm → mẫu trên mặt nó rơi vào
     fallback đo tới đỉnh gần nhất (sai hàng chục mm trên mesh ít tris).
     Nâng lên 1024 ô + tìm rộng shell 2 trước fallback; mesh ≤1000 tris thì
     brute-force toàn bộ (không lưới, không fallback). */
  var DEVIATION_BRUTE_FORCE_MAX_TRIS = 1000;
  var DEVIATION_GRID_SPAN_CAP = 1024;
  var DEVIATION_SEARCH_SHELLS = 2;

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

  /* ---------------- ĐƯỜNG 1 (vòng 2): quad gốc từ FBX ----------------
     FBXLoader triangulate mọi polygon (fan) nên quad gốc mất ngay lúc
     import. File FBX binary vẫn giữ chúng trong Geometry/
     PolygonVertexIndex. parseFBXPolygons trích polygonSizes theo thứ
     tự file; attachFBXPolygons (gọi ở điểm import FBX, khi còn
     ArrayBuffer) stash sizes vào geometry.userData.fbxPolySizes.
     retopologize dùng sizes để dựng lại cặp tam giác của từng quad
     gốc trên lưới đã weld, tag đỉnh bằng _retopoPid để nhận diện lại
     sau decimate, rồi seed các quad còn sống sót vào mergeQuads
     TRƯỚC lượt greedy (quad gốc không cạnh tranh tam giác với nhau).
     GLB không có polygon (glTF chỉ có tam giác) → không có sizes →
     rơi về đường gộp cũ, không đổi hành vi. FBX ASCII / FBX <7500
     dùng header 64-bit từ 7500 trở lên; parse lỗi → null → fallback. */
  var RETOPO_PID_ATTR = '_retopoPid';

  function getFflate() {
    if (typeof window !== 'undefined' && window.fflate) return window.fflate;
    if (typeof globalThis !== 'undefined' && globalThis.fflate) return globalThis.fflate;
    if (typeof fflate !== 'undefined') return fflate;
    return null;
  }

  /* Parser tối thiểu FBX binary: chỉ lấy PolygonVertexIndex (+ số
     đỉnh Vertices để kiểm) của từng node Geometry, theo thứ tự file.
     Trả { version, geometries: [{ polygonSizes, polygons,
     vertexCount }] } hoặc null (không phải FBX binary / lỗi). */
  function parseFBXPolygons(input) {
    try {
      var bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
      if (bytes.length < 27) return null;
      var magic = '';
      for (var mi = 0; mi < 23; mi++) magic += String.fromCharCode(bytes[mi]);
      if (magic.indexOf('Kaydara FBX Binary') !== 0) return null;
      var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      var version = view.getUint32(23, true);
      var headerSize = version >= 7500 ? 25 : 13;
      var is64 = headerSize === 25;
      var ff = getFflate();
      var geometries = [];
      function u32(p) { return view.getUint32(p, true); }
      function u64(p) { return view.getUint32(p, true) + view.getUint32(p + 4, true) * 4294967296; }
      function readNode(start) {
        var end = is64 ? u64(start) : u32(start);
        var numProps = is64 ? u64(start + 8) : u32(start + 4);
        var nameLen = bytes[start + (is64 ? 24 : 12)];
        var p0 = start + (is64 ? 25 : 13);
        var name = '';
        for (var ni = 0; ni < nameLen; ni++) name += String.fromCharCode(bytes[p0 + ni]);
        var p = p0 + nameLen;
        var props = [];
        for (var i = 0; i < numProps; i++) {
          var type = String.fromCharCode(bytes[p]); p++;
          if (type === 'i' || type === 'f' || type === 'd' || type === 'l' || type === 'c') {
            var arrLen = u32(p); p += 4;
            var enc = u32(p); p += 4;
            var compLen = u32(p); p += 4;
            var data = bytes.subarray(p, p + compLen);
            if (enc === 1) {
              if (!ff || !ff.unzlibSync) return null;
              data = ff.unzlibSync(data);
            }
            p += compLen;
            /* Copy sang buffer mới, căn 0: subarray/giải nén có byteOffset
               tùy ý → new Float64Array(buffer, offset) throw khi offset
               không chia hết cho 8. */
            if (data.byteOffset !== 0) data = new Uint8Array(data);
            if (type === 'i') props.push({ type: type, arr: new Int32Array(data.buffer, data.byteOffset, arrLen) });
            else if (type === 'f') props.push({ type: type, arr: new Float32Array(data.buffer, data.byteOffset, arrLen) });
            else if (type === 'd') props.push({ type: type, arr: new Float64Array(data.buffer, data.byteOffset, arrLen) });
            else props.push({ type: type, arrLen: arrLen });
          } else if (type === 'I') { props.push({ type: type, val: view.getInt32(p, true) }); p += 4; }
          else if (type === 'L') { props.push({ type: type }); p += 8; }
          else if (type === 'D') { props.push({ type: type }); p += 8; }
          else if (type === 'F') { props.push({ type: type }); p += 4; }
          else if (type === 'Y') { props.push({ type: type }); p += 2; }
          else if (type === 'C' || type === 'b') { props.push({ type: type }); p += 1; }
          else if (type === 'S') { var l = u32(p); p += 4; props.push({ type: type }); p += l; }
          else if (type === 'R') { var rl = u32(p); p += 4 + rl; props.push({ type: type, len: rl }); }
          else return null;
        }
        var children = [];
        while (p < end) {
          if (end - p < headerSize) break;
          var allZero = true;
          for (var k = 0; k < headerSize; k++) if (bytes[p + k] !== 0) { allZero = false; break; }
          if (allZero) { p = end; break; }
          var child = readNode(p);
          if (!child) return null;
          children.push(child);
          if (!child.end || child.end <= p) break;
          p = child.end;
        }
        return { end: end, name: name, props: props, children: children };
      }
      function walk(n) {
        if (n.name === 'Geometry') {
          var poly = null, verts = 0;
          for (var c = 0; c < n.children.length; c++) {
            var ch = n.children[c];
            if (ch.name === 'PolygonVertexIndex' && ch.props[0] && ch.props[0].arr) poly = ch.props[0].arr;
            if (ch.name === 'Vertices' && ch.props[0] && ch.props[0].arr) verts = ch.props[0].arr.length / 3;
          }
          if (poly) {
            var sizes = [], polygons = [];
            var run = [], runLen = 0;
            for (var i = 0; i < poly.length; i++) {
              var v = poly[i];
              if (v < 0) { run.push(v ^ -1); runLen++; sizes.push(runLen); polygons.push(run); run = []; runLen = 0; }
              else { run.push(v); runLen++; }
            }
            geometries.push({ polygonSizes: sizes, polygons: polygons, vertexCount: verts });
          }
        }
        for (var j = 0; j < n.children.length; j++) walk(n.children[j]);
      }
      var off = 27;
      while (off < bytes.length - headerSize) {
        var az = true;
        for (var k2 = 0; k2 < headerSize; k2++) if (bytes[off + k2] !== 0) { az = false; break; }
        if (az) break;
        var node = readNode(off);
        if (!node || !node.end || node.end <= off) break;
        walk(node);
        off = node.end;
      }
      return { version: version, geometries: geometries };
    } catch (e) { return null; }
  }

  /* Gọi ở điểm import FBX (fbx-import.js / model-manager.js, khi còn
     ArrayBuffer, ngay sau FBXLoader.parse): stash polygonSizes vào
     từng geometry theo thứ tự file. Chỉ stash khi Σ(size−2) khớp đúng
     số tam giác FBXLoader load được cho mesh đó (sai thứ tự / sai
     file → bỏ qua, fallback đường cũ). Trả số geometry đã stash. */
  function attachFBXPolygons(object, arrayBuffer) {
    try {
      var parsed = parseFBXPolygons(arrayBuffer);
      if (!parsed || !parsed.geometries.length) return 0;
      var meshes = collectMeshes(object);
      if (meshes.length !== parsed.geometries.length) return 0;
      var stashed = 0;
      for (var i = 0; i < meshes.length; i++) {
        var sizes = parsed.geometries[i].polygonSizes;
        var expect = 0;
        for (var s = 0; s < sizes.length; s++) expect += sizes[s] - 2;
        if (expect !== triCountOfGeo(meshes[i].geometry)) return 0;
        meshes[i].geometry.userData = meshes[i].geometry.userData || {};
        meshes[i].geometry.userData.fbxPolySizes = sizes;
        meshes[i].geometry.userData.fbxPolyVersion = parsed.version;
        stashed++;
      }
      return stashed;
    } catch (e) { return 0; }
  }

  /* Map tam giác → polygon: FBXLoader triangulate fan theo thứ tự
     polygon nên tam giác thứ t thuộc polygon thứ triPoly[t]. */
  function buildTriPoly(sizes, triCount) {
    var triPoly = new Int32Array(triCount);
    triPoly.fill(-1);
    var t = 0;
    for (var pi = 0; pi < sizes.length; pi++) {
      var n = sizes[pi] - 2;
      for (var k = 0; k < n; k++) { if (t < triCount) triPoly[t] = pi; t++; }
    }
    return triPoly;
  }

  /* Dựng cặp tam giác của từng quad gốc trên lưới ĐÃ WELD (giữ thứ tự
     tam giác). Fan (0,1,2)+(0,2,3) → tri1=(a,b,c), tri2=(a,c,d),
     quad [a,b,c,d], đường chéo gốc a–c. Kiểm fan: tri2[0]===tri1[0]
     và tri2[1]===tri1[2] (cùng corner → cùng weld key nên cùng index).
     Trả { pairs: [{quad, tA, tB, poly}], stats }. */
  function originalQuadPairs(geometry, sizes) {
    var idx = geometry.index ? geometry.index.array : null;
    var pos = geometry.attributes.position;
    var nTri = idx ? Math.floor(idx.length / 3) : Math.floor(pos.count / 3);
    var triPoly = buildTriPoly(sizes, nTri);
    function triVert(t, k) { return idx ? idx[t * 3 + k] : t * 3 + k; }
    var pairs = [];
    var stats = { quadsInFile: 0, pairsFound: 0, fanMismatch: 0, degenerate: 0, trisInFile: 0 };
    for (var s = 0; s < sizes.length; s++) {
      if (sizes[s] === 4) stats.quadsInFile++;
      stats.trisInFile += sizes[s] - 2;
    }
    var byPoly = new Map();
    for (var t = 0; t < nTri; t++) {
      var pi = triPoly[t];
      if (pi < 0) continue;
      if (!byPoly.get(pi)) byPoly.set(pi, []);
      byPoly.get(pi).push(t);
    }
    byPoly.forEach(function (tris, pi) {
      if (sizes[pi] !== 4 || tris.length !== 2) return;
      var tA = tris[0], tB = tris[1];
      var a = triVert(tA, 0), b = triVert(tA, 1), c = triVert(tA, 2);
      var a2 = triVert(tB, 0), c2 = triVert(tB, 1), d = triVert(tB, 2);
      if (a2 !== a || c2 !== c) { stats.fanMismatch++; return; }
      if (a === b || b === c || c === d || d === a || a === c || b === d) { stats.degenerate++; return; }
      pairs.push({ quad: [a, b, c, d], tA: tA, tB: tB, poly: pi });
      stats.pairsFound++;
    });
    return { pairs: pairs, stats: stats };
  }

  /* Tag mỗi đỉnh welded bằng id của chính nó (attribute tạm). Mọi bước
     decimate (ArpDecimate/MixamoSafeExport.decimateMeshopt/Meshopt
     trực tiếp + compact + weld) đều copy đủ attribute nên tag sống
     sót; weld sau decimate không gộp được 2 pid khác nhau (key gồm
     cả tag) — đó là đánh đổi có chủ ý để nhận diện chính xác, đo
     thực tế không làm lệch tris/verts (xem REPORT). Xóa tag sau khi
     map xong bằng untagPidGeometry. */
  function tagPidGeometry(geometry) {
    var THREE = getThree();
    var n = geometry.attributes.position.count;
    var pid = new Float32Array(n);
    for (var i = 0; i < n; i++) pid[i] = i;
    geometry.setAttribute(RETOPO_PID_ATTR, new THREE.BufferAttribute(pid, 1));
    return geometry;
  }
  function untagPidGeometry(geometry) {
    try { if (geometry && geometry.deleteAttribute) geometry.deleteAttribute(RETOPO_PID_ATTR); } catch (e) {}
    return geometry;
  }

  /* Sau decimate: map cặp quad gốc (chỉ số = pid welded) sang chỉ số
     đỉnh/tam giác của lưới mới. Trả { seeds: [{quad, tA, tB, joint}],
     survived, total } — seed chỉ sống khi cả 2 tam giác fan còn
     nguyên vẹn (đúng bộ 3 đỉnh) trong lưới mới. joint: cặp chạm vùng
     khớp (tính trên lưới gốc trước decimate) thì đánh dấu để
     mergeQuads bỏ qua như luật "không gộp qua vùng khớp". */
  function mapSurvivingQuads(newGeometry, origPairs, jointTriOrig) {
    var pidAttr = newGeometry.attributes[RETOPO_PID_ATTR];
    var idx = newGeometry.index ? newGeometry.index.array : null;
    var nTri = idx ? Math.floor(idx.length / 3) : Math.floor(newGeometry.attributes.position.count / 3);
    var seeds = [];
    var survived = 0;
    if (!pidAttr) return { seeds: seeds, survived: 0, total: origPairs.pairs.length };
    var pidToFinal = new Map();
    for (var v = 0; v < pidAttr.count; v++) pidToFinal.set(pidAttr.getX(v), v);
    var triByKey = new Map();
    function triVert(t, k) { return idx ? idx[t * 3 + k] : t * 3 + k; }
    for (var t = 0; t < nTri; t++) {
      var vs = [triVert(t, 0), triVert(t, 1), triVert(t, 2)].sort(function (a, b) { return a - b; }).join(',');
      triByKey.set(vs, t);
    }
    for (var i = 0; i < origPairs.pairs.length; i++) {
      var pr = origPairs.pairs[i];
      var q = pr.quad;
      var fp0 = pidToFinal.get(q[0]), fp1 = pidToFinal.get(q[1]), fp2 = pidToFinal.get(q[2]), fp3 = pidToFinal.get(q[3]);
      if (fp0 === undefined || fp1 === undefined || fp2 === undefined || fp3 === undefined) continue;
      var kA = [fp0, fp1, fp2].sort(function (a, b) { return a - b; }).join(',');
      var kB = [fp0, fp2, fp3].sort(function (a, b) { return a - b; }).join(',');
      var tA = triByKey.get(kA), tB = triByKey.get(kB);
      if (tA === undefined || tB === undefined) continue;
      survived++;
      var joint = !!(jointTriOrig && (jointTriOrig[pr.tA] || jointTriOrig[pr.tB]));
      seeds.push({ quad: [fp0, fp1, fp2, fp3], tA: tA, tB: tB, joint: joint });
    }
    return { seeds: seeds, survived: survived, total: origPairs.pairs.length };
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
    return { geometry: g2, trisBefore: trisBefore, trisAfter: triCountOfGeo(g2), simplified: triCountOfGeo(g2) < trisBefore, meshoptErr: out.err };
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
     [p,u,q,v], tris = tam giác còn lại) + thống kê lý do bỏ qua.
     ĐƯỜNG 1: opts.originalQuads = [{quad:[a,b,c,d], tA, tB, joint}]
     (quad gốc còn sống sót sau decimate, đường chéo a–c) được seed
     TRƯỚC lượt greedy; opts.seedMaxAngleDeg chỉnh riêng ngưỡng
     dihedral cho seed (mặc định = ngưỡng gộp). */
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
    /* Kiểm hình học 1 quad [p,u,q,v] (đường chéo u–v): lồi bằng phép
       thử 2 ĐƯỜNG CHÉO cắt nhau trong mặt phẳng trung bình Newell +
       tỉ lệ cạnh ≤ maxAspect. Trả 'ok' | 'degenerate' | 'nonConvex' |
       'aspect'. Dùng chung cho ứng viên greedy lẫn seed quad gốc
       (đường 1) để 2 đường qua cùng 1 cổng chất lượng. */
    var tmpQ = [0, 0, 0];
    function validateQuadGeometry(quad) {
      var qnx = 0, qny = 0, qnz = 0;
      for (var qi = 0; qi < 4; qi++) {
        var c0 = quad[qi], c1 = quad[(qi + 1) % 4];
        var x0 = pos.getX(c0), y0 = pos.getY(c0), z0 = pos.getZ(c0);
        var x1 = pos.getX(c1), y1 = pos.getY(c1), z1 = pos.getZ(c1);
        qnx += (y0 - y1) * (z0 + z1); qny += (z0 - z1) * (x0 + x1); qnz += (x0 - x1) * (y0 + y1);
      }
      var qnl = Math.sqrt(qnx * qnx + qny * qny + qnz * qnz);
      if (qnl < 1e-12) return 'degenerate';
      qnx /= qnl; qny /= qnl; qnz /= qnl;
      var minE = Infinity, maxE = 0;
      for (var qj = 0; qj < 4; qj++) {
        var v0 = quad[qj], v1 = quad[(qj + 1) % 4];
        vsub(v1, v0, tmpQ);
        var el = vlen(tmpQ);
        if (el < minE) minE = el;
        if (el > maxE) maxE = el;
      }
      var p = quad[0], u = quad[1], q = quad[2], v = quad[3];
      var pqx = pos.getX(q) - pos.getX(p), pqy = pos.getY(q) - pos.getY(p), pqz = pos.getZ(q) - pos.getZ(p);
      var upx = pos.getX(u) - pos.getX(p), upy = pos.getY(u) - pos.getY(p), upz = pos.getZ(u) - pos.getZ(p);
      var vpx = pos.getX(v) - pos.getX(p), vpy = pos.getY(v) - pos.getY(p), vpz = pos.getZ(v) - pos.getZ(p);
      var c1x = pqy * upz - pqz * upy, c1y = pqz * upx - pqx * upz, c1z = pqx * upy - pqy * upx;
      var c2x = pqy * vpz - pqz * vpy, c2y = pqz * vpx - pqx * vpz, c2z = pqx * vpy - pqy * vpx;
      var d1 = c1x * qnx + c1y * qny + c1z * qnz;
      var d2 = c2x * qnx + c2y * qny + c2z * qnz;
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
      if (!convex) return 'nonConvex';
      if (minE <= 1e-9 || maxE / minE > maxAspect) return 'aspect';
      return 'ok';
    }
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
      var vres = validateQuadGeometry(quad);
      if (vres === 'degenerate') { skipped.degenerate++; return; }
      if (vres === 'nonConvex') { skipped.nonConvex++; return; }
      if (vres === 'aspect') { skipped.aspect++; return; }
      /* ĐƯỜNG 2 (V1b): tỉ lệ dài r = cạnh chung / TB 4 cạnh ngoài.
         Đường chéo quad gốc dài ~√2× cạnh bên (p50 r ≈ 1,42), cạnh
         giữa 2 quad ≈ 1× cạnh bên (p50 r ≈ 0,82) — chấm điểm
         dot + (r−1) khôi phục ~85% quad gốc mà không cần ground
         truth (đo ở vòng 2, đường 2+3). */
      vsub(v, u, tmpA);
      var edgeLen = vlen(tmpA);
      var outerMean = 0;
      for (var qe = 0; qe < 4; qe++) { vsub(quad[(qe + 1) % 4], quad[qe], tmpA); outerMean += vlen(tmpA); }
      outerMean /= 4;
      var rRatio = outerMean > 0 ? edgeLen / outerMean : 1;
      cands.push({ tA: tA, tB: tB, quad: quad, dot: dot, r: rRatio });
    });
    /* Greedy: mặc định phẳng nhất gộp trước (mergeScore 'dot' — hành
       vi vòng 1, giữ nguyên); 'v1b' chấm dot + 1,0×(r−1) — ưu tiên
       cạnh chung dài (nghi là đường chéo quad gốc). */
    var mergeScore = opts.mergeScore || 'dot';
    function candScore(c) { return (mergeScore === 'v1b') ? c.dot + 1.0 * (c.r - 1) : c.dot; }
    cands.sort(function (a, b) { return candScore(b) - candScore(a); });
    var used = new Uint8Array(nTri);
    var valence = new Map();
    var quads = [];
    var skippedValence = 0;
    /* ĐƯỜNG 1 — seed quad gốc TRƯỚC lượt greedy. Mỗi seed là 1 quad
       gốc còn sống sót sau decimate: 2 tam giác của nó không thuộc
       polygon nào khác nên các seed không cạnh tranh tam giác với
       nhau (chỉ cạnh tranh valence đỉnh). Seed qua cùng cổng chất
       lượng: tồn tại đúng 2 tam giác chung đường chéo gốc, không
       chạm vùng khớp, dihedral ≤ ngưỡng seed (mặc định = ngưỡng
       gộp; chỉnh qua opts.seedMaxAngleDeg khi kiểm thử), lồi +
       tỉ lệ cạnh như greedy. Đường chéo gốc nằm trong 1 polygon
       nên KHÔNG BAO GIỜ vượt UV seam / material / biên skin (seam
       chỉ nằm trên cạnh giữa 2 polygon). */
    var seedMaxAngleDeg = (typeof opts.seedMaxAngleDeg === 'number') ? opts.seedMaxAngleDeg : maxAngleDeg;
    var seedMaxAngleCos = Math.cos(seedMaxAngleDeg * Math.PI / 180);
    var seedStats = { offered: 0, seeded: 0, skipped: { invalid: 0, joint: 0, nonPlanar: 0, nonConvex: 0, aspect: 0, degenerate: 0, valence: 0, used: 0 } };
    var origSeeds = opts.originalQuads || null;
    if (origSeeds && origSeeds.length) {
      seedStats.offered = origSeeds.length;
      for (var si = 0; si < origSeeds.length; si++) {
        var sd = origSeeds[si];
        var sq = sd.quad; /* [a,b,c,d], đường chéo gốc a–c, tris (a,b,c)+(a,c,d) */
        var sA = sq[0], sB = sq[1], sC = sq[2], sD = sq[3];
        var stA = sd.tA, stB = sd.tB;
        var dKey = (sA < sC) ? (sA + '_' + sC) : (sC + '_' + sA);
        var dent = edgeMap.get(dKey);
        if (!dent || dent.tris.length !== 2) { seedStats.skipped.invalid++; continue; }
        var hasA = dent.tris[0] === stA || dent.tris[1] === stA;
        var hasB = dent.tris[0] === stB || dent.tris[1] === stB;
        if (!hasA || !hasB || stA === stB) { seedStats.skipped.invalid++; continue; }
        if (triThird(stA, sA, sC) !== sB || triThird(stB, sA, sC) !== sD) {
          /* Thử hoán đổi tA/tB (phòng khi thứ tự tam giác đảo). */
          if (triThird(stA, sA, sC) === sD && triThird(stB, sA, sC) === sB) { var tmpT = stA; stA = stB; stB = tmpT; }
          else { seedStats.skipped.invalid++; continue; }
        }
        if (used[stA] || used[stB]) { seedStats.skipped.used++; continue; }
        if (sd.joint && opts.protectJoints !== false) { seedStats.skipped.joint++; continue; }
        var sdot = normals[stA * 3] * normals[stB * 3] + normals[stA * 3 + 1] * normals[stB * 3 + 1] + normals[stA * 3 + 2] * normals[stB * 3 + 2];
        if (sdot < seedMaxAngleCos) { seedStats.skipped.nonPlanar++; continue; }
        var gQuad = [sB, sA, sD, sC]; /* dạng greedy [p,u,q,v], đường chéo u–v = a–c */
        var sv = validateQuadGeometry(gQuad);
        if (sv === 'degenerate') { seedStats.skipped.degenerate++; continue; }
        if (sv === 'nonConvex') { seedStats.skipped.nonConvex++; continue; }
        if (sv === 'aspect') { seedStats.skipped.aspect++; continue; }
        var okV2 = true;
        for (var qk3 = 0; qk3 < 4; qk3++) { if ((valence.get(gQuad[qk3]) || 0) >= MERGE_MAX_VALENCE) { okV2 = false; break; } }
        if (!okV2) { seedStats.skipped.valence++; continue; }
        used[stA] = 1; used[stB] = 1;
        for (var qk4 = 0; qk4 < 4; qk4++) valence.set(gQuad[qk4], (valence.get(gQuad[qk4]) || 0) + 1);
        quads.push(gQuad);
        seedStats.seeded++;
      }
    }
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
      quadList: quads, maxValence: maxValence, skipped: skipped,
      seedStats: seedStats, seededQuads: seedStats.seeded
    };
    try {
      geometry.userData = geometry.userData || {};
      geometry.userData.retopo = {
        quads: quads.length, tris: trisLeft,
        quadList: quads, maxValence: maxValence, skipped: skipped,
        seedStats: seedStats, seededQuads: seedStats.seeded
      };
    } catch (e) {}
    return result;
  }

  /* ---------------- ĐƯỜNG 2+3 (vòng 2): collapse giữ quad ----------------
     Meshopt không có per-edge weight (chỉ cờ LockBorder) nên không phạt
     trực tiếp việc phá quad gốc. D2 hybrid: meshopt tới T_mid → gộp
     giữa V1b (quad đã tạo được BẢO VỆ) → collapse cạnh chung của 2 tam
     giác CHƯA gộp cho tới targetTris. Collapse 1 cạnh (a,b) chỉ làm
     suy biến đúng 2 tam giác chứa nó (link-condition); các quad kề
     chỉ bị dời tối đa 1 đỉnh (survivor ưu tiên đỉnh thuộc quad để giữ
     nguyên hình quad). Mỗi collapse: −2 tris, 0 quad mất.
     Cổng pháp tuyến (60°): chặn gộp 2 mặt của chi tiết mỏng 2 lớp
     (vạt áo dài — 2 đỉnh gần nhau nhưng thuộc 2 lớp pháp tuyến ngược
     nhau; cap dài cạnh KHÔNG chặn được).
     SỬA VỠ: không collapse cạnh thuộc component <16 tris (đảo rời bị ăn
     sạch) + tính lại normal sau khi đổi tam giác (normal cũ stale).
     opts.minComponentTris chỉnh ngưỡng (mặc định MIN_COMPONENT_TRIS).
     Trả { geometry, tris, collapses, stopped, skippedNormal, merges } —
     merges là [r, s] từng lần collapse (chỉ số đỉnh TRƯỚC compact):
     quad kề chỉ đổi đỉnh theo map này, không mất (2 tris của quad
     vẫn còn sau khi thay đỉnh đã gộp bằng survivor của nó). */
  function collapseTrisOnly(geo, quadList, targetTris, opts) {
    opts = opts || {};
    var THREE = getThree();
    if (!THREE || !geo || !geo.index || !geo.index.array) {
      return { geometry: geo, tris: triCountOfGeo(geo), collapses: 0, stopped: 'no-index', skippedNormal: 0 };
    }
    var posAttr = geo.attributes.position;
    var nV = posAttr.count;
    var idx = geo.index.array;
    var nTri0 = Math.floor(idx.length / 3);
    var protectedVerts = opts.protectedVerts || null;
    function triKey(a, b, c) { return a + ',' + b + ',' + c; }
    /* Tam giác nào đã nằm trong quad? */
    var inQuad = new Uint8Array(nTri0);
    var triByVerts = new Map();
    for (var i = 0; i < nTri0; i++) {
      var vs = [idx[i * 3], idx[i * 3 + 1], idx[i * 3 + 2]].sort(function (a, b) { return a - b; }).join(',');
      triByVerts.set(vs, i);
    }
    (quadList || []).forEach(function (quad) {
      var p = quad[0], u = quad[1], q = quad[2], v = quad[3];
      var k1 = [u, v, p].sort(function (a, b) { return a - b; }).join(',');
      var k2 = [v, u, q].sort(function (a, b) { return a - b; }).join(',');
      var t1 = triByVerts.get(k1), t2 = triByVerts.get(k2);
      if (t1 !== undefined) inQuad[t1] = 1;
      if (t2 !== undefined) inQuad[t2] = 1;
    });
    var px = new Float64Array(nV), py = new Float64Array(nV), pz = new Float64Array(nV);
    for (var vi = 0; vi < nV; vi++) { px[vi] = posAttr.getX(vi); py[vi] = posAttr.getY(vi); pz[vi] = posAttr.getZ(vi); }
    /* Danh sách tam giác sống: [a,b,c, state] — 1=tri lẻ sống, 2=tri trong quad, 0=chết. */
    var tris = [];
    for (var ti = 0; ti < nTri0; ti++) tris.push([idx[ti * 3], idx[ti * 3 + 1], idx[ti * 3 + 2], inQuad[ti] ? 2 : 1]);
    var aliveTris = nTri0;
    var vertTris = new Map(); /* v -> Set(triIdx) */
    var vertNbrs = new Map(); /* v -> Set(nbr) */
    function addTriToMaps(ti2) {
      var t = tris[ti2];
      for (var k = 0; k < 3; k++) {
        var v = t[k];
        var s = vertTris.get(v); if (!s) { s = new Set(); vertTris.set(v, s); }
        s.add(ti2);
        var nb = vertNbrs.get(v); if (!nb) { nb = new Set(); vertNbrs.set(v, nb); }
        nb.add(t[(k + 1) % 3]); nb.add(t[(k + 2) % 3]);
      }
    }
    for (var ai = 0; ai < nTri0; ai++) addTriToMaps(ai);
    var quadVert = new Uint8Array(nV);
    (quadList || []).forEach(function (quad) { for (var k = 0; k < 4; k++) quadVert[quad[k]] = 1; });
    /* Bảo vệ mảnh nhỏ (SỬA VỠ): component (liên thông theo đỉnh HOẶC vị trí
       trùng nhau — xem dưới) nào có < minComponentTris tris thì KHÔNG
       collapse cạnh của nó — đảo rời 2-tri bị collapse ăn sạch (6→0 tris
       ở minimal repro), hộp 12-tri về 2 tris sau 5 lần collapse. Tính 1
       lần ở đầu: collapse chỉ gộp đỉnh, không tách component nên kích
       thước ban đầu là chặn trên an toàn cho cả vòng lặp. */
    var minCompTris = (typeof opts.minComponentTris === 'number') ? opts.minComponentTris : MIN_COMPONENT_TRIS;
    var compParent = new Int32Array(nV);
    for (var cpi = 0; cpi < nV; cpi++) compParent[cpi] = cpi;
    function compFind(x) { while (compParent[x] !== x) { compParent[x] = compParent[compParent[x]]; x = compParent[x]; } return x; }
    for (var cti = 0; cti < nTri0; cti++) {
      var ct = tris[cti];
      var cr0 = compFind(ct[0]), cr1 = compFind(ct[1]), cr2 = compFind(ct[2]);
      if (cr0 !== cr1) compParent[cr0] = cr1;
      if (cr1 !== cr2) compParent[cr1] = cr2;
    }
    /* Gộp thêm theo VỊ TRÍ trùng nhau: các mảnh của cùng 1 bề mặt chỉ tách
       nhau bởi UV seam / normal khác (Tripo: 1.713 component index nhưng
       posComponents = 1) KHÔNG phải đảo rời — không được bảo vệ khỏi
       collapse (chỉ gộp theo index thì Tripo @9500 mất 4 lần collapse,
       quad 83,3→82,9%). Đảo rời THẬT (không chạm gì bằng vị trí) mới là
       component nhỏ cần bảo vệ. */
    var posKeyToVert = new Map();
    for (var pvi = 0; pvi < nV; pvi++) {
      var pk = px[pvi].toFixed(5) + '|' + py[pvi].toFixed(5) + '|' + pz[pvi].toFixed(5);
      var pv = posKeyToVert.get(pk);
      if (pv === undefined) posKeyToVert.set(pk, pvi);
      else { var pra = compFind(pv), prb = compFind(pvi); if (pra !== prb) compParent[pra] = prb; }
    }
    var compTriCount = new Map();
    var triComp = new Int32Array(nTri0);
    for (var cti2 = 0; cti2 < nTri0; cti2++) {
      var crc = compFind(tris[cti2][0]);
      triComp[cti2] = crc;
      compTriCount.set(crc, (compTriCount.get(crc) || 0) + 1);
    }
    function edgeLen(a, b) {
      var dx = px[a] - px[b], dy = py[a] - py[b], dz = pz[a] - pz[b];
      return Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
    /* Ứng viên: cạnh chung của đúng 2 tri lẻ. Mảng + sort lười: mỗi vòng
       tìm min bằng linear scan (T_mid ~60k tris → ứng viên vài nghìn,
       collapse vài nghìn lần — chấp nhận được). */
    var cands = [];
    var edgeTris = new Map(); /* key a_b -> [t1,t2] */
    for (var ei = 0; ei < nTri0; ei++) {
      if (tris[ei][3] !== 1) continue;
      for (var ek = 0; ek < 3; ek++) {
        var a = tris[ei][ek], b = tris[ei][(ek + 1) % 3];
        var key = a < b ? a + '_' + b : b + '_' + a;
        var e = edgeTris.get(key);
        if (!e) { e = []; edgeTris.set(key, e); }
        e.push(ei);
      }
    }
    edgeTris.forEach(function (ts, key) {
      if (ts.length !== 2) return;
      if (tris[ts[0]][3] !== 1 || tris[ts[1]][3] !== 1) return;
      if ((compTriCount.get(triComp[ts[0]]) || 0) < minCompTris) return; /* mảnh nhỏ: không collapse */
      var parts = key.split('_');
      var a = +parts[0], b = +parts[1];
      if (protectedVerts && (protectedVerts.has(a) || protectedVerts.has(b))) return;
      cands.push({ a: a, b: b, len: edgeLen(a, b) });
    });
    var collapses = 0;
    var stopped = 'target-reached';
    var skippedNormal = 0;
    /* Giới hạn số lần collapse mỗi lần gọi (opts.maxCollapses): pipeline
       collapse theo chunk (xem retopologize) — đo cổng độ lệch sau mỗi
       chunk thay vì làm hết rồi mới đo (làm hết rồi rollback thì mất cả
       nghìn lần collapse tốt chỉ vì vài lần cuối vượt cổng). */
    var maxCollapses = (typeof opts.maxCollapses === 'number' && opts.maxCollapses >= 0) ? opts.maxCollapses : Infinity;
    var merges = []; /* [r, s] từng lần collapse r→s — để kiểm chứng/khôi phục: quad kề chỉ đổi đỉnh theo map này, không mất. */
    function avgNormalAround(v, excludeT1, excludeT2) {
      var nx = 0, ny = 0, nz = 0;
      (vertTris.get(v) || new Set()).forEach(function (tj) {
        if (tj === excludeT1 || tj === excludeT2) return;
        var t = tris[tj];
        if (t[3] === 0) return;
        var ax = px[t[0]], ay = py[t[0]], az = pz[t[0]];
        var bx = px[t[1]], by = py[t[1]], bz = pz[t[1]];
        var cx = px[t[2]], cy = py[t[2]], cz = pz[t[2]];
        var e1x = bx - ax, e1y = by - ay, e1z = bz - az;
        var e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
        nx += e1y * e2z - e1z * e2y; ny += e1z * e2x - e1x * e2z; nz += e1x * e2y - e1y * e2x;
      });
      var l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (l < 1e-12) return null;
      return [nx / l, ny / l, nz / l];
    }
    /* Link-condition: collapse (r→s) an toàn nếu N(r) ∩ N(s) = đúng 2 đỉnh
       (2 đỉnh đối của 2 tam giác chung cạnh). */
    function linkOk(r, s) {
      var nr = vertNbrs.get(r), ns = vertNbrs.get(s);
      if (!nr || !ns) return false;
      var common = 0;
      nr.forEach(function (v) { if (v !== s && ns.has(v)) common++; });
      return common === 2;
    }
    while (aliveTris > targetTris) {
      if (collapses >= maxCollapses) { stopped = 'max-collapses'; break; }
      if (!cands.length) { stopped = 'no-candidates'; break; }
      var maxLen = opts.maxCollapseLen || Infinity;
      var bi = -1, bl = Infinity;
      for (var ci = 0; ci < cands.length; ci++) {
        if (cands[ci].len <= maxLen && cands[ci].len < bl) { bl = cands[ci].len; bi = ci; }
      }
      if (bi < 0) { stopped = 'length-cap'; break; }
      var cand = cands[bi];
      cands[bi] = cands[cands.length - 1]; cands.pop();
      var ca = cand.a, cb = cand.b;
      /* Cạnh còn là cạnh chung của đúng 2 tri lẻ sống? (tính lại tại chỗ —
         edgeTris ban đầu đã lỗi thời sau các lần collapse). */
      var shared = [];
      (vertTris.get(ca) || new Set()).forEach(function (tj) {
        if (tris[tj][3] !== 1) return;
        var tt = tris[tj];
        if (tt[0] === cb || tt[1] === cb || tt[2] === cb) shared.push(tj);
      });
      if (shared.length !== 2) continue;
      var t1 = shared[0], t2 = shared[1];
      if (opts.maxNormalAngleDeg) {
        var nr = avgNormalAround(ca, t1, t2), ns = avgNormalAround(cb, t1, t2);
        if (nr && ns) {
          var dot = nr[0] * ns[0] + nr[1] * ns[1] + nr[2] * ns[2];
          var ang = Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI;
          if (ang > opts.maxNormalAngleDeg) { skippedNormal++; continue; }
        }
      }
      /* Survivor: ưu tiên đỉnh thuộc quad (giữ nguyên hình quad). */
      var s, r;
      if (quadVert[ca] && !quadVert[cb]) { s = ca; r = cb; }
      else if (quadVert[cb] && !quadVert[ca]) { s = cb; r = ca; }
      else { s = ca; r = cb; }
      if (protectedVerts && protectedVerts.has(r)) continue;
      if (!linkOk(r, s)) continue;
      /* Collapse r → s: mọi tri chứa r (trừ t1,t2) đổi r thành s. */
      var affected = Array.from(vertTris.get(r) || []);
      for (var ak = 0; ak < affected.length; ak++) {
        var ti3 = affected[ak];
        if (ti3 === t1 || ti3 === t2) continue;
        var t3 = tris[ti3];
        for (var j = 0; j < 3; j++) if (t3[j] === r) t3[j] = s;
      }
      tris[t1][3] = 0; tris[t2][3] = 0; aliveTris -= 2;
      var sSet = vertTris.get(s); if (!sSet) { sSet = new Set(); vertTris.set(s, sSet); }
      affected.forEach(function (ti4) { if (ti4 !== t1 && ti4 !== t2) sSet.add(ti4); });
      vertTris.delete(r);
      var nbrsR = vertNbrs.get(r) || new Set();
      var nbrsS = vertNbrs.get(s); if (!nbrsS) { nbrsS = new Set(); vertNbrs.set(s, nbrsS); }
      nbrsR.forEach(function (v) {
        if (v === s) return;
        nbrsS.add(v);
        var nv = vertNbrs.get(v);
        if (nv) { nv.delete(r); nv.add(s); }
      });
      nbrsS.delete(r);
      vertNbrs.delete(r);
      merges.push([r, s]);
      /* Thêm ứng viên mới cho mọi cạnh của các tri bị đổi + tri kề s. */
      var checkTris = new Set(affected);
      (vertTris.get(s) || new Set()).forEach(function (ti5) { checkTris.add(ti5); });
      var seenEdge = new Set();
      checkTris.forEach(function (ti6) {
        var t6 = tris[ti6];
        if (t6[3] !== 1) return;
        if ((compTriCount.get(triComp[ti6]) || 0) < minCompTris) return; /* mảnh nhỏ: không collapse */
        for (var k6 = 0; k6 < 3; k6++) {
          var u = t6[k6], v = t6[(k6 + 1) % 3];
          var ek = u < v ? u + '_' + v : v + '_' + u;
          if (seenEdge.has(ek)) continue;
          seenEdge.add(ek);
          var cnt = 0;
          (vertTris.get(u) || new Set()).forEach(function (tj) {
            if (tris[tj][3] !== 1) return;
            var tt = tris[tj];
            if ((tt[0] === u || tt[1] === u || tt[2] === u) && (tt[0] === v || tt[1] === v || tt[2] === v)) cnt++;
          });
          if (cnt === 2) cands.push({ a: u, b: v, len: edgeLen(u, v) });
        }
      });
      collapses++;
    }
    /* Rebuild geometry: index từ tris sống (bỏ tri suy biến + trùng). */
    var seen = new Set();
    var newIdx = [];
    for (var ri = 0; ri < tris.length; ri++) {
      var rt = tris[ri];
      if (rt[3] === 0) continue;
      if (rt[0] === rt[1] || rt[1] === rt[2] || rt[2] === rt[0]) continue;
      var ks = [rt[0], rt[1], rt[2]].sort(function (x, y) { return x - y; }).join(',');
      if (seen.has(ks)) continue;
      seen.add(ks);
      newIdx.push(rt[0], rt[1], rt[2]);
    }
    var g2 = new THREE.BufferGeometry();
    Object.keys(geo.attributes).forEach(function (name) { g2.setAttribute(name, geo.attributes[name].clone()); });
    g2.setIndex(new THREE.BufferAttribute(new Uint32Array(newIdx), 1));
    /* Tính lại normal cho lưới mới (SỬA VỠ): normal cũ là của tam giác cũ
       (stale) nên đếm flipped tris sau collapse bị sai + render tối sai
       hướng ở vùng đã collapse. Cùng cách decimate đã làm. */
    if (g2.attributes.normal) g2.deleteAttribute('normal');
    g2.computeVertexNormals();
    g2.computeBoundingBox(); g2.computeBoundingSphere();
    var g3 = compactGeometry(g2);
    return { geometry: g3, tris: Math.floor(newIdx.length / 3), collapses: collapses, stopped: stopped, skippedNormal: skippedNormal, merges: merges };
  }

  /* Trung vị dài cạnh (lấy mẫu tối đa ~5.000 tam giác) — dùng làm cap
     collapse (2,5× trung vị, theo từng mesh, không hardcode cm). */
  function medianEdge(geo) {
    var pos = geo.attributes.position;
    var idx = geo.index ? geo.index.array : null;
    var nTri = triCountOfGeo(geo);
    var lens = [];
    var step = Math.max(1, Math.floor(nTri / 5000));
    for (var t = 0; t < nTri; t += step) {
      for (var k = 0; k < 3; k++) {
        var a = idx ? idx[t * 3 + k] : t * 3 + k;
        var b = idx ? idx[t * 3 + (k + 1) % 3] : t * 3 + (k + 1) % 3;
        lens.push(Math.sqrt(
          (pos.getX(a) - pos.getX(b)) * (pos.getX(a) - pos.getX(b)) +
          (pos.getY(a) - pos.getY(b)) * (pos.getY(a) - pos.getY(b)) +
          (pos.getZ(a) - pos.getZ(b)) * (pos.getZ(a) - pos.getZ(b))));
      }
    }
    lens.sort(function (x, y) { return x - y; });
    return lens[Math.floor(lens.length / 2)] || 1;
  }

  /* jointTri + protectedVerts trên 1 geometry CỤ THỂ (đúng chỉ số).
     SỬA BUG VÒNG 1 (cả 2 worker vòng 2 đều phát hiện): jointTri trước đây
     tính trên geometry GỐC rồi đưa cho mergeQuads trên geometry ĐÃ
     decimate — decimate (đặc biệt đường joint-split của ArpDecimate)
     xếp lại thứ tự tam giác nên chỉ số lệch nhau, luật "không gộp qua
     vùng khớp" ở lượt greedy gần như không ăn khớp. Từ vòng 2, tính
     lại sau MỖI lần geometry đổi (sau decimate, sau collapse) bằng tâm
     tam giác (world) so khớp + đỉnh trong bán kính khớp. */
  function jointMasks(geo, mesh, joints, radius) {
    var nTri = triCountOfGeo(geo);
    var jointTri = new Uint8Array(nTri);
    var protVerts = new Set();
    if (!joints || !joints.length) return { jointTri: jointTri, protVerts: protVerts };
    var pos = geo.attributes.position;
    var idx = geo.index ? geo.index.array : null;
    var r2 = radius * radius;
    var mw = mesh && mesh.matrixWorld ? mesh.matrixWorld.elements : null;
    function wpos(i) {
      var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (mw) {
        var wx = mw[0] * x + mw[4] * y + mw[8] * z + mw[12];
        var wy = mw[1] * x + mw[5] * y + mw[9] * z + mw[13];
        var wz = mw[2] * x + mw[6] * y + mw[10] * z + mw[14];
        return [wx, wy, wz];
      }
      return [x, y, z];
    }
    function nearJoint(x, y, z) {
      for (var j = 0; j < joints.length; j++) {
        var dx = x - joints[j].x, dy = y - joints[j].y, dz = z - joints[j].z;
        if (dx * dx + dy * dy + dz * dz < r2) return true;
      }
      return false;
    }
    for (var v = 0; v < pos.count; v++) {
      var w = wpos(v);
      if (nearJoint(w[0], w[1], w[2])) protVerts.add(v);
    }
    for (var t = 0; t < nTri; t++) {
      var i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
      var cx = (pos.getX(i0) + pos.getX(i1) + pos.getX(i2)) / 3;
      var cy = (pos.getY(i0) + pos.getY(i1) + pos.getY(i2)) / 3;
      var cz = (pos.getZ(i0) + pos.getZ(i1) + pos.getZ(i2)) / 3;
      var wx = cx, wy = cy, wz = cz;
      if (mw) {
        wx = mw[0] * cx + mw[4] * cy + mw[8] * cz + mw[12];
        wy = mw[1] * cx + mw[5] * cy + mw[9] * cz + mw[13];
        wz = mw[2] * cx + mw[6] * cy + mw[10] * cz + mw[14];
      }
      if (nearJoint(wx, wy, wz)) jointTri[t] = 1;
    }
    return { jointTri: jointTri, protVerts: protVerts };
  }

  /* ---------------- độ lệch bề mặt (lấy mẫu có seed) ----------------
     Lấy K điểm trên bề mặt GỐC (theo diện tích, RNG seed cố định),
     đo khoảng cách tới bề mặt MỚI qua lưới đều (cell = diag/24).
     Trả { max, mean, p95, unit:'mm', samples, fallbacks, hist,
     fracOver2, fracOver5, bruteForce } — fallbacks là số mẫu phải đo
     tới đỉnh gần nhất thay vì mặt (khi ô lưới trống); >5% thì số liệu
     chỉ là xấp xỉ, báo rõ. Mesh ≤1000 tris thì brute-force (fallbacks
     luôn 0). mmPerUnit xem sampleDeviation (tham số thứ 4). */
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
    /* Bbox + lưới đều trên mesh MỚI. Mesh ít tris (≤1000): brute-force toàn
       bộ tam giác cho mỗi mẫu — không lưới, không fallback, số đo chính xác
       tuyệt đối (mesh nhỏ là nơi lưới đều báo số giả 66–274 mm). */
    var bruteForce = nTri <= DEVIATION_BRUTE_FORCE_MAX_TRIS;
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
    if (!bruteForce) {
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
      if (span > DEVIATION_GRID_SPAN_CAP) { /* tam giác quá lớn so với cell: chỉ ghi ô tâm */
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
    /* Tổng tiền tố diện tích + tìm nhị phân: chọn tam giác theo diện tích
       trong O(log n) thay vì quét tuyến tính O(n) mỗi mẫu — mesh 1,9M tris
       thì quét tuyến tính là 2000 mẫu × ~1M lần cộng dồn (đo lệch tốn
       hàng chục giây, và cổng đo gọi sampleDeviation nhiều lần/mesh).
       Cộng dồn theo đúng thứ tự quét cũ nên kết quả chọn giống hệt. */
    var prefix = new Float64Array(oTri + 1);
    for (var t5 = 0; t5 < oTri; t5++) prefix[t5 + 1] = prefix[t5] + areas[t5];
    var rng = mulberry32(12345);
    var dists = new Float64Array(K);
    var fallbacks = 0;
    for (var s = 0; s < K; s++) {
      /* Chọn tam giác theo diện tích + điểm barycentric ngẫu nhiên. */
      var r = rng() * totalArea, ti = oTri - 1;
      var lo = 0, hi = oTri - 1;
      while (lo <= hi) {
        var mid = (lo + hi) >> 1;
        if (prefix[mid + 1] >= r) { ti = mid; hi = mid - 1; }
        else lo = mid + 1;
      }
      var r1 = rng(), r2 = rng();
      if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2; }
      var r3 = 1 - r1 - r2;
      var b0 = oTriVert(ti, 0), b1 = oTriVert(ti, 1), b2 = oTriVert(ti, 2);
      var px = r1 * oPos.getX(b0) + r2 * oPos.getX(b1) + r3 * oPos.getX(b2);
      var py = r1 * oPos.getY(b0) + r2 * oPos.getY(b1) + r3 * oPos.getY(b2);
      var pz = r1 * oPos.getZ(b0) + r2 * oPos.getZ(b1) + r3 * oPos.getZ(b2);
      /* Tìm tam giác mới gần nhất: brute-force toàn bộ (mesh nhỏ) hoặc
         ô của điểm + các shell kề (mesh lớn). */
      var best = Infinity;
      if (bruteForce) {
        for (var bt = 0; bt < nTri; bt++) {
          var b0 = nTriVert(bt, 0), b1 = nTriVert(bt, 1), b2 = nTriVert(bt, 2);
          var bd = pointTriDistance(px, py, pz,
            nPos.getX(b0), nPos.getY(b0), nPos.getZ(b0),
            nPos.getX(b1), nPos.getY(b1), nPos.getZ(b1),
            nPos.getX(b2), nPos.getY(b2), nPos.getZ(b2));
          if (bd < best) best = bd;
        }
      } else {
      var cx0 = Math.floor((px - minX) / cell), cy0 = Math.floor((py - minY) / cell), cz0 = Math.floor((pz - minZ) / cell);
      var checked = {};
      for (var shell = 0; shell <= DEVIATION_SEARCH_SHELLS && best === Infinity; shell++) {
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
    /* Histogram lệch (mm): cổng độ lệch + báo cáo dùng nó thay cho 1 số max
       duy nhất — max 1 mẫu không nói được bao nhiêu % bề mặt hỏng. */
    var hist = [0, 0, 0, 0, 0, 0]; /* ≤0,5 · 0,5–2 · 2–5 · 5–10 · 10–20 · >20 mm */
    var over2 = 0, over5 = 0;
    for (var s2 = 0; s2 < K; s2++) {
      sum += dists[s2]; if (dists[s2] > mx) mx = dists[s2];
      var dmm = dists[s2] * mm;
      if (dmm <= 0.5) hist[0]++;
      else if (dmm <= 2) hist[1]++;
      else if (dmm <= 5) hist[2]++;
      else if (dmm <= 10) hist[3]++;
      else if (dmm <= 20) hist[4]++;
      else hist[5]++;
      if (dmm > 2) over2++;
      if (dmm > 5) over5++;
    }
    return {
      max: mx * mm, mean: sum / K * mm, p95: sorted[Math.min(K - 1, Math.floor(K * 0.95))] * mm,
      unit: 'mm', samples: K, fallbacks: fallbacks,
      approximate: fallbacks > K * 0.05,
      hist: hist, fracOver2: over2 / K, fracOver5: over5 / K,
      bruteForce: bruteForce
    };
  }

  /* ---------------- cổng độ lệch (SỬA VỠ) ----------------
     Một stage chỉ được "đạt" khi bề mặt sau stage vẫn gần gốc:
     p95 ≤ DEV_GATE_P95_MM và max ≤ DEV_GATE_MAX_MM. Ngưỡng hiệu chỉnh
     bằng số đo thật (probe-exp): stage sạch có max ≤ ~6 mm / p95 ≤3 mm;
     stage vỡ có max ≥12 mm / p95 ≥5 mm. Khi số đo là xấp xỉ
     (fallbacks >5% — không nên xảy ra sau khi sửa sampler) thì bỏ qua
     max (dễ bị fallback thổi phồng) và chỉ cổng bằng p95. Đo lỗi
     (dev null) thì cho qua — không chặn pipeline vì lỗi đo, nhưng ghi
     rõ dev là null trong kết quả. Trả { pass, reason }. */
  function deviationGate(dev) {
    if (!dev) return { pass: true, reason: 'no-measurement' };
    if (typeof dev.p95 !== 'number' || !(dev.p95 >= 0)) return { pass: true, reason: 'no-measurement' };
    if (dev.p95 > DEV_GATE_P95_MM) return { pass: false, reason: 'p95 ' + dev.p95.toFixed(2) + ' mm > ' + DEV_GATE_P95_MM + ' mm' };
    if (!dev.approximate && typeof dev.max === 'number' && dev.max > DEV_GATE_MAX_MM) {
      return { pass: false, reason: 'max ' + dev.max.toFixed(2) + ' mm > ' + DEV_GATE_MAX_MM + ' mm' };
    }
    return { pass: true, reason: 'ok' };
  }

  /* Decimate có cổng + leo thang ngược (bisect): thử thẳng tới targetTris
     trước; nếu cổng độ lệch (đo vs geometry GỐC) không đạt thì thử lại ở
     target trung gian (trung bình nhân giữa mức sạch nhất và mức hỏng
     nhất), tối đa DECIMATE_BISECT_ROUNDS vòng, và giữ mức giảm LỚN NHẤT
     còn sạch. Không có mức nào sạch ngoài gốc thì trả geometry gốc đã weld
     (chỉ gộp quad, lệch 0). Mỗi vòng decimate lại TỪ geometry gốc (không
     decimate nối tiếp — tránh cộng dồn sai số). Trả như decimateOne +
     { gated, gateReason, attempts:[{targetTris, trisAfter, dev, gate}] }.
     origGeo = geometry gốc (chưa weld/decimate) để đo lệch; mmPerUnit =
     số mm trên 1 đơn vị tọa độ (10 nếu file cm, 1000 nếu file m). */
  function decimateGated(geo, targetTris, opts, origGeo, mmPerUnit) {
    opts = opts || {};
    var trisBefore = triCountOfGeo(geo);
    function measure(g) {
      if (!origGeo || !g) return null;
      try { return sampleDeviation(origGeo, g, opts.deviationSamples || DEVIATION_SAMPLES, mmPerUnit); }
      catch (e) { return null; }
    }
    function attempt(target) {
      var d = decimateOne(geo, target, opts);
      if (!d) return null;
      var dev = measure(d.geometry);
      var gate = deviationGate(dev);
      return { d: d, dev: dev, gate: gate, targetTris: target };
    }
    if (trisBefore <= 0) return null;
    if (trisBefore <= targetTris) {
      var gw = weldGeometry(geo);
      return { geometry: gw, trisBefore: trisBefore, trisAfter: triCountOfGeo(gw), simplified: false, gated: false, gateReason: 'no-reduction-needed', attempts: [] };
    }
    var attempts = [];
    var first = attempt(targetTris);
    if (!first) return null;
    attempts.push({ targetTris: first.targetTris, trisAfter: first.d.trisAfter, dev: first.dev, gate: first.gate });
    if (first.gate.pass) {
      return { geometry: first.d.geometry, trisBefore: first.d.trisBefore, trisAfter: first.d.trisAfter, simplified: first.d.simplified, jointProtected: first.d.jointProtected, gated: false, gateReason: 'ok', decimateDev: first.dev, attempts: attempts };
    }
    /* Vòng 1 hỏng: leo thang ngược. goodTris = mức sạch nhất (bắt đầu là
       gốc, lệch 0); badTris = mức hỏng nhất (trisAfter của lần hỏng). */
    var goodTris = trisBefore, badTris = first.d.trisAfter;
    var bestGeo = weldGeometry(geo);
    var bestTris = triCountOfGeo(bestGeo);
    var bestSimplified = false;
    var lastReason = first.gate.reason;
    for (var round = 0; round < DECIMATE_BISECT_ROUNDS; round++) {
      if (badTris <= 0 || goodTris <= badTris) break;
      var mid = Math.floor(Math.sqrt(goodTris * badTris));
      if (mid >= goodTris || mid <= badTris) break;
      if (goodTris - mid < Math.max(10, goodTris * 0.05)) break; /* tiến thêm không đáng */
      var a = attempt(mid);
      if (!a) break;
      attempts.push({ targetTris: a.targetTris, trisAfter: a.d.trisAfter, dev: a.dev, gate: a.gate });
      lastReason = a.gate.reason;
      if (a.d.trisAfter >= goodTris) break; /* meshopt không giảm thêm được */
      if (a.gate.pass) {
        goodTris = a.d.trisAfter;
        bestGeo = a.d.geometry; bestTris = a.d.trisAfter; bestSimplified = a.d.simplified;
      } else {
        badTris = a.d.trisAfter;
      }
    }
    return {
      geometry: bestGeo, trisBefore: trisBefore, trisAfter: bestTris,
      simplified: bestSimplified, gated: true,
      gateReason: 'target ' + targetTris + ' tris lệch quá cổng (' + lastReason + ') — giữ mức sạch nhất ' + bestTris + ' tris',
      decimateDev: measure(bestGeo), attempts: attempts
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
       protectJoints (mặc định true), deviationSamples,
       seedMaxAngleDeg (ĐƯỜNG 1: ngưỡng dihedral riêng cho seed
       quad gốc, mặc định 45 — xem đường 1 §4) }.
     ĐƯỜNG 1: geometry nào có userData.fbxPolySizes (stash ở điểm
     import FBX bằng attachFBXPolygons) thì quad gốc được seed trước
     lượt greedy; không có sizes (GLB, FBX ASCII, parse lỗi) thì
     chạy đúng đường cũ.
     ĐƯỜNG 2+3: decimate tới T_mid = 1,2× targetTris → gộp giữa V1b
     → collapse tris-only theo chunk (200 lần, có cổng độ lệch) →
     gộp cuối 45°/6 (V1b).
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
      /* Đơn vị độ dài (dùng cho cổng độ lệch + đo cuối): file mét
         (H_local≈1–2) → 1000 mm/đơn vị; file cm (H_local≈100) → 10.
         Tính 1 lần ở đây (trước vòng per-mesh) để cổng decimate/collapse
         dùng cùng đơn vị với đo cuối. */
      var mmPerUnit = (H_local > 10) ? 10 : 1000;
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
      /* Chia target tris theo tỉ lệ face từng mesh — NHƯNG mesh nhỏ
         (<MIN_MESH_TRIS tris) KHÔNG bị chia budget: chúng giữ nguyên số
         tris gốc (share = tris gốc, không decimate/collapse — xem § sửa
         vỡ: mesh 12 tris từng bị chia 2 tris ở MỌI target rồi collapse
         tới 2 tris). Budget targetTris chỉ chia cho mesh lớn, theo tỉ lệ
         tris giữa các mesh lớn với nhau. */
      var perMesh = [];
      var bigTotal = 0, bigCount = 0;
      meshes.forEach(function (m) {
        var f0 = triCountOfGeo(m.geometry);
        if (f0 >= MIN_MESH_TRIS) { bigTotal += f0; bigCount++; }
      });
      var doneBig = 0, bigSeen = 0;
      meshes.forEach(function (m, i) {
        var f = triCountOfGeo(m.geometry);
        var share;
        if (f < MIN_MESH_TRIS) {
          share = f; /* mesh nhỏ: giữ nguyên, không giảm */
        } else if (bigCount <= 0) {
          share = f;
        } else {
          bigSeen++;
          if (bigSeen === bigCount) share = Math.max(1, targetTris - doneBig);
          else { share = Math.max(1, Math.floor(targetTris * f / Math.max(1, bigTotal))); doneBig += share; }
        }
        perMesh.push({ mesh: m, orig: origMeshes[i] || null, trisBefore: f, trisTarget: share, smallMesh: f < MIN_MESH_TRIS });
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
            /* Đo lệch vs geometry GỐC của mesh này — cùng 1 hàm cho cổng
               sau decimate/từng chunk collapse và đo cuối (cùng đơn vị mm).
               m.geometry được gán lại qua các bước nên đọc tại lúc gọi. */
            function devVsOrig() {
              if (!pm.orig || !pm.orig.geometry) return null;
              try { return sampleDeviation(pm.orig.geometry, m.geometry, opts.deviationSamples || DEVIATION_SAMPLES, mmPerUnit); }
              catch (e) { return null; }
            }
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
            /* ĐƯỜNG 1 — quad gốc: dựng cặp tam giác quad gốc trên lưới
               đã weld (giữ thứ tự tam giác), tag pid, rồi mới decimate.
               jointTri ở trên tính trên lưới gốc theo đúng thứ tự tam
               giác nên khớp luôn chỉ số tam giác welded (weld giữ thứ
               tự) — dùng nó để đánh dấu seed chạm vùng khớp (chính xác
               hơn jointTri truyền vào mergeQuads cho lượt greedy, vốn
               lệch chỉ số sau decimate — xem REPORT §4). */
            var origPairs = null, origSurvived = null;
            var sizes1 = (geo.userData && geo.userData.fbxPolySizes) || null;
            var geoForDecimate = geo;
            if (sizes1 && sizes1.length) {
              try {
                var weldedPre = weldGeometry(geo);
                var op = originalQuadPairs(weldedPre, sizes1);
                if (op.pairs.length) {
                  origPairs = op;
                  tagPidGeometry(weldedPre);
                  geoForDecimate = weldedPre;
                }
              } catch (e) { origPairs = null; geoForDecimate = geo; }
            }
            /* VÒNG 2 — decimate tới T_mid = 1,2× targetTris (đường 2+3):
               meshopt phá ít cấu trúc quad hơn khi chỉ giảm nhẹ, phần
               còn lại về target bằng collapse giữ quad (không phá quad
               đã gộp). Khi không cần giảm (tris ≤ T_mid) thì
               decimateOne chỉ weld. */
            var seedDeg = (typeof opts.seedMaxAngleDeg === 'number') ? opts.seedMaxAngleDeg : 45;
            var Tmid = Math.floor(pm.trisTarget * 1.2);
            /* Mesh nhỏ: KHÔNG decimate (giữ nguyên tris, chỉ weld để gộp
               quad). decimateGated cũng không được gọi: budget chia theo
               tỉ lệ từng cho mesh 12 tris chỉ 2 tris ở mọi target. */
            var d;
            if (pm.smallMesh) {
              var gwSmall = weldGeometry(geoForDecimate);
              d = { geometry: gwSmall, trisBefore: pm.trisBefore, trisAfter: triCountOfGeo(gwSmall), simplified: false, gated: false, gateReason: 'small-mesh-kept', attempts: [] };
            } else {
              /* Decimate có cổng độ lệch + leo thang ngược (xem
                 decimateGated): vượt cổng thì giữ mức giảm lớn nhất còn
                 sạch thay vì giao mesh hỏng. */
              d = decimateGated(geoForDecimate, Tmid, {
                modelH: H_local, targetError: undefined,
                joints: (protectJoints && joints.length) ? joints : null,
                jointRadius: jointRadius, matrixWorld: m.matrixWorld,
                deviationSamples: opts.deviationSamples
              }, pm.orig ? pm.orig.geometry : null, mmPerUnit);
            }
            if (!d) {
              results.push({ mesh: m.name || ('mesh' + mi), skipped: 'decimate-null', trisBefore: pm.trisBefore, trisAfter: pm.trisBefore });
              return null;
            }
            m.geometry = d.geometry;
            /* ĐƯỜNG 1 — map quad gốc sống sót sau decimate → seed
               mergeQuads. jointTri ở trên tính trên lưới gốc theo đúng
               thứ tự tam giác welded nên vẫn đúng chỉ số để đánh dấu
               seed chạm vùng khớp; lượt greedy dùng jointTri tính LẠI
               trên geometry hiện tại (jointMasks) — xem sửa bug ở đó. */
            var origSeeds = null;
            if (origPairs) {
              try {
                var mapped = mapSurvivingQuads(m.geometry, origPairs, jointTri);
                origSurvived = mapped;
                origSeeds = mapped.seeds;
              } catch (e) { origSeeds = null; }
            }
            /* Map lại seed gốc trên geometry hiện tại (dùng sau mỗi lần
               collapse — pid sống sót qua collapse vì collapse clone đủ
               attribute; seed chỉ sống khi cả 2 tam giác fan còn nguyên
               vẹn với đúng bộ 3 pid). */
            function remapOrigSeeds() {
              if (!origPairs) return null;
              try { return mapSurvivingQuads(m.geometry, origPairs, jointTri).seeds; }
              catch (e) { return null; }
            }
            /* Gộp quad trên geometry đã decimate (seed gốc trước,
               greedy V1b sau — xem mergeQuads). jointTri tính LẠI trên
               geometry hiện tại (sửa bug vòng 1: chỉ số lệch sau decimate). */
            var mg = null;
            var collapseInfo = null;
            var jm = jointMasks(m.geometry, m, joints, jointRadius);
            if (triCountOfGeo(m.geometry) > pm.trisTarget) {
              /* (b) collapse tris-only theo CHUNK (200 lần/chunk) tới
                 targetTris. Mỗi chunk: gộp giữa V1b (ngưỡng CHẶT theo
                 surfaceType) → collapse cap 2,5× cạnh trung vị + cổng
                 pháp tuyến 60° → ĐO CỔNG độ lệch so với gốc. Chunk nào
                 vượt cổng thì BỎ CHUNK ĐÓ và DỪNG, giữ các chunk trước
                 (đã đo là an toàn) — làm hết rồi rollback cả thì mất cả
                 nghìn lần collapse tốt chỉ vì vài lần cuối vượt cổng
                 (lenhhosung @5000: 49,0% quad khi rollback cả → ~53%
                 khi giữ chunk an toàn; kiem hiep @5000: 43,5% → ~47%).
                 Collapse lấy cạnh NGẮN nhất trước nên các chunk đầu là
                 cạnh ngắn nhất — an toàn nhất. */
              var curGeo = m.geometry;
              collapseInfo = { collapses: 0, stopped: 'target-reached', tris: triCountOfGeo(curGeo), medianEdge: medianEdge(curGeo), chunks: 0, gated: false, gateReason: null };
              while (triCountOfGeo(curGeo) > pm.trisTarget) {
                jm = jointMasks(curGeo, m, joints, jointRadius);
                var mgC = mergeQuads(curGeo, { surfaceType: surfaceType, mergeScore: 'v1b', protectJoints: protectJoints, jointTriangles: jm.jointTri, originalQuads: remapOrigSeeds(), seedMaxAngleDeg: seedDeg });
                var medC = medianEdge(curGeo);
                var colC = collapseTrisOnly(curGeo, mgC.quadList, Math.max(pm.trisTarget, triCountOfGeo(curGeo) - 2 * COLLAPSE_CHUNK), { protectedVerts: jm.protVerts, maxCollapseLen: COLLAPSE_CAP_MULT * medC, maxNormalAngleDeg: 60, maxCollapses: COLLAPSE_CHUNK });
                if (colC.collapses === 0) { collapseInfo.stopped = colC.stopped; break; }
                /* Đo cổng trên geometry sau chunk (devVsOrig đọc
                   m.geometry nên gán tạm rồi khôi phục nếu vượt). */
                var prevGeo = m.geometry;
                m.geometry = colC.geometry;
                var gateC = deviationGate(devVsOrig());
                collapseInfo.chunks++;
                if (!gateC.pass) {
                  m.geometry = prevGeo;
                  collapseInfo.gated = true;
                  collapseInfo.gateReason = gateC.reason;
                  collapseInfo.stopped = colC.stopped;
                  break;
                }
                curGeo = colC.geometry;
                collapseInfo.collapses += colC.collapses;
                collapseInfo.tris = colC.tris;
                collapseInfo.stopped = colC.stopped;
                /* KHÔNG break khi chunk báo 'target-reached': target của
                   chunk chỉ là bàn đạp (curTris − 400) — target THẬT
                   (pm.trisTarget) có thể còn xa; điều kiện while ở đầu
                   vòng sẽ dừng đúng lúc khi đã tới target thật. (Bug vòng
                   trước: break ở đây khiến mọi mesh chỉ collapse đúng
                   1 chunk 200 lần — convert @5000 tụt 65,0→61,4%.) */
                if (collapseInfo.chunks >= 100) break;
              }
              m.geometry = curGeo;
              /* (c) gộp cuối — ngưỡng NỚI 45°/tỉ lệ 6, chấm V1b. */
              jm = jointMasks(m.geometry, m, joints, jointRadius);
              mg = mergeQuads(m.geometry, { surfaceType: surfaceType, mergeScore: 'v1b', protectJoints: protectJoints, jointTriangles: jm.jointTri, originalQuads: remapOrigSeeds(), seedMaxAngleDeg: seedDeg, maxAngleDeg: 45, maxAspect: 6 });
            } else {
              /* Merge-only (tris ≤ target): gộp 1 lần bằng ngưỡng nới
                 45°/6 như gộp cuối (đo ở vòng 2: +~8 điểm so với 30°/4). */
              mg = mergeQuads(m.geometry, { surfaceType: surfaceType, mergeScore: 'v1b', protectJoints: protectJoints, jointTriangles: jm.jointTri, originalQuads: origSeeds, seedMaxAngleDeg: seedDeg, maxAngleDeg: 45, maxAspect: 6 });
            }
            /* Gỡ tag pid khỏi geometry kết quả (không để attribute tạm
               lọt vào GLB xuất / scene). */
            untagPidGeometry(m.geometry);
            var uvCheck = verifyUV(m.geometry);
            var skinCheck = verifySkin(m);
            var dev = devVsOrig(); /* đo cuối vs gốc (mmPerUnit tính ở đầu, theo H_local) */
            results.push({
              mesh: m.name || ('mesh' + mi),
              trisBefore: d.trisBefore, trisAfter: d.trisAfter,
              vertsAfter: m.geometry.attributes.position.count,
              simplified: d.simplified, jointProtected: !!d.jointProtected,
              smallMeshKept: !!pm.smallMesh,
              decimateGated: !!d.gated, decimateGateReason: d.gateReason || null,
              decimateAttempts: d.attempts || null, decimateDev: d.decimateDev || null,
              quads: mg.quads, trisLeft: mg.tris, quadRatio: mg.quadRatio,
              maxValence: mg.maxValence, skippedMerge: mg.skipped,
              origQuadsTotal: origPairs ? origPairs.pairs.length : 0,
              origQuadsSurvived: origSurvived ? origSurvived.survived : 0,
              origQuadsSeeded: mg.seedStats ? mg.seedStats.seeded : 0,
              origSeedSkipped: mg.seedStats ? mg.seedStats.skipped : null,
              origPairStats: origPairs ? origPairs.stats : null,
              collapse: collapseInfo,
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
          var devMax = 0, devMaxApprox = 0, devMean = 0, devP95 = 0, devN = 0, devApprox = false;
          var warnings = [];
          results.forEach(function (r) {
            if (r.deviation) {
              devN++;
              /* Mesh đo xấp xỉ (fallbacks >5%) không được át max toàn cục
                 bằng số giả (từng báo 274 mm trên mesh 12 tris không hề
                 dời đỉnh) — max chỉ lấy từ mesh đo chắc; nếu tất cả đều
                 xấp xỉ thì mới dùng max của chúng. */
              if (r.deviation.approximate) {
                if (r.deviation.max > devMaxApprox) devMaxApprox = r.deviation.max;
              } else if (r.deviation.max > devMax) devMax = r.deviation.max;
              devMean += r.deviation.mean;
              if (r.deviation.p95 > devP95) devP95 = r.deviation.p95;
              if (r.deviation.approximate) devApprox = true;
            }
            if (r.smallMeshKept) warnings.push('Mesh "' + r.mesh + '" nhỏ (' + fmtInt(r.trisBefore) + ' tris) — giữ nguyên, không giảm (phụ kiện).');
            if (r.decimateGated) warnings.push('Mesh "' + r.mesh + '": ' + (r.decimateGateReason || 'decimate vượt cổng độ lệch') + ' — thử target cao hơn.');
            if (r.collapse && r.collapse.gated) warnings.push('Mesh "' + r.mesh + '": collapse vượt cổng độ lệch (' + (r.collapse.gateReason || '?') + ') — đã giữ ' + fmtInt(r.collapse.chunks || 0) + ' chunk an toàn (' + fmtInt(r.collapse.tris) + ' tris), bỏ chunk vượt cổng.');
          });
          if (devN && devMax === 0 && devMaxApprox > 0) devMax = devMaxApprox;
          if (devN) devMean /= devN;
          if (after.tris > targetTris * 1.10) warnings.push('Chưa đạt target ' + fmtInt(targetQuads) + ' quads (' + fmtInt(targetTris) + ' tris): còn ' + fmtInt(after.tris) + ' tris — target quá thấp cho file này, bề mặt sẽ vỡ nếu ép thêm. Thử target ' + fmtInt(Math.ceil(after.tris / 2 / 500) * 500) + ' quads trở lên.');
          var t1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
          var res = {
            ok: true, clone: clone, sourceRoot: root,
            before: before, after: after,
            targetQuads: targetQuads, targetTris: targetTris,
            surfaceType: surfaceType, protectJoints: protectJoints,
            perMesh: results,
            warnings: warnings,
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
      var seedNote = (r.origQuadsTotal > 0) ? ' · seed ' + fmtInt(r.origQuadsSeeded || 0) + '/' + fmtInt(r.origQuadsTotal) : '';
      var colNote = (r.collapse && r.collapse.collapses) ? ' · collapse ' + fmtInt(r.collapse.collapses) : '';
      var gateNote = '';
      if (r.smallMeshKept) gateNote += ' · giữ nguyên (mesh nhỏ)';
      if (r.decimateGated) gateNote += ' · cổng decimate';
      if (r.collapse && r.collapse.gated) gateNote += ' · cổng collapse';
      rows += '<tr><td>' + r.mesh + '</td><td>' + fmtInt(r.trisBefore) + '</td><td>' + fmtInt(r.trisAfter) + '</td><td>' + fmtInt(r.quads) + ' (' + pct(r.quadRatio) + ')' + seedNote + colNote + gateNote + '</td><td>' + uv + '</td><td>' + skin + '</td><td>' + dev + '</td></tr>';
    });
    var warn = '';
    if (a.quadRatio < 0.5) warn += '<p style="color:#f0a35e">⚠ Tỉ lệ quad dưới 50% — mesh này nhiều chỗ cong/giao nhau nên quad gộp được ít; thử tăng số quad mục tiêu hoặc chấp nhận tris ở chỗ cong (Tripo cũng để ~10% tris).</p>';
    if (res.deviation && res.deviation.max > 10) warn += '<p style="color:#f0a35e">⚠ Độ lệch bề mặt max ' + fmtMm(res.deviation.max) + ' (&gt;10 mm) — chi tiết mỏng có thể đã mất; thử tăng số quad mục tiêu.</p>';
    if (a.morphMeshes) warn += '<p style="color:#f0a35e">⚠ Có ' + a.morphMeshes + ' mesh morph-target — đã BỎ QUA (không decimate để tránh hỏng morph).</p>';
    if (res.warnings && res.warnings.length) {
      res.warnings.forEach(function (w) { warn += '<p style="color:#f0a35e">⚠ ' + w + '</p>'; });
    }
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
      protectJoints: opts.protectJoints,
      seedMaxAngleDeg: opts.seedMaxAngleDeg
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

  /* VÒNG 2 (đường 1): public — điểm import FBX (fbx-import.js,
     model-manager.js) gọi R.attachFBXPolygons; _test chỉ dùng cho kiểm
     thử, hook trình duyệt KHÔNG được đọc _test. */
  Retopology.attachFBXPolygons = attachFBXPolygons;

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
    parseFBXPolygons: parseFBXPolygons,
    attachFBXPolygons: attachFBXPolygons,
    buildTriPoly: buildTriPoly,
    originalQuadPairs: originalQuadPairs,
    tagPidGeometry: tagPidGeometry,
    untagPidGeometry: untagPidGeometry,
    mapSurvivingQuads: mapSurvivingQuads,
    collapseTrisOnly: collapseTrisOnly,
    medianEdge: medianEdge,
    jointMasks: jointMasks,
    deviationGate: deviationGate,
    decimateGated: decimateGated,
    MIN_MESH_TRIS: MIN_MESH_TRIS,
    DEV_GATE_MAX_MM: DEV_GATE_MAX_MM,
    DEV_GATE_P95_MM: DEV_GATE_P95_MM,
    COLLAPSE_CAP_MULT: COLLAPSE_CAP_MULT,
    MIN_COMPONENT_TRIS: MIN_COMPONENT_TRIS,
    DECIMATE_BISECT_ROUNDS: DECIMATE_BISECT_ROUNDS,
    RETOPO_PID_ATTR: RETOPO_PID_ATTR,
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
