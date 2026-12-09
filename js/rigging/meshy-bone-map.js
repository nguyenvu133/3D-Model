/* ============================================================
 * rigging/meshy-bone-map.js — BẢNG MAP Meshy (Bone_00x) → Mixamo
 * (vòng "Meshy → Mixamo FBX export", 2026-12-09)
 *
 * NGUỒN BẢNG MAP (không bịa — đối chiếu 3 nguồn, khớp nhau 100%
 * ở 20 khớp chính của Boss1):
 *  1. Trang Smart Rig Beta BVH (artifact `smart-rig-beta-bvh-animation`,
 *     `~/workspace/ts-spaces/smart-rig-beta-bvh-animation/index.html`,
 *     hàm `boss1KnownMap`): map 20/21 khớp chuẩn CANON cho Boss1, đã
 *     kiểm chứng theo vị trí thật (kids của Bone_001/Bone_003).
 *  2. Đội Phân tích vòng này (`analysis/analysis-boss1.json`,
 *     `analysis-naraka-girl.json`): map cấu trúc Boss1 + map đã kiểm
 *     chứng 1:1 với `naraka_girl_meshy_std.glb` cho naraka_girl.
 *  3. `js/rigging/mixamo-skeleton.json` (X Bot.fbx, 65 xương): tên
 *     Mixamo chuẩn để đối chiếu (Spine/Spine1/Spine2, LeftToeBase…).
 *
 * HÒA HỢP 3 CÁCH ĐẾM (cùng 1 khớp thiếu — Neck của Boss1):
 *  - Mixamo CORE 17 (không vai): Hips Spine Chest Neck Head +
 *    Arm/ForeArm/Hand ×2 + UpLeg/Leg/Foot ×2.
 *  - Meshy 19 = CORE 17 + LeftShoulder + RightShoulder.
 *  - CANON 21 (trang BVH) = Meshy 19 + LeftToe + RightToe.
 *  Boss1: 16/17 CORE, 18/19 Meshy, 20/21 CANON — đều thiếu Neck.
 *  naraka_girl: 17/17, 19/19, 21/21 — đủ.
 *  Sau khi tổng hợp Neck (mục 3 dưới): Boss1 đủ 17/17, 19/19, 21/21.
 *
 * CHUẨN TÊN XUẤT ĐÃ CHỌN: tên trần kiểu X Bot + tiền tố `mixamorig:`
 * khi ghi (vd `mixamorig:Hips`). Lý do (có bằng chứng trong code):
 *  - `js/rigging/mixamo-skeleton.js:204` (`MixamoSkeleton.build`) thêm
 *    `mixamorig:` cho mọi xương khi dựng khung chuẩn 65 xương.
 *  - `js/exporter/mixamo-validator.js:91` đếm xương Mixamo bằng
 *    `/^mixamorig:?/`.
 *  - `js/rig/arp-remap.js:92-93` parse track animation dạng
 *    `mixamorig:Hips.position`.
 *  - `js/exporter/fbx-binary.js:367-372` (`mixamoNames:true`): ghi tên
 *    dạng `Class::Name` ngay cả trong binary — công thức của 2 file
 *    mẫu Thiếu Lâm/Thần Điêu đã auto-rig thành công trên Mixamo.
 *  Xương ngoài chuẩn GIỮ tên mô tả (không xóa xương, không rig lại);
 *  xương nào map không chắc (ngón tay Boss1, ngón mitten của girl)
 *  được ghi rõ `inferred` trong bảng.
 *
 * 3 SỬA Ở TẦNG EXPORT/MAPPING (không đụng file gốc):
 *  (1) Đổi tên xương theo bảng (trên CLONE, xem `applyToClone`).
 *  (2) Boss1 thiếu Neck → TỔNG HỢP 1 xương Neck tại điểm giữa
 *      Chest→Head (phương án (b) trong brief — CHỌN phương án này,
 *      xem `insertSyntheticNeck`): Neck có độ dài thật (>0), Head giữ
 *      nguyên vị trí world + skin weights (Neck không weight nào —
 *      Mixamo chỉ cần Neck để map cấu trúc, không cần weight).
 *      Phương án (a) gộp góc cổ vào Head (trang BVH đã dùng cho
 *      retarget) KHÔNG chọn cho FBX upload vì Mixamo cần 1 bone
 *      tên Neck để map đủ khớp bắt buộc.
 *  (3) Hips lật (naraka_girl 178,29°) → `normalizeHipsUpright`:
 *      xoay lại frame cục bộ của Hips sao cho +Y trỏ lên cột sống
 *      (+Z trỏ ra trước), con trực tiếp của Hips bù lại để MỌI
 *      world transform + skin weights giữ nguyên tuyệt đối (chỉ đổi
 *      phép phân rã local). Chỉ chạy khi góc lệch >90° (girl: có;
 *      Boss1: Hips chỉ lệch 9,46° → bỏ qua).
 *
 * Chạy được cả trong trình duyệt (window.PixiStudio) lẫn Node
 * (module.exports) để script xuất mẫu dùng chung 1 code.
 * ============================================================ */
(function () {
  'use strict';

  var _global = (typeof window !== 'undefined') ? window
    : (typeof globalThis !== 'undefined' ? globalThis : this);
  function getTHREE() {
    if (typeof THREE !== 'undefined') return THREE;
    if (_global && _global.THREE) return _global.THREE;
    return null;
  }

  var PREFIX = 'mixamorig:';

  /* Khớp bắt buộc Mixamo (CORE 17 — không tính vai) + vai + ngón chân. */
  var CORE_17 = ['Hips', 'Spine', 'Chest', 'Neck', 'Head',
    'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'LeftHand', 'RightHand',
    'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot'];
  var SHOULDERS = ['LeftShoulder', 'RightShoulder'];
  var TOES = ['LeftToeBase', 'RightToeBase'];
  var MESHY_19 = CORE_17.concat(SHOULDERS);
  var CANON_21 = MESHY_19.concat(TOES);

  /* ============ BẢNG MAP (Bone_00x → tên trần Mixamo/mô tả) ============ */
  /* Boss1 — 57 khớp. Nguồn: boss1KnownMap (trang BVH) + phân tích cấu
     trúc (analysis-boss1.json), khớp nhau 20/20 khớp chính. Ngón tay:
     5 chuỗi × 3 — chuỗi trong cùng hướng +Z là ngón cái (suy theo vị
     trí, CHƯA kiểm chứng tuyệt đối); Finger1..4 gán Index/Middle/
     Ring/Pinky theo thứ tự chuỗi — ghi rõ inferred. */
  var BOSS1_MAP = {
    'Bone_000': 'Hips',
    'Bone_002': 'Spine',
    'Bone_001': 'Chest',
    'Bone_012': 'Head',
    'Bone_007': 'LeftShoulder', 'Bone_006': 'LeftArm', 'Bone_005': 'LeftForeArm', 'Bone_004': 'LeftHand',
    'Bone_011': 'RightShoulder', 'Bone_010': 'RightArm', 'Bone_009': 'RightForeArm', 'Bone_008': 'RightHand',
    'Bone_003': 'Pelvis',
    'Bone_020': 'LeftUpLeg', 'Bone_019': 'LeftLeg', 'Bone_018': 'LeftFoot', 'Bone_017': 'LeftToeBase',
    'Bone_016': 'RightUpLeg', 'Bone_015': 'RightLeg', 'Bone_014': 'RightFoot', 'Bone_013': 'RightToeBase',
    'Bone_023': 'BackCloth', 'Bone_022': 'BackCloth2', 'Bone_021': 'BackCloth_End',
    'Bone_026': 'FrontCloth', 'Bone_025': 'FrontCloth2', 'Bone_024': 'FrontCloth_End',
    /* Ngón tay trái — inferred theo thứ tự chuỗi (xem ghi chú trên). */
    'Bone_029': 'LeftHandIndex1', 'Bone_028': 'LeftHandIndex2', 'Bone_027': 'LeftHandIndex3',
    'Bone_032': 'LeftHandMiddle1', 'Bone_031': 'LeftHandMiddle2', 'Bone_030': 'LeftHandMiddle3',
    'Bone_035': 'LeftHandRing1', 'Bone_034': 'LeftHandRing2', 'Bone_033': 'LeftHandRing3',
    'Bone_038': 'LeftHandPinky1', 'Bone_037': 'LeftHandPinky2', 'Bone_036': 'LeftHandPinky3',
    'Bone_041': 'LeftHandThumb1', 'Bone_040': 'LeftHandThumb2', 'Bone_039': 'LeftHandThumb3',
    /* Ngón tay phải — inferred như trên. */
    'Bone_044': 'RightHandIndex1', 'Bone_043': 'RightHandIndex2', 'Bone_042': 'RightHandIndex3',
    'Bone_047': 'RightHandMiddle1', 'Bone_046': 'RightHandMiddle2', 'Bone_045': 'RightHandMiddle3',
    'Bone_050': 'RightHandRing1', 'Bone_049': 'RightHandRing2', 'Bone_048': 'RightHandRing3',
    'Bone_053': 'RightHandPinky1', 'Bone_052': 'RightHandPinky2', 'Bone_051': 'RightHandPinky3',
    'Bone_056': 'RightHandThumb1', 'Bone_055': 'RightHandThumb2', 'Bone_054': 'RightHandThumb3'
  };
  /* Xương Boss1 map theo suy luận vị trí (không có nguồn tên gốc). */
  var BOSS1_INFERRED = ['Bone_029', 'Bone_028', 'Bone_027', 'Bone_032', 'Bone_031', 'Bone_030',
    'Bone_035', 'Bone_034', 'Bone_033', 'Bone_038', 'Bone_037', 'Bone_036',
    'Bone_041', 'Bone_040', 'Bone_039', 'Bone_044', 'Bone_043', 'Bone_042',
    'Bone_047', 'Bone_046', 'Bone_045', 'Bone_050', 'Bone_049', 'Bone_048',
    'Bone_053', 'Bone_052', 'Bone_051', 'Bone_056', 'Bone_055', 'Bone_054'];

  /* naraka_girl — 60 khớp. Nguồn: map đã KIỂM CHỨNG 1:1 theo node-index
     với naraka_girl_meshy_std.glb (analysis-naraka-girl.json).
     Tay mitten: Thumb 3 đốt + Fingers 3 đốt (1 khối) — Fingers gán
     vào chuỗi Middle của X Bot (gần đúng, ghi rõ approximate). */
  var GIRL_MAP = {
    'Bone_000': 'Hips',
    'Bone_001': 'Pelvis',
    'Bone_007': 'Spine', 'Bone_006': 'Spine1', 'Bone_019': 'Spine2', 'Bone_018': 'Spine3', 'Bone_017': 'Chest',
    'Bone_031': 'Neck', 'Bone_030': 'Head',
    'Bone_036': 'RightShoulder', 'Bone_035': 'RightArm', 'Bone_034': 'RightForeArm', 'Bone_033': 'RightHand',
    'Bone_032': 'RightFingerBase',
    'Bone_050': 'RightHandThumb1', 'Bone_049': 'RightHandThumb2', 'Bone_048': 'RightHandThumb3',
    'Bone_053': 'RightHandMiddle1', 'Bone_052': 'RightHandMiddle2', 'Bone_051': 'RightHandMiddle3',
    'Bone_041': 'LeftShoulder', 'Bone_040': 'LeftArm', 'Bone_039': 'LeftForeArm', 'Bone_038': 'LeftHand',
    'Bone_037': 'LeftFingerBase',
    'Bone_056': 'LeftHandThumb1', 'Bone_055': 'LeftHandThumb2', 'Bone_054': 'LeftHandThumb3',
    'Bone_059': 'LeftHandMiddle1', 'Bone_058': 'LeftHandMiddle2', 'Bone_057': 'LeftHandMiddle3',
    'Bone_024': 'RightUpLeg', 'Bone_023': 'RightLeg', 'Bone_022': 'RightFoot',
    'Bone_021': 'RightToeBase', 'Bone_020': 'RightToe_End',
    'Bone_029': 'LeftUpLeg', 'Bone_028': 'LeftLeg', 'Bone_027': 'LeftFoot',
    'Bone_026': 'LeftToeBase', 'Bone_025': 'LeftToe_End',
    'Bone_010': 'Tail1', 'Bone_009': 'Tail2', 'Bone_008': 'Tail3',
    'Bone_003': 'SkirtBack', 'Bone_002': 'SkirtBack_End',
    'Bone_005': 'SkirtFront', 'Bone_004': 'SkirtFront_End',
    'Bone_013': 'SkirtSide_R', 'Bone_012': 'SkirtSide_R2', 'Bone_011': 'SkirtSide_R_End',
    'Bone_016': 'SkirtSide_L', 'Bone_015': 'SkirtSide_L2', 'Bone_014': 'SkirtSide_L_End',
    'Bone_043': 'Hair_R', 'Bone_042': 'Hair_R_End',
    'Bone_045': 'Hair_L', 'Bone_044': 'Hair_L_End',
    'Bone_047': 'HairBack', 'Bone_046': 'HairBack_End'
  };
  /* Xương girl map gần đúng (mitten → chuỗi Middle của X Bot). */
  var GIRL_APPROXIMATE = ['Bone_053', 'Bone_052', 'Bone_051', 'Bone_059', 'Bone_058', 'Bone_057'];

  var MAPS = { boss1: BOSS1_MAP, naraka_girl: GIRL_MAP };
  var INFERRED = { boss1: BOSS1_INFERRED, naraka_girl: GIRL_APPROXIMATE };

  /* ============ NHẬN DIỆN MODEL ============ */
  function detectModel(boneNames) {
    var names = {};
    (boneNames || []).forEach(function (n) { names[n] = true; });
    var count = (boneNames || []).length;
    /* Chữ ký girl: có Bone_057–059 (ngón tay trái) + Bone_031 (Neck). */
    if (names['Bone_059'] && names['Bone_031'] && count >= 59) {
      return { modelId: 'naraka_girl', confidence: 'high', reason: 'có Bone_057–059 + Bone_031 (Neck), ' + count + ' xương' };
    }
    /* Chữ ký Boss1: 57 xương, có Bone_056, KHÔNG có Bone_057+, kids
       của Bone_001/Bone_003 khớp boss1KnownMap (kiểm ở tầng gọi nếu có cây). */
    if (names['Bone_056'] && !names['Bone_057'] && count >= 55 && count <= 58) {
      return { modelId: 'boss1', confidence: 'high', reason: '57 xương Bone_000–056, không có Bone_057+, có Bone_056' };
    }
    var meshy = (boneNames || []).filter(function (n) { return /^Bone_\d+$/.test(n); }).length;
    if (meshy > 0) {
      return { modelId: 'unknown-meshy', confidence: 'low', reason: count + ' xương, trong đó ' + meshy + ' tên Bone_00x nhưng không khớp chữ ký Boss1/girl' };
    }
    return { modelId: 'unknown', confidence: 'none', reason: 'không có xương tên Bone_00x (' + count + ' xương)' };
  }

  /* Kiểm tra khớp bắt buộc theo bảng map (chưa tổng hợp Neck). */
  function checkRequired(boneNames, modelId) {
    var map = MAPS[modelId];
    var out = { modelId: modelId, core17: { mapped: 0, missing: [] }, meshy19: { mapped: 0, missing: [] }, canon21: { mapped: 0, missing: [] } };
    if (!map) {
      out.error = 'Không có bảng map cho model ' + modelId;
      return out;
    }
    var have = {};
    Object.keys(map).forEach(function (oldName) { have[map[oldName]] = true; });
    function score(list, slot) {
      list.forEach(function (j) {
        if (have[j]) slot.mapped++;
        else slot.missing.push(j);
      });
    }
    score(CORE_17, out.core17);
    score(MESHY_19, out.meshy19);
    score(CANON_21, out.canon21);
    /* Neck thiếu mà có Chest + Head thì tổng hợp được ở tầng export. */
    out.synthesizable = (out.core17.missing.length === 1 && out.core17.missing[0] === 'Neck' && have['Chest'] && have['Head']) ? ['Neck'] : [];
    return out;
  }

  /* ============ ĐỔI TÊN TRACK CLIP ============ */
  function renameClipTracks(clip, renameMap) {
    var THREE = getTHREE();
    if (!clip || !clip.tracks || !renameMap) return clip;
    var tracks = clip.tracks.map(function (t) {
      var dot = t.name.lastIndexOf('.');
      if (dot <= 0) return t;
      var dest = renameMap[t.name.slice(0, dot)];
      if (!dest) return t;
      var nt = t.clone();
      nt.name = dest + t.name.slice(dot);
      return nt;
    });
    if (THREE && THREE.AnimationClip) return new THREE.AnimationClip(clip.name, clip.duration, tracks);
    return { name: clip.name, duration: clip.duration, tracks: tracks };
  }

  /* ============ TỔNG HỢP NECK (Boss1) ============ */
  function insertSyntheticNeck(clone, chestBone, headBone, neckName) {
    var THREE = getTHREE();
    if (!THREE || !chestBone || !headBone) return { ok: false, error: 'Thiếu THREE/Chest/Head.' };
    clone.updateMatrixWorld(true);
    var chestPos = new THREE.Vector3(); chestBone.getWorldPosition(chestPos);
    var headPos = new THREE.Vector3(); headBone.getWorldPosition(headPos);
    var headQuat = new THREE.Quaternion(); headBone.getWorldQuaternion(headQuat);
    var neckPos = chestPos.clone().lerp(headPos, 0.5);
    var neckLen = headPos.clone().sub(chestPos).length();
    var neckLenHead = headPos.clone().sub(neckPos).length();
    if (!(neckLen > 1e-6)) return { ok: false, error: 'Chest và Head trùng vị trí — không tổng hợp được Neck.' };
    /* Neck mang world orientation của Head để Head local ≈ identity. */
    var neckWorld = new THREE.Matrix4().compose(neckPos, headQuat, new THREE.Vector3(1, 1, 1));
    var chestWorld = chestBone.matrixWorld;
    var neckLocal = new THREE.Matrix4().copy(chestWorld).invert().multiply(neckWorld);
    var neck = new THREE.Bone();
    neck.name = neckName;
    var p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    neckLocal.decompose(p, q, s);
    neck.position.copy(p); neck.quaternion.copy(q); neck.scale.copy(s);
    /* Head rời Chest → về dưới Neck, giữ nguyên world transform. */
    var headWorld = headBone.matrixWorld.clone();
    var headLocal = new THREE.Matrix4().copy(neckWorld).invert().multiply(headWorld);
    var hp = new THREE.Vector3(), hq = new THREE.Quaternion(), hs = new THREE.Vector3();
    headLocal.decompose(hp, hq, hs);
    chestBone.add(neck);
    neck.add(headBone);
    headBone.position.copy(hp); headBone.quaternion.copy(hq); headBone.scale.copy(hs);
    clone.updateMatrixWorld(true);
    /* Gắn Neck vào skeleton của mọi SkinnedMesh đang dùng Head (để
       writer + FBXLoader thấy Neck trong skeleton; Neck không weight
       nào nên skin/cluster không đổi). Thêm CUỐI mảng bones để
       skinIndex cũ vẫn đúng. */
    var meshesTouched = 0;
    clone.traverse(function (o) {
      if (!o.isSkinnedMesh || !o.skeleton || !o.skeleton.bones) return;
      if (o.skeleton.bones.indexOf(headBone) < 0) return;
      if (o.skeleton.bones.indexOf(neck) >= 0) return;
      var bones = o.skeleton.bones.concat([neck]);
      var skel = new THREE.Skeleton(bones);
      try { o.bind(skel, o.bindMatrix ? o.bindMatrix.clone() : o.matrixWorld.clone()); } catch (e) {}
      meshesTouched++;
    });
    clone.updateMatrixWorld(true);
    return {
      ok: true, neckName: neckName, neckLengthChestToHead: neckLen, neckToHeadLength: neckLenHead,
      fraction: 0.5, meshesTouched: meshesTouched,
      note: 'Neck tổng hợp tại điểm giữa Chest→Head; Head giữ nguyên vị trí world; Neck không có skin weight.'
    };
  }

  /* ============ HIỆU CHỈNH HIPS LẬT ============ */
  function normalizeHipsUpright(clone, hipsBone, opts) {
    var THREE = getTHREE();
    opts = opts || {};
    if (!THREE || !hipsBone) return { applied: false, reason: 'Thiếu THREE/Hips.' };
    clone.updateMatrixWorld(true);
    /* Hướng cột sống: Hips → Spine (xương con dẫn lên đầu, không phải
       nub Pelvis phía dưới). Tìm bằng tên mới (mixamorig:Spine) hoặc
       tên gốc (Bone_002/Bone_007) tùy tầng gọi truyền vào. */
    var spineBone = opts.spineBone || null;
    if (!spineBone) {
      var want = opts.spineName || null;
      clone.traverse(function (o) { if (o.isBone && want && o.name === want) spineBone = o; });
    }
    if (!spineBone) return { applied: false, reason: 'Không tìm thấy xương Spine để đo hướng cột sống.' };
    var hipsPos = new THREE.Vector3(); hipsBone.getWorldPosition(hipsPos);
    var spinePos = new THREE.Vector3(); spineBone.getWorldPosition(spinePos);
    var spineDir = spinePos.clone().sub(hipsPos);
    if (spineDir.length() < 1e-6) return { applied: false, reason: 'Spine trùng vị trí Hips.' };
    spineDir.normalize();
    var hipsQuat = new THREE.Quaternion(); hipsBone.getWorldQuaternion(hipsQuat);
    var yW = new THREE.Vector3(0, 1, 0).applyQuaternion(hipsQuat);
    var angleDeg = Math.acos(Math.min(1, Math.max(-1, yW.dot(spineDir)))) * 180 / Math.PI;
    if (angleDeg <= 90) {
      return { applied: false, reason: 'Hips đã đúng hướng (góc +Y→cột sống ' + angleDeg.toFixed(1) + '° ≤ 90°).', beforeDeg: angleDeg, afterDeg: angleDeg };
    }
    /* Hướng mặt: trung điểm 2 bàn chân/ngón chân so với Hips, bỏ
       thành phần dọc; fallback +Z. */
    var facing = new THREE.Vector3(0, 0, 1);
    var toeNames = opts.toeNames || [];
    var toes = [];
    clone.traverse(function (o) { if (o.isBone && toeNames.indexOf(o.name) >= 0) toes.push(o); });
    if (toes.length) {
      var mid = new THREE.Vector3();
      toes.forEach(function (t) { var tp = new THREE.Vector3(); t.getWorldPosition(tp); mid.add(tp); });
      mid.multiplyScalar(1 / toes.length).sub(hipsPos);
      mid.y = 0;
      if (mid.length() > 1e-6) facing = mid.normalize();
    }
    /* Frame chuẩn: +Y = hướng cột sống, +Z = hướng mặt (trực giao hóa). */
    var yA = spineDir.clone();
    var zA = facing.clone().sub(yA.clone().multiplyScalar(facing.dot(yA)));
    if (zA.length() < 1e-6) zA = new THREE.Vector3(0, 0, 1);
    zA.normalize();
    var xA = new THREE.Vector3().crossVectors(yA, zA).normalize();
    zA = new THREE.Vector3().crossVectors(xA, yA).normalize();
    var m = new THREE.Matrix4().makeBasis(xA, yA, zA);
    var newQuat = new THREE.Quaternion().setFromRotationMatrix(m);
    /* Lưu world matrix của Hips + con trực tiếp TRƯỚC khi đổi. */
    var childrenWorld = {};
    hipsBone.children.forEach(function (c) {
      if (c.isBone) childrenWorld[c.uuid] = c.matrixWorld.clone();
    });
    var hipsWorld = hipsBone.matrixWorld.clone();
    var newHipsWorld = new THREE.Matrix4().compose(hipsPos, newQuat, new THREE.Vector3(1, 1, 1));
    var parentWorld = hipsBone.parent ? hipsBone.parent.matrixWorld : new THREE.Matrix4();
    var newLocal = new THREE.Matrix4().copy(parentWorld).invert().multiply(newHipsWorld);
    var p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    newLocal.decompose(p, q, sc);
    hipsBone.position.copy(p); hipsBone.quaternion.copy(q); hipsBone.scale.copy(sc);
    clone.updateMatrixWorld(true);
    /* Con trực tiếp bù lại để world transform của chúng không đổi. */
    hipsBone.children.forEach(function (c) {
      if (!c.isBone || !childrenWorld[c.uuid]) return;
      var cl = new THREE.Matrix4().copy(hipsBone.matrixWorld).invert().multiply(childrenWorld[c.uuid]);
      var cp = new THREE.Vector3(), cq = new THREE.Quaternion(), cs = new THREE.Vector3();
      cl.decompose(cp, cq, cs);
      c.position.copy(cp); c.quaternion.copy(cq); c.scale.copy(cs);
    });
    clone.updateMatrixWorld(true);
    /* Đo độ lệch world của các con TRỰC TIẾP của Hips sau khi sửa
       (phải ≈ 0 — con cháu sâu hơn giữ nguyên theo cha nên không
       cần đo lại từng xương). */
    var maxDrift = 0;
    clone.traverse(function (o) {
      if (!o.isBone) return;
      if (o === hipsBone) return; /* Hips đổi orientation (chủ đích). */
      var before = childrenWorld[o.uuid];
      if (before) {
        var d = o.matrixWorld.elements.reduce(function (acc, v, i) { return acc + Math.abs(v - before.elements[i]); }, 0);
        if (d > maxDrift) maxDrift = d;
      }
    });
    /* Đo lại góc sau khi sửa (dùng con trực tiếp đã bù — world của
       chúng không đổi nên đo lại trên cây mới vẫn đúng). */
    clone.updateMatrixWorld(true);
    var yW2 = new THREE.Vector3(0, 1, 0).applyQuaternion(newQuat);
    var afterDeg = Math.acos(Math.min(1, Math.max(-1, yW2.dot(spineDir)))) * 180 / Math.PI;
    return {
      applied: true, beforeDeg: angleDeg, afterDeg: afterDeg,
      beforeAxisAngle: 2 * Math.acos(Math.min(1, Math.abs(hipsQuat.w))) * 180 / Math.PI,
      maxWorldDriftMatrixSum: maxDrift,
      note: 'Chỉ đổi frame cục bộ của Hips (+Y trỏ lên cột sống, +Z ra trước); mọi world transform + skin weights giữ nguyên.'
    };
  }

  /* ============ ÁP BẢNG MAP LÊN CLONE ============ */
  function applyToClone(clone, opts) {
    opts = opts || {};
    var usePrefix = opts.prefix !== false;
    var report = {
      modelId: null, detected: null, renamed: 0, alreadyNamed: 0, unmapped: [],
      inferredRenamed: [], missingRequired: null, neck: null, hips: null,
      renameMap: {}, /* oldName → newName (đầy đủ, dùng đổi tên track clip) */
      warnings: []
    };
    if (!clone || !clone.traverse) { report.error = 'Không có clone để map.'; return report; }
    var bones = [];
    clone.traverse(function (o) { if (o.isBone) bones.push(o); });
    var names = bones.map(function (b) { return b.name; });
    var det = opts.modelId
      ? { modelId: opts.modelId, confidence: 'forced', reason: 'người gọi ép modelId=' + opts.modelId }
      : detectModel(names);
    report.detected = det;
    report.modelId = det.modelId;
    var map = MAPS[det.modelId];
    if (!map) {
      report.error = 'Không nhận diện được model Meshy (' + det.reason + ') — giữ nguyên tên xương.';
      report.unmapped = names.slice();
      return report;
    }
    var inferred = INFERRED[det.modelId] || [];
    bones.forEach(function (b) {
      var bare = map[b.name];
      if (!bare) {
        /* Đã mang tên Mixamo rồi? Giữ nguyên (idempotent). */
        if (/^mixamorig:/.test(b.name) || CORE_17.indexOf(b.name) >= 0 || MESHY_19.indexOf(b.name) >= 0) {
          report.alreadyNamed++;
          return;
        }
        report.unmapped.push(b.name);
        return;
      }
      var next = usePrefix ? PREFIX + bare : bare;
      if (b.name !== next) {
        report.renameMap[b.name] = next;
        if (inferred.indexOf(b.name) >= 0) report.inferredRenamed.push(b.name + '→' + next);
        b.name = next;
        report.renamed++;
      } else report.alreadyNamed++;
    });
    /* Kiểm tra khớp bắt buộc (trên tên MỚI, đã strip prefix). */
    var newNames = [];
    clone.traverse(function (o) { if (o.isBone) newNames.push(o.name.replace(/^mixamorig:?/, '')); });
    var req = { modelId: det.modelId, core17: { mapped: 0, missing: [] }, meshy19: { mapped: 0, missing: [] }, canon21: { mapped: 0, missing: [] } };
    var have = {};
    newNames.forEach(function (n) { have[n] = true; });
    function score(list, slot) { list.forEach(function (j) { if (have[j]) slot.mapped++; else slot.missing.push(j); }); }
    score(CORE_17, req.core17); score(MESHY_19, req.meshy19); score(CANON_21, req.canon21);
    req.synthesizable = (req.core17.missing.length === 1 && req.core17.missing[0] === 'Neck' && have['Chest'] && have['Head']) ? ['Neck'] : [];
    report.missingRequired = req;
    /* (2) Tổng hợp Neck nếu thiếu và cho phép. */
    if (req.core17.missing.indexOf('Neck') >= 0 && opts.synthesizeNeck !== false) {
      var chest = null, head = null;
      clone.traverse(function (o) {
        if (!o.isBone) return;
        var bare = o.name.replace(/^mixamorig:?/, '');
        if (bare === 'Chest' && !chest) chest = o;
        if (bare === 'Head' && !head) head = o;
      });
      if (chest && head) {
        var neckRes = insertSyntheticNeck(clone, chest, head, (usePrefix ? PREFIX : '') + 'Neck');
        report.neck = neckRes;
        if (neckRes.ok) {
          report.missingRequired.core17.mapped++;
          report.missingRequired.core17.missing = report.missingRequired.core17.missing.filter(function (x) { return x !== 'Neck'; });
          report.missingRequired.meshy19.mapped++;
          report.missingRequired.meshy19.missing = report.missingRequired.meshy19.missing.filter(function (x) { return x !== 'Neck'; });
          report.missingRequired.canon21.mapped++;
          report.missingRequired.canon21.missing = report.missingRequired.canon21.missing.filter(function (x) { return x !== 'Neck'; });
          report.missingRequired.synthesizable = [];
        } else report.warnings.push('Không tổng hợp được Neck: ' + neckRes.error);
      } else report.warnings.push('Thiếu Neck nhưng không tìm thấy Chest/Head để tổng hợp.');
    }
    /* (3) Hiệu chỉnh Hips lật (chỉ khi cần). */
    if (opts.normalizeHips !== false) {
      var hips = null, spine = null;
      var toeNames = [];
      clone.traverse(function (o) {
        if (!o.isBone) return;
        var bare = o.name.replace(/^mixamorig:?/, '');
        if (bare === 'Hips' && !hips) hips = o;
        if (bare === 'Spine' && !spine) spine = o;
        if (bare === 'LeftToeBase' || bare === 'RightToeBase') toeNames.push(o.name);
      });
      if (hips && spine) {
        report.hips = normalizeHipsUpright(clone, hips, { spineBone: spine, toeNames: toeNames });
      }
    }
    if (report.unmapped.length) {
      report.warnings.push(report.unmapped.length + ' xương giữ nguyên tên gốc (không có trong bảng map): ' + report.unmapped.slice(0, 8).join(', ') + (report.unmapped.length > 8 ? '…' : ''));
    }
    return report;
  }

  var MeshyBoneMap = {
    PREFIX: PREFIX,
    CORE_17: CORE_17, SHOULDERS: SHOULDERS, TOES: TOES, MESHY_19: MESHY_19, CANON_21: CANON_21,
    BOSS1_MAP: BOSS1_MAP, GIRL_MAP: GIRL_MAP,
    detectModel: detectModel,
    checkRequired: checkRequired,
    renameClipTracks: renameClipTracks,
    insertSyntheticNeck: insertSyntheticNeck,
    normalizeHipsUpright: normalizeHipsUpright,
    applyToClone: applyToClone
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = MeshyBoneMap;
  _global.PixiStudio = _global.PixiStudio || {};
  _global.PixiStudio.MeshyBoneMap = MeshyBoneMap;
})();
