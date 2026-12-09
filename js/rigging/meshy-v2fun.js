/* ============================================================
 * rigging/meshy-v2fun.js — XỬ LÝ RIÊNG CHO v2fun (Meshy→v2fun)
 * (vòng "Meshy → v2fun export", 2026-12-09)
 *
 * VÌ SAO CẦN MODULE NÀY (chẩn đoán DIAGNOSIS-V2FUN-HANDS.md §5):
 *  File FBX Mixamo đo trùng khớp GLB gốc tới 4 chữ số thập phân —
 *  file xuất KHÔNG sai. v2fun sai tay vì skeleton chuẩn của v2fun
 *  KHÔNG có xương ngón tay (docs v2fun: Rig tự sinh skeleton mới,
 *  marker chỉ đầu/vai/khuỷu/cổ tay/hông/gối/cổ chân; "A standard
 *  body skeleton is expected to drive controls it does not
 *  contain"). Bàn tay ở tư thế nghỉ đã là NỬA NẮM ĐẤM (ngón nhẫn
 *  cong 59–61°, út 53°, giữa 33°, trỏ 18°) nên pipeline nào không
 *  điều khiển xương ngón cũng hiện tay nắm cục trong mọi frame.
 *  => Nút v2fun phải làm cho tay ĐẸP Ở TƯ THẾ NGHỈ, vì v2fun không
 *  cử động ngón. Module này làm đúng việc đó, TRÊN CLONE, sau bước
 *  map Meshy→Mixamo (MeshyBoneMap.applyToClone) và TRƯỚC khi ghi
 *  file — không đụng scene/file gốc, không rig lại xương mới.
 *
 * PIPELINE (applyV2FunToClone, thứ tự có lý do):
 *  R5. applyTPose (tùy chọn, mặc định TẮT) — xoay tay ra ngang.
 *  R2. normalizeWrists — cổ tay đối xứng gương + giảm gập.
 *  R1. straightenFingers — duỗi ngón về ~0° (≤10–15° theo §5).
 *  R3. fixStrayFingerWeights — gỡ weight xương ngón khỏi verts váy
 *      (y<0,35 m) + verts xa chuỗi ngón >85 mm. Đo trên VỊ TRÍ
 *      XEM TRƯỚC SAU BAKE (previewBakedPositions): verts và chuỗi
 *      phải đo CÙNG TƯ THẾ. Đo geometry cũ (tay còn cong) với chuỗi
 *      mới (tay đã duỗi) là SAI — đầu ngón thật đang ở vị trí cong
 *      sẽ cách chuỗi duỗi tới >100 mm và bị gỡ nhầm (đã gặp: FBX
 *      đọc lại stray 467, dominant 135). Đo ở tư thế bind (fix
 *      trước khi xoay) thì đúng nhưng lọt ~15 verts mép váy trước
 *      (vd tabard x −0,49/y 0,356/z 0,118 — gần đầu ngón CONG nên
 *      <85 mm, nhưng sau khi duỗi thì cách chuỗi thẳng >85 mm).
 *      Preview = đúng công thức bake, tính trước khi sửa weights;
 *      verts bị gỡ xong không còn weight ngón nên không thể stray.
 *  R3-C. fixStrayArmWeights (vòng chẩn đoán lần 2, 2026-12-09) — gỡ
 *      weight xương TAY (Shoulder/Arm/ForeArm/Hand) khỏi verts thân/
 *      vải/tóc. Skinning gốc Meshy rất loãng: áo choàng lưng + khăn +
 *      dải vải + tóc dài + hông/đùi mang weight tay tới 0,66, nên
 *      bake T-pose (tay xoay 55°) kéo 1.431 verts thân/tóc lệch
 *      20–263 mm, áo choàng lưng lệch p90 251 mm (đo độc lập trên
 *      file T-pose mẫu). Quy tắc khoảng cách Euclid KHÔNG tách được
 *      (tay áo rộng cũng cách chuỗi tay 100–300 mm) nên dùng BFS
 *      geodesic trên đồ thị mesh: hạt ARM = verts sát chuỗi tay,
 *      hạt TORSO = verts dominant xương thân; verts arm-dom còn lại
 *      nhận nhãn theo hạt gần nhất trên bề mặt (áo choàng → TORSO,
 *      ống tay áo → ARM). Đo trên VỊ TRÍ REST (geometry, chưa bake),
 *      chuỗi tay chụp TRƯỚC khi xoay.
 *  BAKE. bakePoseIntoGeometry — nướng tư thế mới VÀO geometry
 *      (weights đã sửa xong nên váy không bị kéo theo ngón).
 *      (positions + normals) bằng skinning CPU (boneTransform) với
 *      inverse bind matrices CŨ, rồi rebind với IBM mới =
 *      inverse(boneWorld mới). BẮT BUỘC phải bake: FBXBinary.write
 *      và GLTFExporter đều suy IBM từ bind pose mới — nếu chỉ xoay
 *      xương mà không bake, mesh xuất ra vẫn cong như cũ (vì
 *      boneWorld*IBM = identity ở tư thế nghỉ). Sau bake, đo lại
 *      bằng boneTransform phải ≈ identity (tự kiểm trong report).
 *  R4. GIỮ NGUYÊN: Neck tổng hợp, Hips Boss1, tên mixamorig:*,
 *      giáp vai weight vào xương tay — module này KHÔNG đụng các
 *      thứ đó (do applyToClone làm trước, ở ngoài module).
 *
 * Chạy được cả trong trình duyệt (window.PixiStudio) lẫn Node
 * (module.exports) để script xuất mẫu dùng chung 1 code — cùng
 * pattern với meshy-bone-map.js.
 *
 * SỬA LỖI SAU KIỂM CHỨNG (2026-12-09, VERIFY.md — D1–D6):
 *  D2/D4: applyV2FunToClone trung hòa scale root về 1 trước pipeline
 *    (bake ×1,0 như Node) rồi khôi phục sau bake (file vẫn 2,00 m).
 *  D6: cloneModelForExport (save-manager.js) deep-copy geometry —
 *    module này không cần đổi vì bake chỉ ghi lên geometry của clone.
 *  PASS gây hiểu lầm: report thêm bakeHeightCheck (cao geometry sau
 *    bake so với trước bake, tỉ lệ phải 0,98–1,02) — PASS giờ đo cả
 *    geometry đã bake, không chỉ xương + lệch identity.
 *  D1 (GLB 15 byte) sửa ở save-manager.js (GLTFExporter.parse 3 tham
 *    số + guard ArrayBuffer), không phải module này.
 * ============================================================ */
(function () {
  'use strict';

  var _global = (typeof window !== 'undefined') ? window
    : (typeof globalThis !== 'undefined' ? globalThis : this);
  function getTHREE() {
    if (typeof THREE !== 'undefined') return THREE;
    if (_global && _global.THREE) return THREE;
    return null;
  }

  /* Mục tiêu §5 (đo được, ghi trong report): */
  var TARGETS = {
    fingerCurlMaxDeg: 15,     /* R1: cong mỗi khớp ≤10–15° (mục tiêu thực tế ~0°) */
    wristSwingDeg: 12,        /* R2: gập cổ tay 25–28° → ~10–15° (chọn 12°) */
    wristTwistDeg: 17.45,     /* R2: ±17,45° = trung bình |−22,18°| và |12,72°|, đối xứng gương */
    strayMaxY: 0.35,          /* R3: verts y<0,35 m cấm weight vào xương ngón */
    strayDistMm: 85,          /* R3 (mở rộng, xem fixStrayFingerWeights): verts cách xa
                                 chuỗi xương ngón của chính influence đó >85 mm thì
                                 influence đó cũng là stray — đo được: verts tay thật
                                 (dominant = xương ngón) nằm ≤75 mm từ chuỗi của nó,
                                 verts stray ≥100 mm, khoảng 75–100 mm gần như trống
                                 (2 verts); ngưỡng 85 mm nằm giữa khoảng trống đó */
    strayWeightMin: 0,        /* R3: quy tắc B KHÔNG có ngưỡng weight — đo rồi: các
                                 influence nhỏ (mỗi cái ≤0,15) CỘNG LẠI vẫn kéo
                                 verts đùi/tabard tới 52 mm lúc bake (102 verts
                                 >20 mm, dominant UpLeg/Leg). Vert đã xa chuỗi
                                 ngón >85 mm thì không thể là thịt tay dù weight
                                 nhỏ; gỡ hết mới hết kéo. (Bản nháp dùng ngưỡng
                                 0,15 đã đo là chưa đủ — xem IMPL-NOTES.) */
    armSeedDistMm: 60,        /* R3-C: bán kính hạt giống ARM cho BFS geodesic —
                                 verts dominant xương tay mà cách chuỗi tay (nghỉ)
                                 ≤60 mm thì chắc chắn là thịt tay/ống tay áo.
                                 Đo: chỉ 61 split-verts (11 vị trí) trong 60 mm;
                                 thịt tay thật nằm sát chuỗi, áo choàng/khăn xa
                                 hơn hẳn nên 60 mm tách được hạt giống. */
    tposeArmDeg: 90,          /* R5: tay 85–90° so với phương đứng (chọn 90° = ngang hẳn,
                                 dễ đo/kiểm marker auto-rig; nằm trong khoảng 85–90°) */
    tposeElbowDeg: 5          /* R5: khuỷu duỗi về ~5° */
  };

  var FINGER_RE = /^(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)([123])$/;
  var HAND_RE = /^(Left|Right)Hand$/;
  var FOREARM_RE = /^(Left|Right)ForeArm$/;
  var ARM_RE = /^(Left|Right)Arm$/;
  /* R3-C: toàn bộ chuỗi tay (không tính ngón). */
  var ARMCHAIN_RE = /^(Left|Right)(Shoulder|Arm|ForeArm|Hand)$/;
  function isArmChainName(bn) { return ARMCHAIN_RE.test(bare(bn)); }
  function isFingerName(bn) { return FINGER_RE.test(bare(bn)); }

  function bare(name) { return String(name || '').replace(/^mixamorig:?/, ''); }
  function clamp(x, a, b) { return Math.min(b, Math.max(a, x)); }
  function deg(rad) { return rad * 180 / Math.PI; }
  function rad(d) { return d * Math.PI / 180; }
  /* skinWeight/skinIndex: r128 BufferAttribute có thể thiếu
     getComponent (Interleaved) — đọc trực tiếp qua .array. */
  function skinW(attr, i, k) { return attr.array[i * 4 + k]; }
  function skinI(attr, i, k) { return attr.array[i * 4 + k]; }
  function setSkinW(attr, i, k, v) { attr.array[i * 4 + k] = v; }
  function angleBetween(a, b) {
    return deg(Math.acos(clamp(a.dot(b), -1, 1)));
  }

  /* ============ TÌM XƯƠNG ============ */
  function collectBones(root) {
    var map = {};
    root.traverse(function (o) { if (o.isBone) map[bare(o.name)] = o; });
    return map;
  }
  function fingerChains(bones) {
    /* Trả về [{side:'Left', finger:'Index', bones:[b1,b2,b3]}] — chỉ
       chuỗi đủ 3 đốt; girl mitten chỉ có Thumb + Middle (2 chuỗi/tay). */
    var out = [];
    ['Left', 'Right'].forEach(function (side) {
      ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].forEach(function (f) {
        var b1 = bones[side + 'Hand' + f + '1'];
        var b2 = bones[side + 'Hand' + f + '2'];
        var b3 = bones[side + 'Hand' + f + '3'];
        if (b1 && b2 && b3) out.push({ side: side, finger: f, bones: [b1, b2, b3] });
      });
    });
    return out;
  }
  function isFingerBone(bone) { return FINGER_RE.test(bare(bone.name)); }
  function isArmChainBone(bone) { return bone ? isArmChainName(bone.name) : false; }

  /* Xoay orientation world của 1 xương quanh 1 trục world (giữ
     nguyên vị trí world của xương; con cháu xoay theo). */
  function rotateBoneWorldOrientation(THREE, root, bone, axisWorld, angleDeg) {
    if (Math.abs(angleDeg) < 1e-9) return;
    var q = new THREE.Quaternion().setFromAxisAngle(axisWorld.clone().normalize(), rad(angleDeg));
    var wq = new THREE.Quaternion(); bone.getWorldQuaternion(wq);
    var nwq = q.clone().multiply(wq);
    var pq = new THREE.Quaternion();
    if (bone.parent) bone.parent.getWorldQuaternion(pq);
    var lq = pq.clone().invert().multiply(nwq);
    bone.quaternion.copy(lq);
    root.updateMatrixWorld(true);
  }
  /* Xoay xương `bone` sao cho hướng world `fromDir` tiến về `toDir`
     một góc `stepDeg` (≤ góc giữa 2 hướng). Dùng cho duỗi ngón/khuỷu. */
  function rotateBoneToward(THREE, root, bone, fromDir, toDir, stepDeg) {
    var axis = new THREE.Vector3().crossVectors(fromDir, toDir);
    var len = axis.length();
    if (len < 1e-9 || Math.abs(stepDeg) < 1e-9) return 0;
    axis.normalize();
    rotateBoneWorldOrientation(THREE, root, bone, axis, stepDeg);
    return stepDeg;
  }

  /* ============ ĐO (cùng phương pháp với đội chẩn đoán) ============ */
  /* Curl ngón = góc giữa seg1 (khớp1→khớp2) và seg2 (khớp2→khớp3),
     đo bằng VỊ TRÍ world của khớp (không phụ thuộc khung xương). */
  function measureFingerCurl(THREE, chain) {
    var b = chain.bones;
    var p1 = new THREE.Vector3(), p2 = new THREE.Vector3(), p3 = new THREE.Vector3();
    b[0].getWorldPosition(p1); b[1].getWorldPosition(p2); b[2].getWorldPosition(p3);
    var d1 = p2.clone().sub(p1), d2 = p3.clone().sub(p2);
    if (d1.length() < 1e-9 || d2.length() < 1e-9) return null;
    d1.normalize(); d2.normalize();
    return {
      curlDeg: angleBetween(d1, d2),
      seg1LenM: p2.clone().sub(p1).length(),
      seg2LenM: p3.clone().sub(p2).length()
    };
  }
  /* Tách swing-twist của quaternion tương đối ForeArm→Hand quanh
     TRỤC CẲNG TAY (hướng world ForeArm→Hand). Trả về {relDeg,
     swingDeg, twistDeg} — twist có dấu, dương = cùng chiều trục. */
  function decomposeWrist(THREE, foreBone, handBone) {
    var fq = new THREE.Quaternion(); foreBone.getWorldQuaternion(fq);
    var hq = new THREE.Quaternion(); handBone.getWorldQuaternion(hq);
    var rel = fq.clone().invert().multiply(hq);
    var fp = new THREE.Vector3(), hp = new THREE.Vector3();
    foreBone.getWorldPosition(fp); handBone.getWorldPosition(hp);
    var axisW = hp.clone().sub(fp);
    if (axisW.length() < 1e-9) return null;
    axisW.normalize();
    /* Trục cẳng tay trong khung cục bộ của ForeArm. */
    var axisL = axisW.clone().applyQuaternion(fq.clone().invert()).normalize();
    /* Twist = thành phần quay quanh axisL: chiếu phần vector của
       quaternion lên axisL. */
    var v = new THREE.Vector3(rel.x, rel.y, rel.z);
    var along = v.dot(axisL);
    var twist = new THREE.Quaternion(axisL.x * along, axisL.y * along, axisL.z * along, rel.w);
    var tl = Math.sqrt(twist.x * twist.x + twist.y * twist.y + twist.z * twist.z + twist.w * twist.w);
    if (tl < 1e-12) return { relDeg: 2 * deg(Math.acos(clamp(Math.abs(rel.w), -1, 1))), swingDeg: 0, twistDeg: 0 };
    twist.x /= tl; twist.y /= tl; twist.z /= tl; twist.w /= tl;
    var twistDeg = 2 * deg(Math.atan2(along, rel.w));
    /* Đưa twist về khoảng (−180, 180]. */
    if (twistDeg > 180) twistDeg -= 360;
    if (twistDeg <= -180) twistDeg += 360;
    var swing = rel.clone().multiply(twist.clone().invert());
    var swingDeg = 2 * deg(Math.acos(clamp(Math.abs(swing.w), -1, 1)));
    var relDeg = 2 * deg(Math.acos(clamp(Math.abs(rel.w), -1, 1)));
    return { relDeg: relDeg, swingDeg: swingDeg, twistDeg: twistDeg, _rel: rel, _axisL: axisL, _twist: twist, _swing: swing };
  }
  /* Đoạn xương của 1 chuỗi ngón: Hand→1→2→3 + chóp kéo dài 50 mm
     theo hướng seg2 (đầu ngón chạy thẳng tiếp — chẩn đoán §2.3). */
  function fingerChainSegments(THREE, bones) {
    var chains = {};
    ['Left', 'Right'].forEach(function (side) {
      ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].forEach(function (f) {
        var h = bones[side + 'Hand'];
        var b1 = bones[side + 'Hand' + f + '1'];
        var b2 = bones[side + 'Hand' + f + '2'];
        var b3 = bones[side + 'Hand' + f + '3'];
        if (!h || !b1 || !b2 || !b3) return;
        var P = function (o) { var v = new THREE.Vector3(); o.getWorldPosition(v); return v; };
        var p0 = P(h), p1 = P(b1), p2 = P(b2), p3 = P(b3);
        var tip = p3.clone().add(new THREE.Vector3().subVectors(p3, p2).normalize().multiplyScalar(0.05));
        chains[side + 'Hand' + f] = [[p0, p1], [p1, p2], [p2, p3], [p3, tip]];
      });
    });
    return chains;
  }
  /* KHÔNG GIAN ĐO STRAY: verts LOCAL (geometry / preview) so với
     chuỗi xương lấy từ getWorldPosition — KHÔNG áp matrixWorld
     cho verts, KHÔNG nghịch đảo matrixWorld cho chuỗi. Lý do
     (đã đo trên GLB đối chứng do Blender xuất từ FBX mẫu):
     mesh node của Blender mang rotation +90° X (chuyển Y-up),
     còn vị trí world của xương đã nằm sẵn trong cùng hệ tọa độ
     với geometry local (vd vert RightHandMiddle3-dom local
     (−0,523, 0,364, 0,058) cách đoạn Middle3 world
     [(−0,519, 0,405, 0,073)→(−0,525, 0,355, 0,069)] chỉ ~15 mm).
     Đo verts world (áp matrixWorld) với chuỗi world lệch trục
     → 2.033 stray giả; nghịch đảo matrixWorld cho chuỗi cũng
     sai y hệt (2.033); chỉ có "local vs world nguyên trạng" cho
     đúng 0. Trong studio/FBX thì matrixWorld là identity nên
     mọi cách đều trùng nhau. */
  function segDist(THREE, p, a, b) {
    var ab = new THREE.Vector3().subVectors(b, a);
    var lenSq = ab.lengthSq();
    if (lenSq < 1e-12) return p.distanceTo(a);
    var t = Math.max(0, Math.min(1, new THREE.Vector3().subVectors(p, a).dot(ab) / lenSq));
    var c = new THREE.Vector3().copy(a).addScaledVector(ab, t);
    return p.distanceTo(c);
  }
  function chainKeyOf(boneName) {
    var m = /^(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)([123])$/.exec(bare(boneName));
    return m ? (m[1] + 'Hand' + m[2]) : null;
  }
  /* 1 influence xương ngón có phải stray không? (quy tắc R3 mở rộng)
     - Quy tắc A (chẩn đoán): vert ở vùng váy/thân dưới (y<0,35 m).
     - Quy tắc B (đo thêm trong vòng này — xem fixStrayFingerWeights):
       influence (mọi weight >0 — ngưỡng 0,15 ban đầu đã đo là
       chưa đủ: các influence nhỏ cộng lại vẫn kéo verts đùi/
       tabard tới 52 mm lúc bake) mà vert cách chuỗi xương ngón
       của chính xương đó >85 mm (không thể là thịt tay: tay thật
       nằm ≤75 mm từ chuỗi của nó). */
  /* vPos: vị trí vert CÙNG KHÔNG GIAN với chains (local của mesh
     — xem ghi chú "KHÔNG GIAN ĐO STRAY" ở trên). yLocal: y local của vert. */
  function isStrayInfluence(THREE, vPos, yLocal, boneName, weight, chains) {
    if (yLocal < TARGETS.strayMaxY) return 'A-y<0.35';
    if (weight > TARGETS.strayWeightMin) { /* strayWeightMin = 0: mọi influence xa chuỗi đều gỡ */
      var key = chainKeyOf(boneName);
      var segs = key ? chains[key] : null;
      if (segs) {
        var dmin = Infinity;
        for (var i = 0; i < segs.length; i++) {
          var d = segDist(THREE, vPos, segs[i][0], segs[i][1]);
          if (d < dmin) dmin = d;
        }
        if (dmin * 1000 > TARGETS.strayDistMm) return 'B-far';
      }
    }
    return null;
  }

  /* Đếm verts stray: verts có y (geometry local, = y file GLB) <
     strayMaxY mà vẫn có weight > 0 vào 1 xương ngón. */
  /* preview (tùy chọn): Map mesh -> Float32Array vị trí LOCAL sau
     bake (từ previewBakedPositions). Khi có, đo y + khoảng cách
     trên vị trí xem trước thay vì geometry hiện tại — để verts và
     chuỗi được đo cùng tư thế (xem ghi chú pipeline ở đầu file). */
  function measureStrayWeights(root, preview) {
    var THREE = getTHREE();
    var bones = collectBones(root);
    var perBone = {};
    var dominantPerBone = {};
    var perRule = { A: 0, B: 0 };
    var totalVerts = 0, totalStray = 0, totalDominantStray = 0;
    root.traverse(function (o) {
      if (!o.isSkinnedMesh || !o.skeleton || !o.geometry) return;
      var pos = o.geometry.attributes.position;
      var sw = o.geometry.attributes.skinWeight;
      var si = o.geometry.attributes.skinIndex;
      if (!pos || !sw || !si) return;
      var pv = (preview && preview.get) ? preview.get(o) : null;
      var chains = THREE ? fingerChainSegments(THREE, bones) : {};
      var skelBones = o.skeleton.bones || [];
      for (var i = 0; i < pos.count; i++) {
        var y = pv ? pv[i * 3 + 1] : pos.getY(i);
        if (y < TARGETS.strayMaxY) totalVerts++;
        var bestK = -1, bestW = 0;
        var vLocal = null;
        for (var k = 0; k < 4; k++) {
          var w = skinW(sw, i, k);
          if (!(w > 0)) continue;
          if (w > bestW) { bestW = w; bestK = k; }
          var bone = skelBones[skinI(si, i, k)];
          if (!bone || !isFingerBone(bone)) continue;
          if (!vLocal) {
            vLocal = pv
              ? new THREE.Vector3(pv[i * 3], pv[i * 3 + 1], pv[i * 3 + 2])
              : new THREE.Vector3().fromBufferAttribute(pos, i);
          }
          var rule = isStrayInfluence(THREE, vLocal, y, bone.name, w, chains);
          if (rule) {
            var bn = bare(bone.name);
            perBone[bn] = (perBone[bn] || 0) + 1;
            totalStray++;
            perRule[rule.charAt(0)]++;
          }
        }
        /* Chỉ đếm dominant stray: influence dominant LÀ xương ngón
           VÀ chính influence dominant đó vi phạm quy tắc stray
           (đếm mọi vert dominant-ngón — kể cả tay thật — sẽ sai). */
        if (bestK >= 0) {
          var dbone = skelBones[skinI(si, i, bestK)];
          if (dbone && isFingerBone(dbone)) {
            if (!vLocal) {
              vLocal = pv
                ? new THREE.Vector3(pv[i * 3], pv[i * 3 + 1], pv[i * 3 + 2])
                : new THREE.Vector3().fromBufferAttribute(pos, i);
            }
            if (isStrayInfluence(THREE, vLocal, y, dbone.name, bestW, chains)) {
              var dbn = bare(dbone.name);
              dominantPerBone[dbn] = (dominantPerBone[dbn] || 0) + 1;
              totalDominantStray++;
            }
          }
        }
      }
    });
    return { perBone: perBone, dominantPerBone: dominantPerBone, perRule: perRule, totalStray: totalStray, totalDominantStray: totalDominantStray, lowVertsChecked: totalVerts };
  }
  /* Góc tay/khuỷu (A-pose → T-pose): tay đo từ phương ĐỨNG XUỐNG
     (0° = thõng, 90° = ngang); khuỷu đo độ gập so với duỗi thẳng. */
  function measureArms(THREE, bones) {
    var out = {};
    ['Left', 'Right'].forEach(function (side) {
      var sh = bones[side + 'Shoulder'], arm = bones[side + 'Arm'];
      var fore = bones[side + 'ForeArm'], hand = bones[side + 'Hand'];
      if (!arm || !fore) { out[side] = null; return; }
      var ap = new THREE.Vector3(), fp = new THREE.Vector3(), hp = new THREE.Vector3();
      arm.getWorldPosition(ap); fore.getWorldPosition(fp);
      var dArm = fp.clone().sub(ap);
      if (dArm.length() < 1e-9) { out[side] = null; return; }
      dArm.normalize();
      var down = new THREE.Vector3(0, -1, 0);
      var fromDown = angleBetween(dArm, down);
      var elbow = null;
      if (hand) {
        hand.getWorldPosition(hp);
        var dFore = hp.clone().sub(fp);
        if (dFore.length() > 1e-9) { dFore.normalize(); elbow = angleBetween(dArm, dFore); }
      }
      out[side] = { armFromDownDeg: fromDown, elbowBendDeg: elbow, shoulderName: sh ? bare(sh.name) : null };
    });
    return out;
  }
  function measureHands(root) {
    var THREE = getTHREE();
    if (!THREE) return { error: 'Thiếu THREE.' };
    root.updateMatrixWorld(true);
    var bones = collectBones(root);
    var chains = fingerChains(bones);
    var fingers = { Left: {}, Right: {} };
    chains.forEach(function (c) {
      var m = measureFingerCurl(THREE, c);
      if (m) fingers[c.side][c.finger] = { curlDeg: +m.curlDeg.toFixed(2), seg1LenM: +m.seg1LenM.toFixed(4), seg2LenM: +m.seg2LenM.toFixed(4) };
    });
    var wrist = {};
    ['Left', 'Right'].forEach(function (side) {
      var f = bones[side + 'ForeArm'], h = bones[side + 'Hand'];
      if (!f || !h) { wrist[side] = null; return; }
      var d = decomposeWrist(THREE, f, h);
      wrist[side] = d ? { relDeg: +d.relDeg.toFixed(2), swingDeg: +d.swingDeg.toFixed(2), twistDeg: +d.twistDeg.toFixed(2) } : null;
    });
    return {
      fingers: fingers, fingerChains: chains.length,
      wrist: wrist, arms: measureArms(THREE, bones),
      stray: measureStrayWeights(root)
    };
  }

  /* ============ R1 — DUỖI NGÓN Ở TƯ THẾ NGHỈ ============ */
  function straightenFingers(clone, opts) {
    opts = opts || {};
    var THREE = getTHREE();
    var target = (opts.fingerTargetDeg !== undefined) ? opts.fingerTargetDeg : 0;
    var report = { targetDeg: target, chains: [], maxCurlBefore: 0, maxCurlAfter: 0 };
    if (!THREE) { report.error = 'Thiếu THREE.'; return report; }
    clone.updateMatrixWorld(true);
    var bones = collectBones(clone);
    fingerChains(bones).forEach(function (c) {
      var before = measureFingerCurl(THREE, c);
      if (!before) return;
      if (before.curlDeg > report.maxCurlBefore) report.maxCurlBefore = before.curlDeg;
      var b1 = c.bones[0], b2 = c.bones[1], b3 = c.bones[2];
      var p1 = new THREE.Vector3(), p2 = new THREE.Vector3(), p3 = new THREE.Vector3();
      b1.getWorldPosition(p1); b2.getWorldPosition(p2); b3.getWorldPosition(p3);
      var d1 = p2.clone().sub(p1).normalize();
      var d2 = p3.clone().sub(p2).normalize();
      var curl = angleBetween(d1, d2);
      /* Xoay xương đốt 2 sao cho seg2 trùng hướng seg1, chừa lại
         `target` độ cong (mặc định 0° — duỗi thẳng hẳn). Chỉ xoay
         đốt 2: đốt 3 là con của đốt 2 nên tự đi theo, cong
         seg2→đầu ngón giữ 0° như gốc. */
      var step = Math.max(0, curl - target);
      if (step > 0.01) rotateBoneToward(THREE, clone, b2, d2, d1, step);
      var after = measureFingerCurl(THREE, c);
      if (after && after.curlDeg > report.maxCurlAfter) report.maxCurlAfter = after.curlDeg;
      report.chains.push({
        side: c.side, finger: c.finger,
        beforeDeg: +(before ? before.curlDeg.toFixed(2) : null),
        afterDeg: +(after ? after.curlDeg.toFixed(2) : null),
        rotatedDeg: +step.toFixed(2)
      });
    });
    report.maxCurlBefore = +report.maxCurlBefore.toFixed(2);
    report.maxCurlAfter = +report.maxCurlAfter.toFixed(2);
    report.pass = report.maxCurlAfter <= TARGETS.fingerCurlMaxDeg;
    return report;
  }

  /* ============ R2 — CHUẨN HÓA CỔ TAY ============ */
  function normalizeWrists(clone, opts) {
    opts = opts || {};
    var THREE = getTHREE();
    var targetSwing = (opts.wristSwingDeg !== undefined) ? opts.wristSwingDeg : TARGETS.wristSwingDeg;
    var targetTwist = (opts.wristTwistDeg !== undefined) ? opts.wristTwistDeg : TARGETS.wristTwistDeg;
    var report = { targetSwingDeg: targetSwing, targetTwistDeg: targetTwist, sides: {} };
    if (!THREE) { report.error = 'Thiếu THREE.'; return report; }
    clone.updateMatrixWorld(true);
    var bones = collectBones(clone);
    ['Left', 'Right'].forEach(function (side) {
      var fore = bones[side + 'ForeArm'], hand = bones[side + 'Hand'];
      if (!fore || !hand) { report.sides[side] = { error: 'Thiếu ForeArm/Hand.' }; return; }
      var before = decomposeWrist(THREE, fore, hand);
      if (!before) { report.sides[side] = { error: 'Không tách được swing-twist.' }; return; }
      /* Twist mục tiêu: đối xứng gương — trái âm, phải dương, cùng
         độ lớn (trung bình |twist| 2 tay gốc). Lòng bàn tay hướng
         vào trong đã đúng nên KHÔNG đổi dấu/chiều palm. */
      var twistTarget = (side === 'Left' ? -1 : 1) * targetTwist;
      /* Swing mới: cùng trục swing cũ, góc = targetSwing. */
      var sw = before._swing;
      var sv = new THREE.Vector3(sw.x, sw.y, sw.z);
      var swingAxis, swingQuat;
      if (sv.length() < 1e-9) {
        swingQuat = new THREE.Quaternion();
      } else {
        swingAxis = sv.normalize();
        swingQuat = new THREE.Quaternion().setFromAxisAngle(swingAxis, rad(targetSwing));
      }
      var twistQuat = new THREE.Quaternion().setFromAxisAngle(before._axisL, rad(twistTarget));
      var relNew = swingQuat.clone().multiply(twistQuat);
      /* Hand là con trực tiếp của ForeArm nên quaternion cục bộ của
         Hand CHÍNH LÀ quaternion tương đối ForeArm→Hand. */
      hand.quaternion.copy(relNew);
      clone.updateMatrixWorld(true);
      var after = decomposeWrist(THREE, fore, hand);
      report.sides[side] = {
        before: { relDeg: +before.relDeg.toFixed(2), swingDeg: +before.swingDeg.toFixed(2), twistDeg: +before.twistDeg.toFixed(2) },
        after: after ? { relDeg: +after.relDeg.toFixed(2), swingDeg: +after.swingDeg.toFixed(2), twistDeg: +after.twistDeg.toFixed(2) } : null,
        twistTargetDeg: twistTarget, swingTargetDeg: targetSwing
      };
    });
    var ok = true;
    ['Left', 'Right'].forEach(function (s) {
      var r = report.sides[s];
      if (!r || !r.after) { ok = false; return; }
      if (r.after.swingDeg > TARGETS.fingerCurlMaxDeg) ok = false;
      if (Math.abs(Math.abs(r.after.twistDeg) - targetTwist) > 3) ok = false;
    });
    report.pass = ok;
    return report;
  }

  /* ============ R3 — SỬA STRAY WEIGHTS NGÓN TAY ============ */
  /* Quy tắc A (chẩn đoán §5 R3, bắt buộc): verts y<0,35 m (vùng
     váy/thân dưới) không được có xương ngón trong 4 influences.
     Quy tắc B (bổ sung trong vòng này — CÓ SỐ ĐO, xem IMPL-NOTES):
     skinning gốc rất loãng (xương ngón có weight trên 1.876 verts,
     tới tận y=0,80 m) nên chỉ y<0,35 không đủ: mép váy bên tay
     (x ±0,47–0,53, y 0,35–0,50) vẫn do Pinky3/Ring3 dominant
     (w 0,44–0,61) và sẽ bị bake kéo lệch ~50 mm khi duỗi ngón.
     Đo khoảng cách tới chuỗi xương ngón của chính influence đó:
     verts tay thật (dominant = xương ngón) nằm ≤75 mm, verts stray
     ≥100 mm, khoảng 75–100 mm gần như trống (2 verts) → ngưỡng
     85 mm + chỉ gỡ influence >0,15 (influence nhỏ kéo mesh không
     đáng kể, giữ nguyên theo tinh thần chẩn đoán). KHÔNG dùng
     ngưỡng khoảng cách tới KHỚP (đo rồi: tay thật tới 145 mm, lẫn
     với stray 160 mm — không tách được), mà dùng khoảng cách tới
     ĐOẠN xương (tay thật ôm sát đoạn, stray xa đoạn).
     Chạy TRƯỚC khi xoay xương để bake không kéo váy theo ngón. */
  function fixStrayFingerWeights(clone, opts, preview) {
    opts = opts || {};
    var THREE = getTHREE();
    var maxY = (opts.strayMaxY !== undefined) ? opts.strayMaxY : TARGETS.strayMaxY;
    var report = { maxY: maxY, distMm: TARGETS.strayDistMm, weightMin: TARGETS.strayWeightMin, perBone: {}, perRule: { A: 0, B: 0 }, totalFixed: 0, orphanVerts: 0, reassigned: 0, unresolvedOrphans: 0, maxDonorDistMm: 0, vertsChecked: 0 };
    if (!THREE) { report.error = 'Thiếu THREE.'; return report; }
    clone.updateMatrixWorld(true);
    var bones = collectBones(clone);
    var orphanList = []; /* {mesh, index, localPos} */
    clone.traverse(function (o) {
      if (!o.isSkinnedMesh || !o.skeleton || !o.geometry) return;
      var pos = o.geometry.attributes.position;
      var sw = o.geometry.attributes.skinWeight;
      var si = o.geometry.attributes.skinIndex;
      if (!pos || !sw || !si) return;
      var skelBones = o.skeleton.bones || [];
      var pv = (preview && preview.get) ? preview.get(o) : null;
      var chains = fingerChainSegments(THREE, bones);
      for (var i = 0; i < pos.count; i++) {
        var y = pv ? pv[i * 3 + 1] : pos.getY(i);
        if (y < maxY) report.vertsChecked++;
        var changed = false;
        var sum = 0;
        var vLocal = null;
        /* Gỡ lặp tới 4 vòng (tối đa 4 influences): ngưỡng weight
           0,15 phải xét trên weight SAU chuẩn hóa — influence nhỏ
           (vd Pinky1 0,143) mà anh em cùng vert bị gỡ hết sẽ phình
           lên thành dominant (0,90) sau chuẩn hóa; vòng sau bắt
           tiếp influence đó (xa chuỗi >85 mm) thay vì để lọt. */
        for (var round = 0; round < 4; round++) {
          var removedThisRound = false;
          for (var k = 0; k < 4; k++) {
            var w = skinW(sw, i, k);
            if (!(w > 0)) continue;
            var bone = skelBones[skinI(si, i, k)];
            if (bone && isFingerBone(bone)) {
              if (!vLocal) {
                vLocal = pv
                  ? new THREE.Vector3(pv[i * 3], pv[i * 3 + 1], pv[i * 3 + 2])
                  : new THREE.Vector3().fromBufferAttribute(pos, i);
              }
              var rule = isStrayInfluence(THREE, vLocal, y, bone.name, w, chains);
              if (rule) {
                var bn = bare(bone.name);
                report.perBone[bn] = (report.perBone[bn] || 0) + 1;
                report.perRule[rule.charAt(0)]++;
                report.totalFixed++;
                setSkinW(sw, i, k, 0);
                changed = true;
                removedThisRound = true;
              }
            }
          }
          if (!removedThisRound) break;
          /* Chuẩn hóa tạm sau mỗi vòng để vòng sau xét đúng weight. */
          var s2 = 0;
          for (var j2 = 0; j2 < 4; j2++) s2 += skinW(sw, i, j2);
          if (s2 > 1e-6) {
            for (var m2 = 0; m2 < 4; m2++) setSkinW(sw, i, m2, skinW(sw, i, m2) / s2);
          } else break;
        }
        if (!changed) continue;
        /* Chuẩn hóa lại 4 weights còn lại về tổng = 1 (file gốc đã
           chuẩn hóa 100% — giữ tính chất đó). */
        for (var j = 0; j < 4; j++) sum += skinW(sw, i, j);
        if (sum > 1e-6) {
          for (var m = 0; m < 4; m++) setSkinW(sw, i, m, skinW(sw, i, m) / sum);
        } else {
          /* Vert chỉ còn weight 0 (cả 4 influences đều là xương
             ngón — 24 verts mép váy Boss1): ghi orphan, gán lại
             ở lượt 2 theo verts kề gần nhất (xem dưới). */
          report.orphanVerts++;
          var wp = pv
            ? new THREE.Vector3(pv[i * 3], pv[i * 3 + 1], pv[i * 3 + 2])
            : new THREE.Vector3().fromBufferAttribute(pos, i);
          orphanList.push({ mesh: o, index: i, localPos: wp });
        }
      }
      sw.needsUpdate = true;
    });
    /* Lượt 2 — gán lại verts orphan theo VERT KỀ GẦN NHẤT còn
       weight hợp lệ (không bịa xương: copy nguyên 4 influences
       đã chuẩn hóa của donor). Donor bắt buộc KHÔNG có weight
       xương ngón nào — nếu không, copy donor sẽ mang stray trở
       lại (lỗi đã gặp ở bản nháp đầu: strayAfterFix còn 48).
       Donor tìm trong toàn mesh, theo khoảng cách world. */
    if (orphanList.length) {
      var donors = [];
      clone.traverse(function (o) {
        if (!o.isSkinnedMesh || !o.skeleton || !o.geometry) return;
        var pos = o.geometry.attributes.position;
        var sw = o.geometry.attributes.skinWeight;
        var si = o.geometry.attributes.skinIndex;
        if (!pos || !sw || !si) return;
        var skelBones = o.skeleton.bones || [];
        var pv2 = (preview && preview.get) ? preview.get(o) : null;
        for (var i = 0; i < pos.count; i++) {
          var s = 0, hasFinger = false;
          for (var k = 0; k < 4; k++) {
            var w = skinW(sw, i, k);
            if (!(w > 0)) continue;
            s += w;
            var b = skelBones[skinI(si, i, k)];
            if (b && isFingerBone(b)) hasFinger = true;
          }
          if (s > 1e-6 && !hasFinger) {
            var dwp = pv2
              ? new THREE.Vector3(pv2[i * 3], pv2[i * 3 + 1], pv2[i * 3 + 2])
              : new THREE.Vector3().fromBufferAttribute(pos, i);
            donors.push({ mesh: o, index: i, localPos: dwp });
          }
        }
      });
      orphanList.forEach(function (orph) {
        var best = null, bestD = Infinity;
        donors.forEach(function (d) {
          if (d.mesh !== orph.mesh) return;
          var dd = d.localPos.distanceTo(orph.localPos);
          if (dd < bestD) { bestD = dd; best = d; }
        });
        if (!best) return;
        var dsw = best.mesh.geometry.attributes.skinWeight;
        var dsi = best.mesh.geometry.attributes.skinIndex;
        var osw = orph.mesh.geometry.attributes.skinWeight;
        var osi = orph.mesh.geometry.attributes.skinIndex;
        for (var k = 0; k < 4; k++) {
          setSkinW(osw, orph.index, k, skinW(dsw, best.index, k));
          osi.array[orph.index * 4 + k] = skinI(dsi, best.index, k);
        }
        osw.needsUpdate = true;
        osi.needsUpdate = true;
        report.reassigned++;
        var distMm = bestD * 1000;
        if (distMm > report.maxDonorDistMm) report.maxDonorDistMm = +distMm.toFixed(1);
      });
    }
    report.unresolvedOrphans = report.orphanVerts - report.reassigned;
    report.pass = report.unresolvedOrphans === 0;
    return report;
  }

  /* ============ R3-C — WEIGHT XƯƠNG TAY LÊN THÂN/VẢI/TÓC ============
   * (vòng chẩn đoán lần 2, 2026-12-09 — lỗi thật trong file T-pose
   * mẫu: user báo "khăn/áo choàng đỏ ở thân bị lỗi" trên v2fun.)
   *
   * VÌ SAO: skinning gốc Meshy rất loãng — áo choàng lưng, khăn, dải
   * vải, tóc dài, hông/đùi mang weight tay (Shoulder/Arm/ForeArm/
   * Hand) tới 0,66. Khi bake T-pose xoay tay 55° (A-pose → ngang),
   * các weights đó kéo 1.431 verts thân/tóc lệch 20–263 mm (p50
   * 86 mm); áo choàng lưng 78% verts arm-dom, lệch p90 251 mm,
   * max 392 mm. Fix ngón (R3) không chạm được nhóm này.
   *
   * VÌ SAO PHẢI DÙNG BFS (không dùng khoảng cách Euclid):
   *   - Quy tắc "cách chuỗi tay >X mm → gỡ" gỡ nhầm thịt tay thật:
   *     tay áo rộng cũng cách chuỗi 100–300 mm (arm-dom p10=83,
   *     p50=155 mm; chỉ 61 split-verts trong 60 mm của chuỗi).
   *   - Nhưng liên thông BỀ MẶT tách được: áo choàng/khăn nối với
   *     thân qua ngực/lưng (đường ngắn trên mesh), ống tay áo nối
   *     trực tiếp với tay. BFS hop-count từ hạt giống ARM/TORSO
   *     cho ranh giới đúng khớp vai/nách (đã kiểm bằng render
   *     vertex-color trên file T-pose mẫu — xem FIX-NOTES-LAN2.md).
   *
   * QUY TẮC C (gỡ influence xương tay của 1 vert):
   *   C1  — dominant KHÔNG phải xương tay/ngón → mọi influence tay
   *         là stray (thân/chân/vải/tóc không bao giờ theo tay).
   *   C-BFS — dominant LÀ xương tay NHƯNG nhãn BFS = TORSO (áo
   *         choàng, khăn, dải vải, tóc — nối với thân, không phải
   *         ống tay áo) → mọi influence tay là stray.
   *   Giữ nguyên: verts dominant là xương ngón (thuộc về fix ngón);
   *   verts arm-dom + nhãn ARM (thịt tay/ống tay áo thật); verts
   *   không gán nhãn (mảnh mesh rời, không có hạt giống) — an toàn.
   * Đo trên VỊ TRÍ REST (geometry, chưa bake) + chuỗi tay nghỉ
   * chụp TRƯỚC khi xoay; donor gán lại cũng đo trên vị trí rest
   * (KHÔNG dùng preview: vị trí preview của verts bị tay kéo đã
   * dời về phía tay, donor gần nhất theo preview có thể là tay).
   *
   * NHÃN ĐƯỢC ĐÓNG BĂNG (quan trọng): nhãn BFS phải tính MỘT LẦN
   * từ weights GỐC (sau fix ngón, trước fix tay) rồi dùng chung
   * cho cả fix lẫn đo-sau. Tính lại nhãn từ weights ĐÃ SỬA là
   * vòng tròn: verts vừa bị gỡ thành hạt TORSO mới, kéo theo 265
   * verts ống tay áo (dominant Arm 0,67–0,89, y 0,82–1,06 m — tay
   * áo thật, nhãn gốc ARM) lật sang TORSO; lặp lại sẽ ăn mòn dần
   * cả tay áo tới tận hạt giống. Nhãn gốc đã kiểm bằng render
   * vertex-color là đúng giải phẫu (xem FIX-NOTES-LAN2.md) nên
   * nó là chuẩn — applyV2FunToClone tính nhãn một lần rồi truyền
   * vào cả hai hàm qua tham số `labeled`. */

  /* Chụp vị trí world các khớp tay Ở TƯ THẾ NGHỈ (trước mọi xoay),
     dùng làm chuỗi tay cho hạt giống BFS. PHẢI chụp TRƯỚC
     applyTPose/normalizeWrists/straightenFingers — sau khi xoay,
     chuỗi tay đã ở tư thế mới, hạt giống sẽ sai. */
  function captureArmChain(THREE, bones) {
    var out = {};
    if (!THREE) return out;
    ['Left', 'Right'].forEach(function (side) {
      var pts = [];
      ['Shoulder', 'Arm', 'ForeArm', 'Hand'].forEach(function (n) {
        var b = bones[side + n];
        if (!b) return;
        var v = new THREE.Vector3();
        b.getWorldPosition(v);
        pts.push(v);
      });
      if (pts.length === 4) out[side] = pts;
    });
    return out;
  }
  function armChainSegmentsFromCaptured(chain) {
    var segs = [];
    ['Left', 'Right'].forEach(function (side) {
      var pts = chain[side];
      if (!pts) return;
      for (var i = 0; i < pts.length - 1; i++) segs.push([pts[i], pts[i + 1]]);
    });
    return segs;
  }

  /* Phân vùng ARM / TORSO bằng BFS đa nguồn trên đồ thị mesh:
     - Hạt ARM: verts có dominant là xương tay VÀ cách chuỗi tay
       (nghỉ) ≤ armSeedDistMm (60 mm) — chắc chắn là thịt tay/ống
       tay áo.
     - Hạt TORSO: verts có dominant KHÔNG phải xương tay/ngón —
       chắc chắn là thân/chân/vải/tóc.
     - Các verts còn lại nhận nhãn của hạt GẦN NHẤT theo số bước
       trên bề mặt mesh. Hòa (cùng khoảng cách): ưu tiên ARM —
       hạt ARM được xếp trước trong hàng đợi, BFS giữ nhãn của
       nguồn tới trước (giữ nguyên hành vi cũ ở vùng nách/vai).
     Nhãn gắn theo VỊ TRÍ (verts trùng vị trí chia sẻ 1 node) vì
     FBX tách đỉnh theo tam giác còn GLB giữ index. Trả về
     Map mesh -> {labels: Int8Array theo split-vert (0=chưa gán,
     1=ARM, 2=TORSO)} + stats. */
  function labelArmVsTorso(THREE, clone, restArmChain) {
    var out = new Map();
    var stats = { meshes: 0, nodes: 0, armSeeds: 0, torsoSeeds: 0, armLabeled: 0, torsoLabeled: 0 };
    if (!THREE || !restArmChain) return { labels: out, stats: stats };
    var segs = armChainSegmentsFromCaptured(restArmChain);
    if (!segs.length) return { labels: out, stats: stats };
    clone.updateMatrixWorld(true);
    clone.traverse(function (o) {
      if (!o.isSkinnedMesh || !o.skeleton || !o.geometry) return;
      var pos = o.geometry.attributes.position;
      var sw = o.geometry.attributes.skinWeight;
      var si = o.geometry.attributes.skinIndex;
      if (!pos || !sw || !si) return;
      var skelBones = o.skeleton.bones || [];
      var n = pos.count;
      /* dominant từng split-vert */
      var dom = new Array(n);
      for (var i = 0; i < n; i++) {
        var bestW = 0, bestBn = null;
        for (var k = 0; k < 4; k++) {
          var w = skinW(sw, i, k);
          if (!(w > 0)) continue;
          var b = skelBones[skinI(si, i, k)];
          if (!b) continue;
          var bn = bare(b.name);
          if (w > bestW) { bestW = w; bestBn = bn; }
        }
        dom[i] = bestBn;
      }
      /* hàn node theo vị trí (toFixed(5) ≈ 0,01 mm) */
      var nodeOf = new Array(n);
      var nodePos = [];
      var nodeMap = {};
      for (var j = 0; j < n; j++) {
        var key = pos.getX(j).toFixed(5) + ',' + pos.getY(j).toFixed(5) + ',' + pos.getZ(j).toFixed(5);
        var nd = nodeMap[key];
        if (nd === undefined) {
          nd = nodePos.length;
          nodeMap[key] = nd;
          nodePos.push([pos.getX(j), pos.getY(j), pos.getZ(j)]);
        }
        nodeOf[j] = nd;
      }
      var U = nodePos.length;
      /* dominant từng node = influence lớn nhất trong các split-vert
         cùng vị trí */
      var nodeDom = new Array(U), nodeDomW = new Array(U);
      for (var u0 = 0; u0 < U; u0++) nodeDomW[u0] = 0;
      for (var m = 0; m < n; m++) {
        var nn = nodeOf[m];
        if (!dom[m]) continue;
        var w2 = 0;
        for (var k2 = 0; k2 < 4; k2++) {
          var b2 = skelBones[skinI(si, m, k2)];
          if (b2 && bare(b2.name) === dom[m]) w2 = Math.max(w2, skinW(sw, m, k2));
        }
        if (w2 > nodeDomW[nn]) { nodeDomW[nn] = w2; nodeDom[nn] = dom[m]; }
      }
      /* kề từ tam giác (index nếu có, không thì 3 đỉnh liên tiếp) */
      var adj = [];
      for (var a0 = 0; a0 < U; a0++) adj.push([]);
      var idx = o.geometry.index;
      var triCount = idx ? idx.count / 3 : n / 3;
      function link(a, b) { if (a !== b) { adj[a].push(b); adj[b].push(a); } }
      for (var t = 0; t < triCount; t++) {
        var ia, ib, ic;
        if (idx) { ia = nodeOf[idx.array[t * 3]]; ib = nodeOf[idx.array[t * 3 + 1]]; ic = nodeOf[idx.array[t * 3 + 2]]; }
        else { ia = nodeOf[t * 3]; ib = nodeOf[t * 3 + 1]; ic = nodeOf[t * 3 + 2]; }
        link(ia, ib); link(ib, ic); link(ic, ia);
      }
      /* hạt giống */
      var label = new Array(U), dist = new Array(U);
      for (var s0 = 0; s0 < U; s0++) { label[s0] = 0; dist[s0] = Infinity; }
      var p = new THREE.Vector3();
      var seeds = [];
      for (var s = 0; s < U; s++) {
        var dbn = nodeDom[s];
        if (!dbn) continue;
        if (isArmChainName(dbn)) {
          p.set(nodePos[s][0], nodePos[s][1], nodePos[s][2]);
          var dmin = Infinity;
          for (var sg = 0; sg < segs.length; sg++) {
            var d = segDist(THREE, p, segs[sg][0], segs[sg][1]);
            if (d < dmin) dmin = d;
          }
          if (dmin * 1000 <= TARGETS.armSeedDistMm) {
            label[s] = 1; dist[s] = 0; seeds.push(s); stats.armSeeds++;
          }
        } else if (!isFingerName(dbn)) {
          label[s] = 2; dist[s] = 0; seeds.push(s); stats.torsoSeeds++;
        }
      }
      /* BFS đa nguồn: hạt ARM xếp trước để hòa → ARM. */
      var armQ = [], torsoQ = [];
      seeds.forEach(function (q) { if (label[q] === 1) armQ.push(q); else torsoQ.push(q); });
      var queue = armQ.concat(torsoQ);
      var head = 0;
      while (head < queue.length) {
        var cur = queue[head++];
        var nb = adj[cur];
        for (var e = 0; e < nb.length; e++) {
          var mm = nb[e];
          if (dist[mm] === Infinity) {
            dist[mm] = dist[cur] + 1;
            label[mm] = label[cur];
            queue.push(mm);
          }
        }
      }
      var labels = new Int8Array(n);
      for (var v = 0; v < n; v++) labels[v] = label[nodeOf[v]] || 0;
      var armL = 0, torsoL = 0;
      for (var u = 0; u < U; u++) {
        if (label[u] === 1) armL++;
        else if (label[u] === 2) torsoL++;
      }
      stats.nodes += U; stats.armLabeled += armL; stats.torsoLabeled += torsoL; stats.meshes++;
      out.set(o, { labels: labels });
    });
    return { labels: out, stats: stats };
  }

  /* Gỡ weight xương tay khỏi verts thân/vải/tóc (quy tắc C, xem
     chú thích khối). Chạy SAU fixStrayFingerWeights (dominant đã
     ổn định sau khi gỡ ngón), TRƯỚC bake. Lặp tối đa 4 vòng như
     fix ngón (gỡ xong dominant đổi → kiểm lại). Orphan gán lại
     theo donor gần nhất KHÔNG có weight tay/ngón, đo trên VỊ TRÍ
     REST (geometry). Tham số `labeled` (tùy chọn): nhãn BFS đã
     tính sẵn — applyV2FunToClone luôn truyền nhãn đóng băng (xem
     chú thích khối); không truyền thì tự tính từ weights hiện tại. */
  function fixStrayArmWeights(clone, opts, restArmChain, labeled) {
    opts = opts || {};
    var THREE = getTHREE();
    var report = { distMm: TARGETS.armSeedDistMm, perRule: { C1: 0, CBFS: 0 }, totalFixed: 0, orphanVerts: 0, reassigned: 0, unresolvedOrphans: 0, maxDonorDistMm: 0, labeledTorso: 0, labeledArm: 0 };
    if (!THREE) { report.error = 'Thiếu THREE.'; return report; }
    clone.updateMatrixWorld(true);
    if (!labeled) labeled = labelArmVsTorso(THREE, clone, restArmChain);
    report.labeledTorso = labeled.stats.torsoLabeled;
    report.labeledArm = labeled.stats.armLabeled;
    var orphanList = [];
    clone.traverse(function (o) {
      if (!o.isSkinnedMesh || !o.skeleton || !o.geometry) return;
      var pos = o.geometry.attributes.position;
      var sw = o.geometry.attributes.skinWeight;
      var si = o.geometry.attributes.skinIndex;
      if (!pos || !sw || !si) return;
      var skelBones = o.skeleton.bones || [];
      var entry = labeled.labels.get(o);
      var labels = entry ? entry.labels : null;
      for (var i = 0; i < pos.count; i++) {
        var changed = false;
        for (var round = 0; round < 4; round++) {
          var bestW = 0, bestBn = null;
          for (var k = 0; k < 4; k++) {
            var w = skinW(sw, i, k);
            if (!(w > 0)) continue;
            var b = skelBones[skinI(si, i, k)];
            if (!b) continue;
            var bn = bare(b.name);
            if (w > bestW) { bestW = w; bestBn = bn; }
          }
          if (!bestBn || isFingerName(bestBn)) break; /* tay thật: không đụng */
          var rule = null;
          if (!isArmChainName(bestBn)) rule = 'C1';
          else if (labels && labels[i] === 2) rule = 'CBFS';
          if (!rule) break;
          var removed = false;
          for (var k2 = 0; k2 < 4; k2++) {
            var w2 = skinW(sw, i, k2);
            if (!(w2 > 0)) continue;
            var b2 = skelBones[skinI(si, i, k2)];
            if (b2 && isArmChainBone(b2)) {
              report.perRule[rule]++;
              report.totalFixed++;
              setSkinW(sw, i, k2, 0);
              changed = true;
              removed = true;
            }
          }
          if (!removed) break;
          var s2 = 0;
          for (var j2 = 0; j2 < 4; j2++) s2 += skinW(sw, i, j2);
          if (s2 > 1e-6) {
            for (var m2 = 0; m2 < 4; m2++) setSkinW(sw, i, m2, skinW(sw, i, m2) / s2);
          } else break;
        }
        if (!changed) continue;
        var sum = 0;
        for (var j = 0; j < 4; j++) sum += skinW(sw, i, j);
        if (sum > 1e-6) {
          for (var m = 0; m < 4; m++) setSkinW(sw, i, m, skinW(sw, i, m) / sum);
        } else {
          report.orphanVerts++;
          orphanList.push({ mesh: o, index: i, localPos: new THREE.Vector3().fromBufferAttribute(pos, i) });
        }
      }
      sw.needsUpdate = true;
    });
    /* Donor: verts cùng mesh KHÔNG có influence tay/ngón, gần nhất
       theo vị trí REST. */
    if (orphanList.length) {
      var donors = [];
      clone.traverse(function (o) {
        if (!o.isSkinnedMesh || !o.skeleton || !o.geometry) return;
        var pos = o.geometry.attributes.position;
        var sw = o.geometry.attributes.skinWeight;
        var si = o.geometry.attributes.skinIndex;
        if (!pos || !sw || !si) return;
        var skelBones = o.skeleton.bones || [];
        for (var i = 0; i < pos.count; i++) {
          var hasArm = false, hasFinger = false, sum = 0;
          for (var k = 0; k < 4; k++) {
            var w = skinW(sw, i, k);
            if (!(w > 0)) continue;
            sum += w;
            var b = skelBones[skinI(si, i, k)];
            if (!b) continue;
            if (isArmChainBone(b)) hasArm = true;
            if (isFingerBone(b)) hasFinger = true;
          }
          if (sum > 1e-6 && !hasArm && !hasFinger) {
            donors.push({ mesh: o, index: i, localPos: new THREE.Vector3().fromBufferAttribute(pos, i) });
          }
        }
      });
      orphanList.forEach(function (orph) {
        var best = null, bestD = Infinity;
        donors.forEach(function (d) {
          if (d.mesh !== orph.mesh) return;
          var dd = d.localPos.distanceTo(orph.localPos);
          if (dd < bestD) { bestD = dd; best = d; }
        });
        if (!best) return;
        var dsw = best.mesh.geometry.attributes.skinWeight;
        var dsi = best.mesh.geometry.attributes.skinIndex;
        var osw = orph.mesh.geometry.attributes.skinWeight;
        var osi = orph.mesh.geometry.attributes.skinIndex;
        for (var k = 0; k < 4; k++) {
          setSkinW(osw, orph.index, k, skinW(dsw, best.index, k));
          osi.array[orph.index * 4 + k] = skinI(dsi, best.index, k);
        }
        osw.needsUpdate = true;
        osi.needsUpdate = true;
        report.reassigned++;
        var distMm = bestD * 1000;
        if (distMm > report.maxDonorDistMm) report.maxDonorDistMm = +distMm.toFixed(1);
      });
    }
    report.unresolvedOrphans = report.orphanVerts - report.reassigned;
    report.pass = report.unresolvedOrphans === 0;
    return report;
  }

  /* Đếm influence xương tay stray còn lại (sau fix phải = 0):
     cùng định nghĩa với fixStrayArmWeights (C1 + C-BFS).
     Tham số `labeled` (tùy chọn): nhãn BFS đóng băng từ trước
     fix — bắt buộc dùng cùng nhãn với lúc fix (xem chú thích
     khối R3-C); tính lại từ weights đã sửa sẽ đếm nhầm tay áo. */
  function measureStrayArmWeights(clone, restArmChain, labeled) {
    var THREE = getTHREE();
    var out = { totalStray: 0, totalDominantStray: 0, perRule: { C1: 0, CBFS: 0 }, perBone: {} };
    if (!THREE) return out;
    clone.updateMatrixWorld(true);
    if (!labeled) labeled = labelArmVsTorso(THREE, clone, restArmChain);
    clone.traverse(function (o) {
      if (!o.isSkinnedMesh || !o.skeleton || !o.geometry) return;
      var pos = o.geometry.attributes.position;
      var sw = o.geometry.attributes.skinWeight;
      var si = o.geometry.attributes.skinIndex;
      if (!pos || !sw || !si) return;
      var skelBones = o.skeleton.bones || [];
      var entry = labeled.labels.get(o);
      var labels = entry ? entry.labels : null;
      for (var i = 0; i < pos.count; i++) {
        var bestW = 0, bestBn = null;
        for (var k = 0; k < 4; k++) {
          var w = skinW(sw, i, k);
          if (!(w > 0)) continue;
          var b = skelBones[skinI(si, i, k)];
          if (!b) continue;
          var bn = bare(b.name);
          if (w > bestW) { bestW = w; bestBn = bn; }
        }
        if (!bestBn || isFingerName(bestBn)) continue;
        var rule = null;
        if (!isArmChainName(bestBn)) rule = 'C1';
        else if (labels && labels[i] === 2) rule = 'CBFS';
        if (!rule) continue;
        for (var k2 = 0; k2 < 4; k2++) {
          var w2 = skinW(sw, i, k2);
          if (!(w2 > 0)) continue;
          var b2 = skelBones[skinI(si, i, k2)];
          if (b2 && isArmChainBone(b2)) {
            out.totalStray++;
            out.perRule[rule]++;
            var bn2 = bare(b2.name);
            out.perBone[bn2] = (out.perBone[bn2] || 0) + 1;
          }
        }
        if (isArmChainName(bestBn)) out.totalDominantStray++;
      }
    });
    return out;
  }

  /* ============ R5 — T-POSE (tùy chọn, mặc định TẮT) ============ */
  function applyTPose(clone, opts) {
    opts = opts || {};
    var THREE = getTHREE();
    var targetArm = (opts.tposeArmDeg !== undefined) ? opts.tposeArmDeg : TARGETS.tposeArmDeg;
    var targetElbow = (opts.tposeElbowDeg !== undefined) ? opts.tposeElbowDeg : TARGETS.tposeElbowDeg;
    var report = { targetArmDeg: targetArm, targetElbowDeg: targetElbow, sides: {} };
    if (!THREE) { report.error = 'Thiếu THREE.'; return report; }
    clone.updateMatrixWorld(true);
    var bones = collectBones(clone);
    ['Left', 'Right'].forEach(function (side) {
      var arm = bones[side + 'Arm'], fore = bones[side + 'ForeArm'], hand = bones[side + 'Hand'];
      if (!arm || !fore) { report.sides[side] = { error: 'Thiếu Arm/ForeArm.' }; return; }
      var before = measureArms(THREE, bones)[side];
      /* 1. Xoay cánh tay ra ngang: hướng mục tiêu = nằm ngang, ra
         ngoài (dấu x theo phía tay), giữ thành phần tiến/lùi (z)
         của hướng tay gốc. */
      var ap = new THREE.Vector3(), fp = new THREE.Vector3();
      arm.getWorldPosition(ap); fore.getWorldPosition(fp);
      var dArm = fp.clone().sub(ap);
      if (dArm.length() < 1e-9) { report.sides[side] = { error: 'Arm dài 0.' }; return; }
      dArm.normalize();
      var sideSign = dArm.x >= 0 ? 1 : -1;
      var target = new THREE.Vector3(sideSign, 0, dArm.z).normalize();
      var ang = angleBetween(dArm, target);
      if (ang > 0.01) rotateBoneToward(THREE, clone, arm, dArm, target, ang);
      /* 2. Duỗi khuỷu về targetElbow (giữ lại ~5° gập tự nhiên). */
      var fp2 = new THREE.Vector3(), hp2 = new THREE.Vector3(), ap2 = new THREE.Vector3();
      arm.getWorldPosition(ap2); fore.getWorldPosition(fp2);
      var dArm2 = fp2.clone().sub(ap2).normalize();
      var dFore = null, elbow = null;
      if (hand) {
        hand.getWorldPosition(hp2);
        dFore = hp2.clone().sub(fp2);
        if (dFore.length() > 1e-9) {
          dFore.normalize();
          elbow = angleBetween(dArm2, dFore);
          var step = Math.max(0, elbow - targetElbow);
          if (step > 0.01) rotateBoneToward(THREE, clone, fore, dFore, dArm2, step);
        }
      }
      clone.updateMatrixWorld(true);
      var after = measureArms(THREE, bones)[side];
      report.sides[side] = {
        before: before, after: after,
        armRotatedDeg: +ang.toFixed(2),
        elbowStraightenedDeg: elbow !== null ? +(Math.max(0, elbow - targetElbow).toFixed(2)) : null
      };
    });
    report.pass = ['Left', 'Right'].every(function (s) {
      var r = report.sides[s];
      return r && r.after && Math.abs(r.after.armFromDownDeg - targetArm) <= 3 &&
        (r.after.elbowBendDeg === null || Math.abs(r.after.elbowBendDeg - targetElbow) <= 3);
    });
    return report;
  }

  /* ============ BAKE — nướng tư thế mới vào geometry ============ */
  /* Chiều cao ĐỨNG của geometry skinned (bbox Y local) — dùng để tự
     kiểm bake (xem applyV2FunToClone): bake đúng thì cao sau bake ≈
     cao trước bake (A-pose tỉ lệ ≈1,0; T-pose ≈0,996 vì tay ra ngang
     làm giáp vai nhích); bake teo ×0,95 (D2) hay nát T-pose (D4) đều
     lộ ở đây. Đo LOCAL (không nhân matrixWorld) để so sánh được giữa
     Node (scale 1) và trình duyệt (scale root đã trung hòa). */
  function measureGeometryHeight(root) {
    var minY = Infinity, maxY = -Infinity, found = false;
    root.traverse(function (o) {
      if (!o.isSkinnedMesh || !o.geometry) return;
      var pos = o.geometry.attributes.position;
      if (!pos) return;
      for (var i = 0; i < pos.count; i++) {
        var y = pos.getY(i);
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        found = true;
      }
    });
    if (!found) return { minY: 0, maxY: 0, height: 0 };
    return { minY: minY, maxY: maxY, height: maxY - minY };
  }
  /* Vị trí LOCAL sau bake, tính TRƯỚC khi sửa weights (chỉ đọc,
     không đụng geometry): đúng công thức SkinnedMesh.boneTransform
     mà bakePoseIntoGeometry dùng. Trả Map mesh -> Float32Array.
     Dùng để đo/sửa stray trên cùng tư thế với chuỗi xương đã xoay
     (xem ghi chú pipeline ở đầu file). */
  function previewBakedPositions(clone) {
    var THREE = getTHREE();
    var out = new Map();
    if (!THREE) return out;
    clone.updateMatrixWorld(true);
    clone.traverse(function (o) {
      if (!o.isSkinnedMesh || !o.skeleton || !o.geometry) return;
      var pos = o.geometry.attributes.position;
      if (!pos) return;
      var arr = new Float32Array(pos.array.length);
      var v = new THREE.Vector3();
      for (var i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        o.boneTransform(i, v);
        arr[i * 3] = v.x; arr[i * 3 + 1] = v.y; arr[i * 3 + 2] = v.z;
      }
      out.set(o, arr);
    });
    return out;
  }

  function bakePoseIntoGeometry(clone) {
    var THREE = getTHREE();
    var report = { meshes: 0, verts: 0, maxIdentityDrift: 0, maxIdentityDriftVert: -1 };
    if (!THREE) { report.error = 'Thiếu THREE.'; return report; }
    clone.updateMatrixWorld(true);
    clone.traverse(function (o) {
      if (!o.isSkinnedMesh || !o.skeleton || !o.geometry) return;
      var geo = o.geometry;
      var pos = geo.attributes.position, nor = geo.attributes.normal;
      var sw = geo.attributes.skinWeight, si = geo.attributes.skinIndex;
      if (!pos || !sw || !si) return;
      var skel = o.skeleton;
      var bones = skel.bones || [];
      var inverses = skel.boneInverses || [];
      /* Ma trận skinning từng xương (bind-space): M = bindMatrix⁻¹
         · boneWorld · IBM · bindMatrix. Dùng đúng công thức mà
         SkinnedMesh.boneTransform dùng cho positions. */
      var bindM = o.bindMatrix || new THREE.Matrix4();
      var bindInv = o.bindMatrixInverse || new THREE.Matrix4().copy(bindM).invert();
      var boneMats = [], boneNorms = [];
      for (var bi = 0; bi < bones.length; bi++) {
        var m = new THREE.Matrix4().copy(bindInv)
          .multiply(bones[bi].matrixWorld)
          .multiply(inverses[bi] || new THREE.Matrix4())
          .multiply(bindM);
        boneMats.push(m);
        boneNorms.push(new THREE.Matrix3().getNormalMatrix(m));
      }
      var v = new THREE.Vector3();
      var newPos = new Float32Array(pos.array.length);
      for (var i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        o.boneTransform(i, v);
        newPos[i * 3] = v.x; newPos[i * 3 + 1] = v.y; newPos[i * 3 + 2] = v.z;
      }
      pos.array.set(newPos);
      pos.needsUpdate = true;
      if (nor) {
        var n = new THREE.Vector3(), acc = new THREE.Vector3();
        var newNor = new Float32Array(nor.array.length);
        for (var j = 0; j < nor.count; j++) {
          n.fromBufferAttribute(nor, j);
          acc.set(0, 0, 0);
          for (var k = 0; k < 4; k++) {
            var w = skinW(sw, j, k);
            if (!(w > 0)) continue;
            var bIdx = skinI(si, j, k);
            if (!boneNorms[bIdx]) continue;
            acc.addScaledVector(new THREE.Vector3().copy(n).applyMatrix3(boneNorms[bIdx]), w);
          }
          if (acc.lengthSq() < 1e-12) acc.copy(n);
          acc.normalize();
          newNor[j * 3] = acc.x; newNor[j * 3 + 1] = acc.y; newNor[j * 3 + 2] = acc.z;
        }
        nor.array.set(newNor);
        nor.needsUpdate = true;
      }
      /* Rebind với IBM mới = inverse(boneWorld mới): ở tư thế nghỉ
         mới, boneWorld · IBM = I nên mesh giữ đúng hình đã bake.
         new THREE.Skeleton(bones) tự gọi calculateInverses() từ
         matrixWorld hiện tại; bind giữ nguyên bindMatrix cũ. */
      var newSkel = new THREE.Skeleton(bones.slice());
      o.bind(newSkel, o.bindMatrix ? o.bindMatrix.clone() : o.matrixWorld.clone());
      report.meshes++;
      report.verts += pos.count;
      /* Tự kiểm: sau rebind, boneTransform phải ≈ identity (mesh
         không bị skinning kéo lệch thêm). Đo mẫu tối đa 200 verts. */
      var step = Math.max(1, Math.floor(pos.count / 200));
      for (var sIdx = 0; sIdx < pos.count; sIdx += step) {
        var tv = new THREE.Vector3().fromBufferAttribute(pos, sIdx);
        var orig = tv.clone();
        o.boneTransform(sIdx, tv);
        var drift = tv.distanceTo(orig);
        if (drift > report.maxIdentityDrift) {
          report.maxIdentityDrift = drift;
          report.maxIdentityDriftVert = sIdx;
        }
      }
    });
    clone.updateMatrixWorld(true);
    report.maxIdentityDrift = +report.maxIdentityDrift.toExponential(2);
    report.pass = report.meshes > 0 && report.maxIdentityDrift < 1e-4;
    return report;
  }

  /* ============ PIPELINE ĐẦY ĐỦ (gọi sau MeshyBoneMap.applyToClone) ============ */
  function applyV2FunToClone(clone, opts) {
    opts = opts || {};
    var report = {
      options: { tpose: !!opts.tpose, bareNames: !!opts.bareNames },
      measureBefore: null, strayFix: null, strayAfterFix: null,
      strayArmFix: null, strayArmAfterFix: null, tpose: null,
      wrists: null, fingers: null, bake: null, measureAfter: null,
      rootScale: null, bakeHeightCheck: null
    };
    /* D2/D4 (sửa 2026-12-09, VERIFY.md): studio chuẩn hóa model import
       về cao 2,0 m bằng scale root 2,0/1,9 = 1,0526; three r128 ở
       attached mode tự tính bindMatrixInverse = inverse(matrixWorld)
       ≈ 0,95 nên MỘT lần bake teo geometry ×0,95 (chạy 2 lần → 0,9025;
       T-pose xoay kép 55°×2 → nát). Trung hòa scale root về 1 TRƯỚC
       pipeline để bake chạy đúng ×1,0 như script Node (scale 1), rồi
       KHÔI PHỤC scale sau bake để file xuất vẫn cao 2,00 m như đường
       Mixamo (FBXBinary.write bake matrixWorld vào verts/xương nên tỉ
       lệ mesh–xương giữ nguyên). Chỉ trung hòa scale thì CHƯA đủ:
       IBMs có thể đã tính ở trạng thái scale cũ (applyToClone tổng
       hợp Neck → new Skeleton → calculateInverses từ matrixWorld
       đang scale) nên phải tính lại IBMs ở scale 1 (xem dưới). Scale
       1 thì toàn bộ là no-op → file mẫu Node byte-identical. */
    var savedScale = clone.scale ? clone.scale.clone() : null;
    var rootScaleNeutralized = false;
    if (savedScale && (savedScale.x !== 1 || savedScale.y !== 1 || savedScale.z !== 1)) {
      clone.scale.set(1, 1, 1);
      clone.updateMatrixWorld(true);
      rootScaleNeutralized = true;
    }
    report.rootScale = {
      before: savedScale ? [+savedScale.x.toFixed(6), +savedScale.y.toFixed(6), +savedScale.z.toFixed(6)] : null,
      neutralized: rootScaleNeutralized
    };
    if (rootScaleNeutralized) {
      /* IBMs có thể đã tính ở trạng thái scale cũ: applyToClone tổng
         hợp Neck bằng `new THREE.Skeleton(bones)` → calculateInverses()
         từ matrixWorld đang scale 1,0526 → mọi IBM mang hệ số 0,95;
         boneTransform trong bake/preview sau đó teo ×0,95 dù scale
         root đã về 1 (đã chứng minh bằng probe: chỉ trung hòa scale
         mà không tính lại IBMs thì bake vẫn ra 1,805 m). Tính lại IBMs
         ở scale 1 để bake/preview đúng ×1,0. Không đụng khi scale vốn
         đã là 1 (IBMs đã đúng). */
      clone.traverse(function (o) {
        if (o.isSkinnedMesh && o.skeleton && typeof o.skeleton.calculateInverses === 'function') {
          o.skeleton.calculateInverses();
        }
      });
    }
    var heightBefore = measureGeometryHeight(clone);
    report.measureBefore = measureHands(clone);
    /* R3-C: chụp chuỗi tay nghỉ TRƯỚC mọi xoay (applyTPose xoay tay
       55°) — dùng làm hạt giống BFS trong fixStrayArmWeights. */
    var restArmChain = captureArmChain(getTHREE(), collectBones(clone));
    if (opts.tpose) report.tpose = applyTPose(clone, opts);
    report.wrists = normalizeWrists(clone, opts);
    report.fingers = straightenFingers(clone, opts);
    /* Sửa stray trên VỊ TRÍ XEM TRƯỚC sau bake (xem ghi chú
       pipeline ở đầu file): verts và chuỗi đo cùng tư thế mới.
       strayAfterFix đo trên cùng preview (weights đã sửa) — phải
       = 0. Đo stray ở measureAfter (geometry thật sau bake) là
       kiểm dư: bake dùng weights đã sửa nên kết quả phải khớp
       preview (chênh lệch chỉ do verts bị sửa weights đổi vị trí
       bake so với preview — nhỏ, xem IMPL-NOTES). */
    var preview = previewBakedPositions(clone);
    report.strayFix = fixStrayFingerWeights(clone, opts, preview);
    report.strayAfterFix = measureStrayWeights(clone, preview);
    /* R3-C (vòng chẩn đoán lần 2): gỡ weight tay khỏi thân/vải/tóc —
       đo trên vị trí REST (geometry chưa bake) + chuỗi tay nghỉ đã
       chụp ở trên. Chạy sau fix ngón, trước bake. Nhãn BFS tính MỘT
       LẦN từ weights hiện tại (sau fix ngón, trước fix tay) rồi
       ĐÓNG BĂNG dùng chung cho fix + đo-sau (xem chú thích R3-C). */
    var armLabels = labelArmVsTorso(getTHREE(), clone, restArmChain);
    report.strayArmFix = fixStrayArmWeights(clone, opts, restArmChain, armLabels);
    report.strayArmAfterFix = measureStrayArmWeights(clone, restArmChain, armLabels);
    report.strayArmFix.labelsFrozen = true;
    report.bake = bakePoseIntoGeometry(clone);
    report.measureAfter = measureHands(clone);
    /* Tự kiểm bake bằng geometry (sửa 2026-12-09): PASS cũ chỉ đo
       xương + lệch identity nên KHÔNG phát hiện bake teo đều — tự
       kiểm identity đúng theo cấu tạo sau rebind dù mesh đã teo.
       Đo cao đứng geometry sau bake so với trước bake: A-pose ≈1,0,
       T-pose ≈0,996; teo ×0,95 (D2) hay nát T-pose (D4, ~0,85) đều
       FAIL ở đây. expectedFileHeightM = cao sau bake × scale root
       đã khôi phục (≈2,00 m ở trình duyệt, 1,90 m ở Node). */
    var heightAfter = measureGeometryHeight(clone);
    var ratio = (heightBefore.height > 1e-9) ? heightAfter.height / heightBefore.height : 0;
    var fileScale = (savedScale && isFinite(savedScale.y) && savedScale.y > 0) ? savedScale.y : 1;
    report.bakeHeightCheck = {
      heightBeforeM: +heightBefore.height.toFixed(4),
      heightAfterM: +heightAfter.height.toFixed(4),
      minYBeforeM: +heightBefore.minY.toFixed(4),
      minYAfterM: +heightAfter.minY.toFixed(4),
      ratio: +ratio.toFixed(4),
      expectedFileHeightM: +(heightAfter.height * fileScale).toFixed(4),
      pass: ratio >= 0.98 && ratio <= 1.02 && Math.abs(heightAfter.minY) < 0.02
    };
    /* Khôi phục scale root hiển thị (file xuất cao 2,00 m như Mixamo). */
    if (rootScaleNeutralized && savedScale) {
      clone.scale.copy(savedScale);
      clone.updateMatrixWorld(true);
    }
    report.pass = !!(report.strayFix && report.strayFix.pass &&
      report.strayAfterFix && report.strayAfterFix.totalStray === 0 &&
      report.strayArmFix && report.strayArmFix.pass &&
      report.strayArmAfterFix && report.strayArmAfterFix.totalStray === 0 &&
      report.wrists && report.wrists.pass && report.fingers && report.fingers.pass &&
      report.bake && report.bake.pass &&
      report.bakeHeightCheck && report.bakeHeightCheck.pass &&
      (!report.tpose || report.tpose.pass));
    return report;
  }

  var MeshyV2Fun = {
    TARGETS: TARGETS,
    bare: bare,
    isFingerBone: isFingerBone,
    fingerChains: fingerChains,
    collectBones: collectBones,
    measureHands: measureHands,
    measureStrayWeights: measureStrayWeights,
    fingerChainSegments: fingerChainSegments,
    isStrayInfluence: isStrayInfluence,
    straightenFingers: straightenFingers,
    normalizeWrists: normalizeWrists,
    fixStrayFingerWeights: fixStrayFingerWeights,
    isArmChainBone: isArmChainBone,
    captureArmChain: captureArmChain,
    labelArmVsTorso: labelArmVsTorso,
    fixStrayArmWeights: fixStrayArmWeights,
    measureStrayArmWeights: measureStrayArmWeights,
    applyTPose: applyTPose,
    previewBakedPositions: previewBakedPositions,
    measureGeometryHeight: measureGeometryHeight,
    bakePoseIntoGeometry: bakePoseIntoGeometry,
    applyV2FunToClone: applyV2FunToClone
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = MeshyV2Fun;
  _global.PixiStudio = _global.PixiStudio || {};
  _global.PixiStudio.MeshyV2Fun = MeshyV2Fun;
})();
