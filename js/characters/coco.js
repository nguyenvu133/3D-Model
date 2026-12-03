/* ============================================================
 * characters/coco.js — NHÂN VẬT COCO (Tripo GLB, rig lúc chạy + kiếm)
 * 1 nhân vật hoàn chỉnh dùng trong Studio, theo đúng mẫu Thandieu:
 *   1. Load file tripo_convert_coco.glb (GLTFLoader) từ
 *      models/coco/coco.glb, hoặc chọn file coco.glb / coco-Mixamo.fbx
 *      từ máy (file-picker / drag-drop).
 *   2. Rig lúc chạy bằng Rig 1 Lượt (RigOneClick): align cao 1.8m,
 *      marker đo từ model thật, khung 65 xương Mixamo (bản sao, cho
 *      export) + rig viewport 23 xương + bindSkin trên mesh live.
 *   3. Kiếm procedural gắn vào tay phải (RightHand), vung theo tay.
 *   4. 3 clips procedural (Idle / Run / Attack) qua Anim.validateClip.
 *
 * SỐ LIỆU ĐÃ KIỂM CHỨNG (three r128 GLTFLoader + phân bố đỉnh):
 *   tripo_convert_coco.glb · 34.382 verts · 50.000 tris · 1 mesh ·
 *   0 skin · 0 anim · 1 material + 3 JPEG (basecolor/normal/rm) ·
 *   bbox 0.65r x 1.00c x 0.45s · chân y=0 · NORMAL + TEXCOORD_0 ·
 *   node duy nhất, không transform.
 *   HUMANOID BIPED đã xác minh bằng phân bố đỉnh: đầu y 0.85–1.00H
 *   (rộng 0.31), vai/ngực 0.7–0.8H, tay xa nhất x ±0.326 ở 0.49H
 *   (A-pose, tay xuôi 2 bên), 2 chân riêng, bàn chân y=0 (x -0.07/+0.07).
 *   Marker khớp đo từ model: cằm 0.85 · vai 0.78 · khuỷu 0.63 ·
 *   cổ tay 0.49 · háng 0.52 · gối 0.28 · mắt cá 0.06.
 *   File FBX đã chuyển sẵn (tham chiếu): coco-Mixamo.fbx, mesh-only,
 *   40.989 tris, nhúng texture — xem docs/MIXAMO_EXPORT_FIX.md (Lần 5).
 * ============================================================ */
(function () {
  'use strict';

  const bus = PixiStudio.bus;
  const U = PixiStudio.Utils;
  const stripPre = function (s) { return String(s == null ? '' : s).replace(/^mixamorig:?/i, ''); };

  const REPO_DIR = 'models/coco/';
  const REPO_FILE = REPO_DIR + 'coco.glb';

  /* Marker khớp đo từ model Coco thật (tỉ lệ theo chiều cao H).
     Khác mặc định của RigAutoGen (cằm 0.78 / khuỷu 0.69 / cổ tay 0.68)
     vì Coco là A-pose: tay xuôi, bàn tay ở 0.49H chứ không giơ ngang. */
  const COCO_MARKERS = {
    chin: 0.85, shoulder: 0.78, elbow: 0.63, wrist: 0.49,
    groin: 0.52, knee: 0.28, ankle: 0.06,
    shoulderWidth: 0.13, armX: 0.22, foreX: 0.35, handX: 0.50, hipX: 0.09
  };

  /* 3 clips: id · tên hiển thị · icon · loop · thời lượng */
  const CLIP_DEFS = [
    { id: 'Idle',   name: 'Đứng yên',  icon: 'character', loop: true,  dur: 2.4 },
    { id: 'Run',    name: 'Chạy',      icon: 'character', loop: true,  dur: 0.8 },
    { id: 'Attack', name: 'Chém kiếm', icon: 'swords',    loop: false, dur: 0.9 }
  ];

  const Coco = {
    root: null,            // THREE.Group (GLB scene, đã rig)
    mesh: null,            // mesh gốc (trước khi skin)
    skinnedMesh: null,     // SkinnedMesh sau bindSkin
    skeleton: null,
    rootBone: null,
    boneMap: {},           // canonical → THREE.Bone
    fullName: {},          // canonical → 'mixamorig:Canonical'
    rest: {},              // canonical → { q, p } lúc bind (bind pose)
    boneNames: [],         // tên đầy đủ của 23 bones
    mixer: null,
    actions: {},
    current: null,
    clips: [],             // [{id, name, duration, clip, icon, loop, source}]
    loaded: false,
    fileName: '',
    speed: 1,
    paused: false,
    sword: null,           // THREE.Group kiếm (con của RightHand)
    _hiddenPreview: [],
    _registeredRig: null,
    _rigResult: null,
    _statusT: 0,
    stats: { verts: 0, tris: 0, bones: 0, skinnedBones: 0, height: 0, skinBad: 0, bonesUsed: 0 }
  };

  /* ============================================================
     TRACK HELPERS — theo mẫu anim-auto-gen.js / thandieu.js
     (fitValues chống NaN; qTrack chuyển Quaternion → mảng trước khi fit;
     delta rest-relative vì bone có bind rotation)
     Chú ý dấu góc (bone RAG có rest quaternion identity nên Euler tính
     theo hệ world): tay/chân xuôi -Y → xoay x ÂM = vung về TRƯỚC (+Z),
     xoay x DƯƠNG = vung về SAU; tay trái dang ra = z ÂM, tay phải dang
     ra = z DƯƠNG; thân cúi về trước = x DƯƠNG; gối gập = x DƯƠNG.
     ============================================================ */
  function fitValues(times, values, size) {
    const need = times.length * size;
    const def = function (k) { return (size === 4 && k === 3) ? 1 : 0; };
    let flat = values;
    if (values.length && Array.isArray(values[0])) {
      flat = [];
      values.forEach(function (v) { for (let i = 0; i < size; i++) flat.push(v[i]); });
    }
    flat = Array.prototype.map.call(flat, function (x, i) {
      return (typeof x === 'number' && isFinite(x)) ? x : def(i % size);
    });
    if (flat.length === need) return flat;
    const out = flat.slice(0, need);
    const lastFrame = flat.length >= size ? flat.slice(flat.length - size) : null;
    while (out.length < need) {
      const k = out.length % size;
      out.push(lastFrame ? lastFrame[k] : def(k));
    }
    return out;
  }
  function qTrack(name, times, quats) {
    const arrs = quats.map(function (q) {
      return (q && typeof q.toArray === 'function') ? q.toArray() : q;
    });
    return new THREE.QuaternionKeyframeTrack(name + '.quaternion', times, fitValues(times, arrs, 4));
  }
  function vTrack(name, times, vecs) {
    return new THREE.VectorKeyframeTrack(name + '.position', times, fitValues(times, vecs, 3));
  }
  function times(n, dur) {
    const out = [];
    for (let i = 0; i < n; i++) out.push(dur * i / (n - 1));
    return out;
  }
  function delta(canonical, x, y, z) {
    const r = Coco.rest[canonical];
    if (!r) return new THREE.Quaternion();
    const dq = new THREE.Quaternion().setFromEuler(new THREE.Euler(
      THREE.MathUtils.degToRad(x), THREE.MathUtils.degToRad(y), THREE.MathUtils.degToRad(z)
    ));
    return r.q.clone().multiply(dq);
  }
  function restPos(canonical) {
    const r = Coco.rest[canonical];
    return r ? [r.p.x, r.p.y, r.p.z] : [0, 0, 0];
  }
  function hipsPos(timesArr, dys, dzs) {
    const rp = restPos('Hips');
    return dys.map(function (dy, i) { return [rp[0], rp[1] + dy, rp[2] + (dzs ? dzs[i] : 0)]; });
  }
  function boneTrackName(canonical) {
    return Coco.fullName[canonical] || ('mixamorig:' + canonical);
  }

  /* ============================================================
     LOAD — từ repo (models/coco/coco.glb), từ buffer, hoặc file user chọn
     ============================================================ */
  function makeGLTFLoader() {
    return U.createGLTFLoader(); /* Meshopt + Draco (sửa 2026-12-03) */
  }

  Coco.loadFromUrl = function (url) {
    return new Promise(function (resolve, reject) {
      if (!window.THREE || !THREE.GLTFLoader) { reject(new Error('GLTFLoader chưa load (CDN)')); return; }
      makeGLTFLoader().load(url, resolve, undefined, function (err) {
        reject(new Error('GLB load fail: ' + url + ' — ' + String(err && err.message || err)));
      });
    });
  };

  Coco.loadFromBuffer = function (data, name) {
    return new Promise(function (resolve, reject) {
      if (!window.THREE || !THREE.GLTFLoader) { reject(new Error('GLTFLoader chưa load (CDN)')); return; }
      /* Buffer/ArrayBuffer/Uint8Array — KHÔNG dùng instanceof trần:
         code chạy trong window (jsdom) còn Buffer là của Node realm khác
         nên instanceof sai; dùng ArrayBuffer.isView (xuyên realm được). */
      let ab = data;
      if (data && typeof data === 'object' && !(data instanceof ArrayBuffer) &&
          typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView && ArrayBuffer.isView(data)) {
        ab = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
      }
      if (!ab || typeof ab.byteLength !== 'number') { reject(new Error('loadFromBuffer cần ArrayBuffer/Buffer/Uint8Array')); return; }
      try {
        makeGLTFLoader().parse(ab, '', function (gltf) {
          /* parse xong thì rig + clip ngay (như loadFromRepo) */
          Coco._process(gltf.scene || gltf).then(resolve, reject);
        }, function (err) {
          reject(new Error('GLB parse fail: ' + String(err && err.message || err)));
        });
      } catch (e) { reject(e); }
    });
  };

  Coco.loadFromRepo = function () {
    return Coco.loadFromUrl(REPO_FILE).then(function (gltf) {
      Coco.fileName = 'models/coco/coco.glb (repo)';
      return Coco._process(gltf.scene || gltf);
    });
  };

  Coco.loadFromFiles = function (fileList) {
    const files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return Promise.reject(new Error('Chưa chọn file nào.'));
    const glb = files.find(function (f) { return /\.glb$/i.test(f.name || ''); });
    const fbx = files.find(function (f) { return /\.fbx$/i.test(f.name || ''); });
    const picked = glb || fbx;
    if (!picked) return Promise.reject(new Error('Chọn file coco.glb hoặc coco-Mixamo.fbx.'));
    const read = (U.readFileAsArrayBuffer ? U.readFileAsArrayBuffer(picked)
      : (picked.arrayBuffer ? picked.arrayBuffer() : Promise.reject(new Error('Không đọc được file.'))));
    return read.then(function (ab) {
      /* GLB: loadFromBuffer đã rig + clip xong (trả về kết quả _process).
         FBX: parse xong rồi mới _process — KHÔNG _process 2 lần. */
      if (glb) return Coco.loadFromBuffer(ab, glb.name);
      if (!window.THREE || !THREE.FBXLoader) throw new Error('FBXLoader chưa load (CDN) — chỉ load được .glb lúc này.');
      if (typeof fflate === 'undefined') throw new Error('fflate chưa load (CDN) — chỉ load được .glb lúc này.');
      const obj = new THREE.FBXLoader().parse(ab, '');
      return Coco._process(obj.scene || obj);
    }).then(function (result) {
      Coco.fileName = picked.name + (files.length > 1 ? ' (+ ' + files.length + ' file)' : '');
      return result;
    });
  };

  /* ============================================================
     _process — rig lúc chạy + kiếm + 3 clips + đăng ký
     ============================================================ */
  Coco._process = function (group) {
    if (!group || !group.traverse) return Promise.reject(new Error('Model rỗng — không có scene.'));
    Coco.root = group;
    Coco.loaded = false;

    /* Mesh gốc + stats (trước khi rig) */
    let mesh = null;
    group.traverse(function (o) {
      if (!mesh && (o.isMesh || o.isSkinnedMesh)) mesh = o;
      if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; }
    });
    if (!mesh) return Promise.reject(new Error('Model không có mesh nào — không phải file Coco.'));
    Coco.mesh = mesh;
    const pos = mesh.geometry.attributes.position;
    Coco.stats.verts = pos.count;
    Coco.stats.tris = Math.round((mesh.geometry.index ? mesh.geometry.index.count : pos.count) / 3);
    /* GLTF texture encoding chuẩn hoá (như ModelManager.loadGLBFromBuffer) */
    group.traverse(function (o) {
      if (o.isMesh && o.material && o.material.map) o.material.map.encoding = THREE.sRGBEncoding;
    });

    /* ---------- RIG LÚC CHẠY (Rig 1 Lượt) ---------- */
    if (!PixiStudio.RigOneClick || !PixiStudio.RigOneClick.runOneClick) {
      return Promise.reject(new Error('RigOneClick chưa nạp — tải lại trang rồi thử lại.'));
    }
    return PixiStudio.RigOneClick.runOneClick(group, {
      type: 'humanoid', template: 'mixamo', heightM: 1.8,
      markers: COCO_MARKERS, fingers: false
    }).then(function (res) {
      Coco._rigResult = res;
      if (!res || !res.ok || !res.rig) {
        throw new Error('Rig thất bại: ' + ((res && res.errors && res.errors.join('; ')) || 'không rõ nguyên nhân') +
          ' — thử mở Rig tab → Rig 1 Lượt và xem bước nào lỗi.');
      }
      const rig = res.rig;
      Coco._registeredRig = rig;
      Coco.rootBone = rig.rootBone;
      Coco.skeleton = rig.skeleton || null;
      Coco.mixer = rig.mixer || new THREE.AnimationMixer(Coco.rootBone);

      /* boneMap canonical → Bone + rest snapshot (bind pose lúc rig xong) */
      Coco.boneMap = {};
      Coco.fullName = {};
      Coco.rest = {};
      Coco.boneNames = [];
      Object.keys(rig.bones || {}).forEach(function (canon) {
        const b = rig.bones[canon];
        Coco.boneMap[canon] = b;
        Coco.fullName[canon] = b.name;
        Coco.boneNames.push(b.name);
        Coco.rest[canon] = { q: b.quaternion.clone(), p: b.position.clone() };
      });
      Coco.stats.bones = Coco.boneNames.length;
      Coco.stats.skinnedBones = (Coco.skeleton && Coco.skeleton.bones.length) || 0;

      /* SkinnedMesh sau bindSkin + kiểm tra skin weights */
      let skinned = null;
      group.traverse(function (o) { if (!skinned && o.isSkinnedMesh) skinned = o; });
      Coco.skinnedMesh = skinned;
      if (!skinned) throw new Error('Rig xong nhưng mesh không bind được skin — xem lại QA trong Rig tab.');
      const sw = skinned.geometry.attributes.skinWeight;
      const si = skinned.geometry.attributes.skinIndex;
      let bad = 0; const used = {};
      if (sw) {
        for (let i = 0; i < sw.count; i++) {
          const s = sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i);
          if (!isFinite(s) || Math.abs(s - 1) > 0.01) bad++;
          if (si) { used[si.getX(i)] = 1; used[si.getY(i)] = 1; }
        }
      }
      Coco.stats.skinBad = bad;
      Coco.stats.bonesUsed = Object.keys(used).length;

      /* Chiều cao + chân sau rig (đo từ mesh thật, loại bone visual) */
      try {
        const box = new THREE.Box3();
        group.traverse(function (o) {
          if (o.isMesh && !(o.userData && o.userData.isBoneVisual)) box.expandByObject(o);
        });
        if (!box.isEmpty()) {
          Coco.stats.height = +(box.max.y - box.min.y).toFixed(2);
          Coco.stats.feetY = +box.min.y.toFixed(3);
        }
      } catch (e) { /* đo cao optional */ }

      /* ---------- KIẾM (gắn vào tay phải) ---------- */
      Coco._buildSword();

      /* ---------- 3 CLIPS ---------- */
      const entries = [];
      const addEntry = function (def, clip) {
        if (!clip) return;
        clip.name = def.id;
        const bad = PixiStudio.Anim && PixiStudio.Anim.validateClip ? PixiStudio.Anim.validateClip(clip) : [];
        if (bad.length) {
          console.warn('[Coco] clip lỗi, bỏ qua:', def.id, bad[0]);
          bus.emit('notify', { type: 'warning', title: 'Clip lỗi đã bỏ qua', message: def.id + ': ' + bad[0] });
          return;
        }
        entries.push({ id: def.id, name: def.name, duration: clip.duration, clip: clip, icon: def.icon, loop: def.loop, source: 'generated' });
      };
      CLIP_DEFS.forEach(function (def) {
        if (def.id === 'Idle') addEntry(def, Coco._genIdle());
        else if (def.id === 'Run') addEntry(def, Coco._genRun());
        else if (def.id === 'Attack') addEntry(def, Coco._genAttack());
      });
      Coco.clips = entries;
      Coco.loaded = true;

      bus.emit('coco:loaded', {
        boneCount: Coco.stats.bones, tris: Coco.stats.tris, height: Coco.stats.height,
        clips: entries.map(function (c) { return { id: c.id, duration: c.duration }; })
      });
      bus.emit('notify', {
        type: 'success', title: '⚔️ Coco đã sẵn sàng',
        message: Coco.stats.bones + ' bones · ' + Coco.stats.tris.toLocaleString() + ' tris · cao ' +
          Coco.stats.height + 'm · kiếm tay phải · ' + entries.length + ' clips procedural (Idle/Run/Attack)' +
          (Coco.stats.skinBad ? ' — LƯU Ý: ' + Coco.stats.skinBad + ' đỉnh có skin weight lệch' : '')
      });

      /* AUTO-PREVIEW: thêm vào viewport + phát Idle ngay */
      setTimeout(function () {
        Coco.addToViewport();
        if (PixiStudio.Viewport && PixiStudio.Viewport.orbit) {
          PixiStudio.Viewport.setView('perspective');
          PixiStudio.Viewport.orbit.dTarget.set(0, 1.0, 0);
          PixiStudio.Viewport.orbit.dRadius = 3.6;
          PixiStudio.Viewport.orbit.dTheta = 0.6;
          PixiStudio.Viewport.orbit.dPhi = 1.25;
        }
        if (Coco.clips.find(function (c) { return c.id === 'Idle'; })) Coco.play('Idle');
        else if (Coco.clips.length) Coco.play(Coco.clips[0].id);
        Coco.renderPanel();
      }, 120);

      Coco.renderPanel();
      return { object: group, skeleton: Coco.skeleton, clips: entries, rig: res };
    });
  };

  /* ============================================================
     KIẾM — procedural, gắn vào RightHand (lưỡi + chắn tay + chuôi
     + đầu chuôi). Lưỡi dọc -Y (xuôi xuống theo tay lúc nghỉ) nên vung
     theo tay trong cả 3 clip; không track riêng cho kiếm.
     ============================================================ */
  Coco._buildSword = function () {
    const hand = Coco.boneMap.RightHand;
    if (!hand) {
      console.warn('[Coco] không có xương RightHand — bỏ kiếm.');
      bus.emit('notify', { type: 'warning', title: 'Coco: không gắn được kiếm', message: 'Không tìm thấy xương RightHand trong rig.' });
      return null;
    }
    const steel = new THREE.MeshStandardMaterial({ color: 0xd7dee8, metalness: 0.9, roughness: 0.28 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: 0.85, roughness: 0.35 });
    const gripMat = new THREE.MeshStandardMaterial({ color: 0x2a1a12, metalness: 0.1, roughness: 0.9 });
    const g = new THREE.Group();
    g.name = 'CocoSword';
    const add = function (geo, mat, y) {
      const m = new THREE.Mesh(geo, mat);
      m.position.y = y;
      m.castShadow = true;
      m.frustumCulled = false;
      g.add(m);
      return m;
    };
    add(new THREE.CylinderGeometry(0.016, 0.018, 0.15, 8), gripMat, 0.01);      /* chuôi — tay nắm ở gốc */
    add(new THREE.SphereGeometry(0.024, 10, 8), gold, 0.095);                   /* đầu chuôi */
    add(new THREE.BoxGeometry(0.17, 0.025, 0.045), gold, -0.075);                /* chắn tay */
    add(new THREE.BoxGeometry(0.055, 0.60, 0.012), steel, -0.39);                /* lưỡi */
    const tip = add(new THREE.ConeGeometry(0.028, 0.12, 4), steel, -0.75);      /* mũi kiếm */
    tip.rotation.x = Math.PI;                                                    /* chóp hướng xuống */
    tip.rotation.y = Math.PI / 4;
    hand.add(g);
    Coco.sword = g;
    return g;
  };

  /* ============================================================
     3 CLIP SINH PROCEDURAL — rest-relative, theo mẫu Thandieu
     (Idle thở, Run đung đưa chân/tay, Attack giơ kiếm → chém → thu).
     Dấu góc theo hệ world (bone RAG có rest quaternion identity):
     x ÂM = tay/chân vung về trước, x DƯƠNG = về sau / gối gập / thân cúi.
     ============================================================ */
  Coco._genIdle = function () {
    const dur = 2.4, t = times(5, dur);
    return new THREE.AnimationClip('Idle', dur, [
      qTrack(boneTrackName('Spine'), t, [delta('Spine', 0, 0, 0), delta('Spine', 2, 0, 0), delta('Spine', 0, 0, 0), delta('Spine', -1, 0, 0), delta('Spine', 0, 0, 0)]),
      qTrack(boneTrackName('Chest'), t, [delta('Chest', 0, 0, 0), delta('Chest', 1.5, 0, 0), delta('Chest', 0, 0, 0), delta('Chest', -1, 0, 0), delta('Chest', 0, 0, 0)]),
      qTrack(boneTrackName('Head'), t, [delta('Head', 0, 0, 0), delta('Head', 0, 5, 0), delta('Head', 0, 0, 0), delta('Head', 0, -5, 0), delta('Head', 0, 0, 0)]),
      qTrack(boneTrackName('LeftArm'), t, [delta('LeftArm', 0, 0, 0), delta('LeftArm', 0, 0, -3), delta('LeftArm', 0, 0, 0), delta('LeftArm', 0, 0, 2), delta('LeftArm', 0, 0, 0)]),
      qTrack(boneTrackName('RightArm'), t, [delta('RightArm', 0, 0, 0), delta('RightArm', 0, 0, 3), delta('RightArm', 0, 0, 0), delta('RightArm', 0, 0, -2), delta('RightArm', 0, 0, 0)]),
      qTrack(boneTrackName('RightForeArm'), t, [delta('RightForeArm', 0, 0, 0), delta('RightForeArm', -2, 0, 0), delta('RightForeArm', 0, 0, 0), delta('RightForeArm', 2, 0, 0), delta('RightForeArm', 0, 0, 0)]),
      vTrack(boneTrackName('Hips'), t, hipsPos(t, [0, 0.012, 0, 0.008, 0]))
    ]);
  };

  Coco._genRun = function () {
    const dur = 0.8, t = times(9, dur);
    const legL = [-26, -6, 16, 26, 10, -12, -26, -12, 0];
    const legR = [26, 12, -10, -26, -12, 10, 26, 12, 0];
    const kneeL = [15, 40, 50, 25, 10, 35, 45, 20, 0];
    const kneeR = [10, 35, 45, 20, 0, 15, 40, 50, 25];
    const armL = [20, 8, -14, -20, -8, 14, 20, 8, 0];
    const armR = [-14, -6, 10, 14, 6, -10, -14, -6, 0];
    const bob = [0, 0.02, 0.04, 0.02, 0, 0.02, 0.04, 0.02, 0];
    return new THREE.AnimationClip('Run', dur, [
      vTrack(boneTrackName('Hips'), t, hipsPos(t, bob)),
      qTrack(boneTrackName('Spine'), t, [8, 9, 8, 9, 8, 9, 8, 9, 8].map(function (a) { return delta('Spine', a, 0, 0); })),
      qTrack(boneTrackName('LeftUpLeg'), t, legL.map(function (a) { return delta('LeftUpLeg', a, 0, 0); })),
      qTrack(boneTrackName('RightUpLeg'), t, legR.map(function (a) { return delta('RightUpLeg', a, 0, 0); })),
      qTrack(boneTrackName('LeftLeg'), t, kneeL.map(function (a) { return delta('LeftLeg', a, 0, 0); })),
      qTrack(boneTrackName('RightLeg'), t, kneeR.map(function (a) { return delta('RightLeg', a, 0, 0); })),
      qTrack(boneTrackName('LeftArm'), t, armL.map(function (a) { return delta('LeftArm', a, 0, 0); })),
      qTrack(boneTrackName('RightArm'), t, armR.map(function (a) { return delta('RightArm', a, 0, 0); })),
      qTrack(boneTrackName('RightForeArm'), t, [ -25, -25, -25, -25, -25, -25, -25, -25, -25 ].map(function (a) { return delta('RightForeArm', a, 0, 0); })),
      qTrack(boneTrackName('LeftForeArm'), t, [ -10, -10, -10, -10, -10, -10, -10, -10, -10 ].map(function (a) { return delta('LeftForeArm', a, 0, 0); }))
    ]);
  };

  Coco._genAttack = function () {
    const dur = 0.9;
    const t = [0, dur * 0.18, dur * 0.38, dur * 0.58, dur];
    return new THREE.AnimationClip('Attack', dur, [
      /* Tay phải cầm kiếm: giơ lên-sau (wind-up) → chém ngang-xuống (strike)
         → thu về. Kiếm là con của RightHand nên vung theo tay. */
      qTrack(boneTrackName('RightArm'), t, [
        delta('RightArm', 0, 0, 0), delta('RightArm', 35, 0, 15), delta('RightArm', -75, 0, -25),
        delta('RightArm', -45, 0, -35), delta('RightArm', 0, 0, 0)]),
      qTrack(boneTrackName('RightForeArm'), t, [
        delta('RightForeArm', 0, 0, 0), delta('RightForeArm', -70, 0, 0), delta('RightForeArm', -10, 0, 0),
        delta('RightForeArm', -25, 0, 0), delta('RightForeArm', 0, 0, 0)]),
      qTrack(boneTrackName('RightShoulder'), t, [
        delta('RightShoulder', 0, 0, 0), delta('RightShoulder', 10, 0, 10), delta('RightShoulder', -10, 0, -15),
        delta('RightShoulder', -5, 0, -10), delta('RightShoulder', 0, 0, 0)]),
      /* Thân xoắn theo nhát chém + tay trái giữ thăng bằng */
      qTrack(boneTrackName('Spine'), t, [
        delta('Spine', 0, 0, 0), delta('Spine', 0, 18, 0), delta('Spine', 6, -20, 0),
        delta('Spine', 2, -12, 0), delta('Spine', 0, 0, 0)]),
      qTrack(boneTrackName('Chest'), t, [
        delta('Chest', 0, 0, 0), delta('Chest', 0, 15, 0), delta('Chest', 4, -18, 0),
        delta('Chest', 2, -10, 0), delta('Chest', 0, 0, 0)]),
      qTrack(boneTrackName('Head'), t, [
        delta('Head', 0, 0, 0), delta('Head', -5, 12, 0), delta('Head', 4, -10, 0),
        delta('Head', 0, -6, 0), delta('Head', 0, 0, 0)]),
      qTrack(boneTrackName('LeftArm'), t, [
        delta('LeftArm', 0, 0, 0), delta('LeftArm', 0, 0, -15), delta('LeftArm', 10, 0, 10),
        delta('LeftArm', 5, 0, 5), delta('LeftArm', 0, 0, 0)]),
      qTrack(boneTrackName('LeftUpLeg'), t, [
        delta('LeftUpLeg', 0, 0, 0), delta('LeftUpLeg', -5, 0, 0), delta('LeftUpLeg', -12, 0, 0),
        delta('LeftUpLeg', -6, 0, 0), delta('LeftUpLeg', 0, 0, 0)]),
      qTrack(boneTrackName('RightUpLeg'), t, [
        delta('RightUpLeg', 0, 0, 0), delta('RightUpLeg', -3, 0, 0), delta('RightUpLeg', -8, 0, 0),
        delta('RightUpLeg', -4, 0, 0), delta('RightUpLeg', 0, 0, 0)]),
      /* Hông: hơi chùng xuống + bước nhẹ về trước khi chém */
      vTrack(boneTrackName('Hips'), t, hipsPos(t, [0, -0.01, -0.03, -0.01, 0], [0, 0, 0.04, 0.02, 0]))
    ]);
  };

  /* ============================================================
     PLAYBACK — crossfade 0.25s (mẫu FbxRig.play / Thandieu.play)
     ============================================================ */
  Coco.play = function (clipId) {
    if (!Coco.mixer || !Coco.clips.length) {
      bus.emit('notify', { type: 'warning', title: 'Coco', message: 'Load nhân vật trước (nút Load từ models/coco/ hoặc chọn file coco.glb / coco-Mixamo.fbx).' });
      return;
    }
    const entry = Coco.clips.find(function (c) { return c.id === clipId; });
    if (!entry) return;
    const bad = PixiStudio.Anim && PixiStudio.Anim.validateClip ? PixiStudio.Anim.validateClip(entry.clip) : [];
    if (bad.length) {
      bus.emit('notify', { type: 'error', title: 'Clip Coco không hợp lệ', message: entry.id + ': ' + bad[0] + ' — đã chặn phát.' });
      return;
    }
    const action = Coco.mixer.clipAction(entry.clip);
    action.reset();
    action.setLoop(entry.loop ? THREE.LoopRepeat : THREE.LoopOnce);
    action.clampWhenFinished = !entry.loop;
    action.setEffectiveTimeScale(Coco.speed);
    action.paused = false;
    action.play();
    if (Coco.current && Coco.actions[Coco.current] && Coco.current !== clipId) {
      Coco.actions[Coco.current].crossFadeTo(action, 0.25, false);
    }
    Coco.actions[clipId] = action;
    Coco.current = clipId;
    Coco.paused = false;
    if (PixiStudio.RigAutoGen) PixiStudio.RigAutoGen.playing = true;
    bus.emit('coco:clip-played', { clip: clipId, duration: entry.duration });
    Coco.renderPanel();
  };

  Coco.pause = function () {
    const a = Coco.current && Coco.actions[Coco.current];
    if (a) a.paused = true;
    Coco.paused = true;
    if (PixiStudio.RigAutoGen && Coco._registeredRig && PixiStudio.RigAutoGen.current === Coco._registeredRig) {
      PixiStudio.RigAutoGen.playing = false;
    }
    Coco.renderPanel();
  };

  Coco.resume = function () {
    const a = Coco.current && Coco.actions[Coco.current];
    if (a) a.paused = false;
    Coco.paused = false;
    if (PixiStudio.RigAutoGen) PixiStudio.RigAutoGen.playing = true;
    Coco.renderPanel();
  };

  Coco.stop = function () {
    /* Về đúng bind pose lúc mới rig xong (snapshot rest).
       Bài học Thần Điêu: đừng phát clip T-pose — dữ liệu Mixamo
       pre-rotation làm lệch xương; ở đây rest snapshot CHÍNH LÀ bind
       pose vì xương vừa dựng xong, chưa phát clip nào. */
    if (Coco.mixer) Coco.mixer.stopAllAction();
    Object.keys(Coco.rest).forEach(function (canon) {
      const b = Coco.boneMap[canon];
      if (b) { b.quaternion.copy(Coco.rest[canon].q); b.position.copy(Coco.rest[canon].p); }
    });
    Coco.current = null;
    Coco.paused = false;
    Coco.renderPanel();
  };

  Coco.setSpeed = function (s) {
    /* parseFloat(0) || 1 → 1 (0 là falsy) nên setSpeed(0) trước đây ra 1x.
       Dùng isFinite thay cho || để 0 clamp đúng về 0.25x. */
    let v = parseFloat(s);
    if (!isFinite(v)) v = 1;
    s = Math.max(0.25, Math.min(2, v));
    Coco.speed = s;
    const a = Coco.current && Coco.actions[Coco.current];
    if (a) a.setEffectiveTimeScale(s);
  };

  Coco.update = function (dt) {
    if (!Coco.mixer || !Coco.loaded || Coco.paused) return;
    /* RigAutoGen.update đã đẩy mixer này (khi rig Coco đang là
       current và playing) → tránh cập nhật 2 lần trong 1 frame. */
    if (PixiStudio.RigAutoGen && Coco._registeredRig &&
        PixiStudio.RigAutoGen.current === Coco._registeredRig && PixiStudio.RigAutoGen.playing) {
      /* vẫn cập nhật dòng trạng thái bên dưới */
    } else {
      Coco.mixer.update(dt);
    }
    Coco._statusT += dt;
    if (Coco._statusT > 0.25) {
      Coco._statusT = 0;
      const st = document.getElementById('coco-status');
      if (st && Coco.current) {
        const entry = Coco.clips.find(function (c) { return c.id === Coco.current; });
        const t = Coco.actions[Coco.current] ? Coco.actions[Coco.current].time : 0;
        st.textContent = 'Đang phát: ' + Coco.current + ' · ' + t.toFixed(2) + 's / ' +
          (entry ? entry.duration.toFixed(2) : '?') + 's · tốc độ ' + Coco.speed.toFixed(2) + 'x';
      }
    }
  };

  /* ============================================================
     VIEWPORT — theo mẫu FbxRig.addToViewport/removeFromViewport.
     Model đã cao 1.8m sau align nên KHÔNG scale lại (scale sau khi
     bind skin sẽ lệch xương/mesh); chỉ căn giữa x/z + chân về y=0.
     ============================================================ */
  Coco.addToViewport = function () {
    if (!Coco.root || !PixiStudio.Viewport || !PixiStudio.Viewport.modelRoot) return;
    Coco._hiddenPreview = [];
    PixiStudio.Viewport.modelRoot.children.forEach(function (child) {
      if (child !== Coco.root && child.visible) {
        Coco._hiddenPreview.push(child);
        child.visible = false;
      }
    });
    if (Coco.root.parent) Coco.root.parent.remove(Coco.root);
    PixiStudio.Viewport.modelRoot.add(Coco.root);
    const src = Coco.skinnedMesh || Coco.root;
    const box = new THREE.Box3().setFromObject(src);
    if (!box.isEmpty()) {
      const c = box.getCenter(new THREE.Vector3());
      Coco.root.position.x -= c.x;
      Coco.root.position.z -= c.z;
      Coco.root.position.y -= box.min.y;
    }
    if (PixiStudio.State && PixiStudio.State.select) PixiStudio.State.select(Coco.root);
    if (PixiStudio.Viewport.orbit) {
      PixiStudio.Viewport.orbit.focus(Coco.root, true);
      PixiStudio.Viewport.setView('perspective');
    }
  };

  Coco.removeFromViewport = function () {
    if (Coco.mixer) Coco.mixer.stopAllAction();
    Coco.current = null;
    if (Coco.root && Coco.root.parent) Coco.root.parent.remove(Coco.root);
    (Coco._hiddenPreview || []).forEach(function (child) { child.visible = true; });
    Coco._hiddenPreview = [];
    Coco.renderPanel();
  };

  /* ============================================================
     EXPORT CLIPS JSON — format riêng, mẫu FbxRig.exportClipsJSON
     ============================================================ */
  Coco.exportClipsJSON = function () {
    if (!Coco.clips.length) {
      bus.emit('notify', { type: 'warning', title: 'Coco', message: 'Chưa có clip nào để export — load nhân vật trước.' });
      return;
    }
    const data = Coco.clips.map(function (c) {
      return {
        id: c.id, name: c.name, duration: c.duration, loop: c.loop, source: c.source,
        tracks: c.clip.tracks.map(function (t) {
          return { name: t.name, times: Array.from(t.times).map(function (x) { return Math.round(x * 1000) / 1000; }), values: Array.from(t.values).map(function (x) { return Math.round(x * 10000) / 10000; }) };
        })
      };
    });
    U.downloadText(JSON.stringify({
      format: 'pixistudio-coco-clips-1',
      character: 'coco',
      skeleton: { boneNames: Coco.boneNames, boneCount: Coco.stats.bones },
      stats: Coco.stats,
      sword: Coco.sword ? { attachedTo: 'RightHand', parts: 5 } : null,
      clips: data
    }, null, 1), 'coco_clips.json', 'application/json');
    bus.emit('notify', { type: 'success', title: 'Coco clips exported', message: 'coco_clips.json — ' + data.length + ' clips' });
  };

  /* ============================================================
     UI — section trong Animation panel, chèn sau thandieu-section
     ============================================================ */
  Coco.renderPanel = function () {
    const body = document.getElementById('animation-page-body');
    if (!body) return;
    const old = document.getElementById('coco-section');
    if (old) old.remove();

    const section = U.el('div', { class: 'section-block', id: 'coco-section' }, [
      U.el('div', { class: 'section-head' }, [
        U.el('span', { html: U.icon('character') }),
        U.el('span', { text: '⚔️ Coco — nhân vật Tripo + kiếm · 3 clips' })
      ])
    ]);
    const sc = U.el('div', { class: 'section-content' });

    if (!Coco.loaded) {
      sc.appendChild(U.el('div', { class: 'dim small', style: 'line-height:1.6;margin-bottom:8px;', text: 'Nhân vật Coco (Tripo GLB, humanoid 2 tay 2 chân, 50.000 tris). Rig chạy ngay lúc load: khung 65 xương Mixamo + 23 xương viewport + skinning, kiếm procedural gắn tay phải, 3 clip Idle / Run / Attack.' }));
      sc.appendChild(U.el('button', {
        class: 'btn primary lg block', style: 'margin-bottom:8px;',
        html: U.icon('import') + '&nbsp; Load từ models/coco/',
        onclick: function () {
          if (PixiStudio.Notifications) PixiStudio.Notifications.showLoading('Đang load Coco (GLB + rig)…', 30);
          Coco.loadFromRepo().then(function () {
            if (PixiStudio.Notifications) PixiStudio.Notifications.hideLoading();
          }).catch(function (e) {
            if (PixiStudio.Notifications) PixiStudio.Notifications.hideLoading();
            bus.emit('notify', { type: 'error', title: 'Load Coco thất bại', message: e.message + ' — kiểm tra file coco.glb đã upload lên models/coco/ chưa, hoặc dùng nút chọn file bên dưới.' });
          });
        }
      }));
      /* File picker */
      const fileInput = U.el('input', { type: 'file', accept: '.glb,.fbx', multiple: 'multiple', style: 'display:none;' });
      fileInput.addEventListener('change', function () {
        if (!fileInput.files.length) return;
        if (PixiStudio.Notifications) PixiStudio.Notifications.showLoading('Đang parse file Coco…', 30);
        Coco.loadFromFiles(fileInput.files).then(function () {
          if (PixiStudio.Notifications) PixiStudio.Notifications.hideLoading();
        }).catch(function (e) {
          if (PixiStudio.Notifications) PixiStudio.Notifications.hideLoading();
          bus.emit('notify', { type: 'error', title: 'Load Coco thất bại', message: e.message });
        });
        fileInput.value = '';
      });
      sc.appendChild(fileInput);
      sc.appendChild(U.el('button', {
        class: 'btn lg block', style: 'margin-bottom:8px;',
        html: U.icon('import') + '&nbsp; Chọn file coco.glb / coco-Mixamo.fbx từ máy…',
        onclick: function () { fileInput.click(); }
      }));
      /* Drop zone */
      const drop = U.el('div', {
        class: 'dim small', style: 'border:1px dashed var(--border);border-radius:6px;padding:10px;text-align:center;line-height:1.5;',
        text: '…hoặc kéo-thả file vào đây: coco.glb · coco-Mixamo.fbx'
      });
      drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.style.borderColor = 'var(--accent)'; });
      drop.addEventListener('dragleave', function () { drop.style.borderColor = ''; });
      drop.addEventListener('drop', function (e) {
        e.preventDefault(); drop.style.borderColor = '';
        if (!e.dataTransfer.files.length) return;
        Coco.loadFromFiles(e.dataTransfer.files).catch(function (err) {
          bus.emit('notify', { type: 'error', title: 'Load Coco thất bại', message: err.message });
        });
      });
      sc.appendChild(drop);
      sc.appendChild(U.el('div', { class: 'dim small', style: 'margin-top:8px;line-height:1.5;', text: 'File GLB/FBX là binary nên không đẩy lên GitHub qua connector — upload coco.glb vào models/coco/ bằng GitHub web UI (xem docs/COCO_CHARACTER.md).' }));
      section.appendChild(sc);
      insertSection(body, section);
      return;
    }

    /* Loaded state — thông tin nhân vật */
    sc.appendChild(U.el('div', { class: 'info-row' }, [
      U.el('span', { class: 'i-label', text: 'Nhân vật' }),
      U.el('span', { class: 'i-value', text: 'Coco · ' + Coco.stats.bones + ' bones · ' + Coco.stats.tris.toLocaleString() + ' tris' })
    ]));
    sc.appendChild(U.el('div', { class: 'info-row' }, [
      U.el('span', { class: 'i-label', text: 'Mesh' }),
      U.el('span', { class: 'i-value', text: Coco.stats.verts.toLocaleString() + ' verts · cao ' + Coco.stats.height + 'm · chân y=0' })
    ]));
    sc.appendChild(U.el('div', { class: 'info-row' }, [
      U.el('span', { class: 'i-label', text: 'Skin' }),
      U.el('span', { class: 'i-value', text: Coco.stats.bonesUsed + ' xương có weight · ' + Coco.stats.skinBad + ' đỉnh lệch' })
    ]));
    sc.appendChild(U.el('div', { class: 'info-row', style: 'margin-bottom:8px;' }, [
      U.el('span', { class: 'i-label', text: 'Kiếm' }),
      U.el('span', { class: 'i-value', text: Coco.sword ? 'Tay phải (RightHand) · 5 chi tiết' : 'Chưa gắn được' })
    ]));

    /* Lưới 3 nút clip */
    const grid = U.el('div', { class: 'mt-grid', style: 'grid-template-columns:repeat(3,1fr);gap:5px;' });
    Coco.clips.forEach(function (c) {
      grid.appendChild(U.el('button', {
        class: 'mt-btn' + (Coco.current === c.id ? ' primary' : ''),
        html: U.icon(c.icon) + '<span>' + c.name + '</span><small style="display:block;font-size:10px;opacity:.75;">' +
          c.duration.toFixed(2) + 's · ' + (c.loop ? 'loop' : 'once') + ' · sinh</small>',
        onclick: function () { Coco.play(c.id); }
      }));
    });
    sc.appendChild(grid);

    /* Trạng thái phát */
    sc.appendChild(U.el('div', {
      id: 'coco-status', class: 'dim small', style: 'margin-top:8px;line-height:1.5;',
      text: Coco.current ? ('Đang phát: ' + Coco.current) : 'Chưa phát clip nào — bấm 1 clip ở trên.'
    }));

    /* Điều khiển phát */
    const ctl = U.el('div', { style: 'display:flex;gap:6px;margin-top:8px;' }, [
      U.el('button', {
        class: 'btn sm grow', html: U.icon(Coco.paused ? 'play' : 'pause') + (Coco.paused ? ' Resume' : ' Pause'),
        onclick: function () { if (Coco.paused) Coco.resume(); else Coco.pause(); }
      }),
      U.el('button', { class: 'btn sm grow', html: U.icon('stop') + ' Stop (về bind pose)', onclick: function () { Coco.stop(); } })
    ]);
    sc.appendChild(ctl);

    /* Thanh trượt tốc độ */
    const speedRow = U.el('div', { style: 'display:flex;align-items:center;gap:8px;margin-top:8px;' });
    const speedLabel = U.el('span', { class: 'dim small', text: 'Tốc độ: ' + Coco.speed.toFixed(2) + 'x' });
    const speedInput = U.el('input', { type: 'range', min: '0.25', max: '2', step: '0.25', value: String(Coco.speed), style: 'flex:1;' });
    speedInput.addEventListener('input', function () {
      Coco.setSpeed(speedInput.value);
      speedLabel.textContent = 'Tốc độ: ' + Coco.speed.toFixed(2) + 'x';
    });
    speedRow.appendChild(speedLabel);
    speedRow.appendChild(speedInput);
    sc.appendChild(speedRow);

    /* Viewport + export + remove */
    const row = U.el('div', { style: 'display:flex;gap:6px;margin-top:8px;' }, [
      U.el('button', { class: 'btn sm grow', html: U.icon('eye') + ' Preview', onclick: function () { Coco.addToViewport(); } }),
      U.el('button', { class: 'btn sm grow', html: U.icon('export') + ' Clips JSON', onclick: function () { Coco.exportClipsJSON(); } }),
      U.el('button', { class: 'btn sm ghost', html: U.icon('x') + ' Remove', onclick: function () { Coco.removeFromViewport(); } })
    ]);
    sc.appendChild(row);
    sc.appendChild(U.el('div', { class: 'dim small', style: 'margin-top:8px;line-height:1.5;', text: 'Rig humanoid Mixamo — IK/Pose/AnimAutoGen nhận nhân vật qua RigAutoGen.current. Kiếm gắn vào RightHand, vung theo tay trong cả 3 clip. Clip once dừng ở frame cuối (clamp); Stop trở về bind pose lúc rig xong.' }));

    section.appendChild(sc);
    insertSection(body, section);
  };

  function insertSection(body, section) {
    const tdSection = document.getElementById('thandieu-section');
    if (tdSection && tdSection.parentNode === body) body.insertBefore(section, tdSection.nextSibling);
    else {
      const fbxSection = document.getElementById('fbx-rig-section');
      if (fbxSection && fbxSection.parentNode === body) body.insertBefore(section, fbxSection.nextSibling);
      else body.insertBefore(section, body.firstChild);
    }
  }

  /* Gắn panel vào luồng render của Animation tab: Thandieu.renderPanel
     đã được bọc sau FbxRig.renderPanel (thandieu.js) — bọc tiếp để panel
     Coco luôn render ngay sau thandieu-section (không sửa toolbar.js).
     Nếu Thandieu chưa nạp thì bọc thẳng FbxRig.renderPanel. */
  if (PixiStudio.Thandieu && PixiStudio.Thandieu.renderPanel && !PixiStudio.Thandieu._cocoWrapped) {
    const origRenderPanel = PixiStudio.Thandieu.renderPanel;
    PixiStudio.Thandieu.renderPanel = function () {
      origRenderPanel();
      Coco.renderPanel();
    };
    PixiStudio.Thandieu._cocoWrapped = true;
  } else if (PixiStudio.FbxRig && PixiStudio.FbxRig.renderPanel && !PixiStudio.FbxRig._cocoWrapped) {
    const origRenderPanel = PixiStudio.FbxRig.renderPanel;
    PixiStudio.FbxRig.renderPanel = function () {
      origRenderPanel();
      Coco.renderPanel();
    };
    PixiStudio.FbxRig._cocoWrapped = true;
  }

  window.PixiStudio.Coco = Coco;
})();
