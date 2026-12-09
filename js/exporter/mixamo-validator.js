/* ============================================================
 * exporter/mixamo-validator.js — Mixamo Pre-flight (v20.0)
 *
 * Kiểm tra model TRƯỚC khi xuất FBX cho Mixamo, dựa trên các lỗi
 * thực tế đã gặp với X Bot.fbx và FBX exporter (xem
 * docs/V20_UPGRADE_REPORT.md):
 *   - Mixamo chỉ nhận FBX 2013 trở xuống (exporter đã ghi 7300)
 *   - Auto-rig Mixamo giới hạn ~50.000 tam giác — ĐÚNG 50.000 cũng
 *     bị từ chối (file Thiếu Lâm 11-2026: đúng 50.000 tris lọt qua
 *     vì check cũ dùng `>`). Ngưỡng ở đây là `>=` cho đúng giới hạn.
 *     Nút export giờ TỰ decimate trước khi gọi validator, nên
 *     validator vẫn báo lỗi ở >= 50k (model "như hiện tại" chưa an
 *     toàn) — export chỉ chặn khi decimate xong vẫn không đạt.
 *   - Nhân vật phải đứng thẳng theo +Y, cao ~1.8 (exporter tự
 *     xoay trục dài nhất lên Y và auto-scale, nhưng vẫn báo để
 *     người dùng biết model sẽ bị biến đổi)
 *   - Rig phải tên mixamorig:* thì Mixamo mới map xương chuẩn
 *   - 1 Skin chung cho nhiều mesh skin là giới hạn của exporter
 * [2026-12-09, vòng Meshy→Mixamo FBX] Thêm check khi opts.meshy:
 *   1 root duy nhất, trùng tên xương, xương non-leaf dài 0, bind pose
 *   (matrixWorld NaN), xương Meshy Bone_00x chưa map, khớp bắt buộc
 *   theo bảng MeshyBoneMap (Neck thiếu nhưng tổng hợp được → cảnh báo),
 *   wrapper SmartRigArmature. Signature trả về giữ nguyên
 *   { ok, errors, warnings, stats } (stats thêm các trường mới).
 *
 * Pure function trên THREE scene — không chạm DOM, không block
 * export: trả về { ok, errors, warnings, stats }, SaveManager chỉ
 * việc gộp warnings vào thông báo. Chạy được cả trong Node
 * (test với three r128) nếu window/THREE đã sẵn sàng.
 * ============================================================ */
(function () {
  'use strict';

  var MAX_TRIS = 50000;        /* giới hạn auto-rig Mixamo */
  var MIXAMO_BONES = 65;       /* khung xương chuẩn mixamorig:* */
  var MIN_HEIGHT = 1.2, MAX_HEIGHT = 3.5;  /* ngoài khoảng này exporter auto-scale */

  function collect(root) {
    var meshes = [], skinned = [], bones = [], boneVisualSkipped = 0;
    var tris = 0;
    root.updateMatrixWorld(true);
    root.traverse(function (o) {
      if (o.isBone) { bones.push(o); return; }
      /* Chỉ bỏ visual xương (joint sphere / octahedron). Mesh đã skin
         (skipSkin) VẪN là mesh thật phải đếm — trước đây bị bỏ qua nên
         validator báo "Không có mesh nào" trên model vừa rig xong. */
      if (o.userData && o.userData.isBoneVisual) {
        if (o.isMesh) boneVisualSkipped++;
        return;
      }
      if (o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position) {
        meshes.push(o);
        var pos = o.geometry.attributes.position;
        tris += Math.round((o.geometry.index ? o.geometry.index.count : pos.count) / 3);
        if (o.isSkinnedMesh) skinned.push(o);
      }
    });
    return { meshes: meshes, skinned: skinned, bones: bones, tris: tris, boneVisualSkipped: boneVisualSkipped };
  }

  function hasTexture(root) {
    var found = false;
    var SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'];
    root.traverse(function (o) {
      if (!o.isMesh || !o.material || found) return;
      var mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach(function (m) {
        if (!m) return;
        SLOTS.forEach(function (s) {
          var t = m[s];
          if (t && t.image) found = true;
        });
      });
    });
    return found;
  }

  var MixamoValidator = {};

  /* mode: 'rig' (Save Mixamo Rig — có xương) | 'mesh-only' (Save Mixamo) */
  MixamoValidator.check = function (root, opts) {
    opts = opts || {};
    var mode = opts.mode || 'rig';
    var errors = [], warnings = [];
    var stats = { meshes: 0, tris: 0, bones: 0, mixamoBones: 0, skinnedMeshes: 0, height: 0, heightAxis: 'Y', hasTexture: false,
      roots: 0, leafBones: 0, duplicateNames: 0, zeroLengthBones: 0, unmappedMeshy: 0, armatureWrappers: 0, meshyRequiredOk: false };

    if (!root || !root.traverse) {
      return { ok: false, errors: ['Không có model để kiểm tra'], warnings: warnings, stats: stats };
    }

    var c = collect(root);
    stats.meshes = c.meshes.length;
    stats.tris = c.tris;
    stats.bones = c.bones.length;
    stats.skinnedMeshes = c.skinned.length;
    stats.hasTexture = hasTexture(root);
    c.bones.forEach(function (b) { if (/^mixamorig:?/.test(b.name || '')) stats.mixamoBones++; });

    /* --- kích thước / trục dọc (khớp logic auto-detect của fbx-binary.js) --- */
    if (window.THREE && c.meshes.length) {
      var bb = new THREE.Box3();
      c.meshes.forEach(function (m) { bb.expandByObject(m); });
      if (!bb.isEmpty()) {
        var size = bb.getSize(new THREE.Vector3());
        var dims = [size.x, size.y, size.z];
        var axis = dims.indexOf(Math.max.apply(null, dims));
        stats.heightAxis = 'XYZ'[axis];
        stats.height = dims[axis];
      }
    }

    /* --- lỗi chặn (Mixamo sẽ từ chối) --- */
    if (!c.meshes.length) errors.push('Không có mesh nào để xuất FBX');
    if (c.tris >= MAX_TRIS) errors.push(c.tris + ' tam giác ≥ giới hạn 50.000 của Mixamo — hãy giảm chi tiết (Decimate) trước khi upload');
    if (mode === 'rig' && c.bones.length === 0 && c.skinned.length === 0)
      warnings.push('Không có xương/skin — file sẽ là mesh-only, Mixamo tự auto-rig');

    /* --- cảnh báo (xuất được nhưng có thể lỗi / mất màu / sai dáng) --- */
    if (mode === 'rig' && c.bones.length > 0 && stats.mixamoBones === 0)
      warnings.push('Xương không tên mixamorig:* — Mixamo có thể không map được, nên dùng Save Mixamo Rig để dựng khung chuẩn 65 xương');
    if (c.bones.length > MIXAMO_BONES)
      warnings.push(c.bones.length + ' xương > khung chuẩn Mixamo (' + MIXAMO_BONES + ') — xương thừa có thể bị Mixamo bỏ qua');
    if (c.skinned.length > 1)
      warnings.push(c.skinned.length + ' mesh cùng skin 1 skeleton — exporter ghi chung 1 Skin, nên gộp mesh trước khi xuất nếu được');
    if (stats.height > 0 && (stats.height < MIN_HEIGHT || stats.height > MAX_HEIGHT))
      warnings.push('Chiều cao ' + stats.height.toFixed(2) + ' (trục ' + stats.heightAxis + ') ngoài khoảng ' + MIN_HEIGHT + '–' + MAX_HEIGHT + ' — exporter sẽ auto-scale về ~1.8');
    if (stats.heightAxis !== 'Y')
      warnings.push('Model cao theo trục ' + stats.heightAxis + ' — exporter sẽ xoay lên +Y khi xuất');
    if (!stats.hasTexture)
      warnings.push('Không có texture — model sẽ không có màu trên Mixamo (X Bot.fbx gốc cũng không có texture)');
    if (c.boneVisualSkipped > 0)
      warnings.push('Đã bỏ ' + c.boneVisualSkipped + ' mesh trang trí của xương (joint sphere) — không xuất ra FBX');

    /* --- vòng Meshy→Mixamo FBX (2026-12-09): 1 root, trùng tên, xương
       dài 0, bind pose, xương Meshy chưa map, wrapper SmartRigArmature.
       Chạy trên model GỐC (trước khi bỏ skeleton / đổi tên) khi
       opts.meshy === true; ở đường mesh-only cũ (không còn xương)
       các check này tự qua vì c.bones rỗng. --- */
    var roots = [], nameCount = {}, dupNames = [], zeroLen = [], leafBones = 0;
    var unmappedMeshy = [], badBind = [];
    var tmpV = (window.THREE) ? new THREE.Vector3() : null;
    c.bones.forEach(function (b) {
      var nm = b.name || '';
      nameCount[nm] = (nameCount[nm] || 0) + 1;
      if (/^Bone_\d+$/.test(nm)) unmappedMeshy.push(nm);
      /* root = xương không có xương tổ tiên nào. */
      var hasBoneAncestor = false, w = b.parent;
      while (w) { if (w.isBone) { hasBoneAncestor = true; break; } w = w.parent; }
      if (!hasBoneAncestor) roots.push(b);
      /* leaf = không có con là xương. */
      var boneKids = (b.children || []).filter(function (k) { return k.isBone; });
      if (!boneKids.length) { leafBones++; return; }
      /* non-leaf dài 0 = mọi con xương đều trùng vị trí (dưới 1µm). */
      if (tmpV) {
        var bp = new THREE.Vector3(); b.getWorldPosition(bp);
        var maxD = 0;
        boneKids.forEach(function (k) {
          var kp = new THREE.Vector3(); k.getWorldPosition(kp);
          var d = bp.distanceTo(kp);
          if (d > maxD) maxD = d;
        });
        if (maxD < 0.000001) zeroLen.push(nm + ' (con gần nhất ' + (maxD * 1000).toFixed(3) + ' mm)');
      }
      /* bind pose hợp lệ: matrixWorld + local transform hữu hạn. */
      var els = b.matrixWorld ? b.matrixWorld.elements : [];
      for (var ei = 0; ei < els.length; ei++) {
        if (!isFinite(els[ei])) { badBind.push(nm + ' (matrixWorld NaN/Infinity)'); break; }
      }
    });
    Object.keys(nameCount).forEach(function (n) { if (nameCount[n] > 1) dupNames.push(n + ' ×' + nameCount[n]); });
    stats.roots = roots.length;
    stats.leafBones = leafBones;
    stats.duplicateNames = dupNames.length;
    stats.zeroLengthBones = zeroLen.length;
    stats.unmappedMeshy = unmappedMeshy.length;
    /* Wrapper kiểu SmartRigArmature: node Object3D (không phải xương)
       chứa toàn bộ xương — writer bỏ nó khi xuất (chỉ giữ 1 Armature
       Null riêng), nhưng >1 wrapper chứa xương thì gốc mơ hồ. */
    var wrappers = 0;
    root.traverse(function (o) {
      if (o.isBone || o.isMesh) return;
      var hasBoneBelow = false;
      o.traverse(function (d) { if (d.isBone) hasBoneBelow = true; });
      if (hasBoneBelow && o !== root) wrappers++;
    });
    stats.armatureWrappers = wrappers;
    if (c.bones.length) {
      if (roots.length > 1)
        errors.push(roots.length + ' xương gốc (' + roots.map(function (r) { return r.name; }).join(', ') + ') — Mixamo cần 1 skeleton root duy nhất (Hips)');
      if (dupNames.length)
        errors.push('Trùng tên xương: ' + dupNames.slice(0, 5).join(', ') + (dupNames.length > 5 ? ' (+' + (dupNames.length - 5) + ')' : ''));
      if (zeroLen.length)
        errors.push('Xương dài 0 (non-leaf, con trùng vị trí): ' + zeroLen.slice(0, 5).join('; '));
      if (badBind.length)
        errors.push('Bind pose không hợp lệ: ' + badBind.slice(0, 5).join('; '));
      if (wrappers > 1)
        warnings.push(wrappers + ' wrapper chứa xương (kiểu SmartRigArmature) — chỉ 1 wrapper được giữ làm gốc, kiểm tra lại cây xương');
      /* Xương Meshy chưa map: ở đường Meshy (opts.meshy) là lỗi chặn;
         ở đường rig thường chỉ cảnh báo (model khác vẫn xuất được). */
      if (unmappedMeshy.length) {
        var unmappedMsg = unmappedMeshy.length + ' xương Meshy chưa map (' + unmappedMeshy.slice(0, 5).join(', ') + (unmappedMeshy.length > 5 ? '…' : '') + ') — dùng nút Meshy→Mixamo FBX để đổi tên';
        if (opts.meshy) errors.push(unmappedMsg);
        else warnings.push(unmappedMsg);
      }
      /* Khớp bắt buộc theo bảng Meshy (chỉ khi opts.meshy + có module map). */
      var MBM = (typeof window !== 'undefined' && window.PixiStudio) ? window.PixiStudio.MeshyBoneMap : null;
      if (opts.meshy && MBM) {
        var det = MBM.detectModel(c.bones.map(function (b) { return b.name; }));
        if (det.modelId === 'boss1' || det.modelId === 'naraka_girl') {
          var req = MBM.checkRequired(c.bones.map(function (b) { return b.name; }), det.modelId);
          var missingHard = req.core17.missing.filter(function (m) { return req.synthesizable.indexOf(m) < 0; });
          if (missingHard.length)
            errors.push('Thiếu khớp bắt buộc Mixamo (' + det.modelId + '): ' + missingHard.join(', '));
          if (req.synthesizable.length)
            warnings.push('Thiếu Neck (' + det.modelId + ') — sẽ tổng hợp 1 xương Neck tại điểm giữa Chest→Head khi xuất (không phá skin)');
          if (req.meshy19.missing.length === 0 && req.core17.missing.length === 0)
            stats.meshyRequiredOk = true;
        }
      }
    }

    return { ok: errors.length === 0, errors: errors, warnings: warnings, stats: stats };
  };

  /* Một dòng tóm tắt để gắn vào notification của SaveManager. */
  MixamoValidator.summary = function (result) {
    var s = result.stats;
    return s.meshes + ' mesh · ' + s.tris + ' tam giác · ' + s.bones + ' xương (' + s.mixamoBones + ' mixamorig) · ' +
      s.skinnedMeshes + ' skinned mesh · cao ' + (s.height ? s.height.toFixed(2) + ' (' + s.heightAxis + ')' : '?') +
      (s.hasTexture ? ' · có texture' : ' · không texture');
  };

  window.PixiStudio = window.PixiStudio || {};
  window.PixiStudio.MixamoValidator = MixamoValidator;
})();
