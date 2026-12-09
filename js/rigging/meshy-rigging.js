/* ============================================================
 * rigging/meshy-rigging.js — RIGGING STUDIO (v5.0.6)
 * Pipeline giống Meshy workspace Rigging:
 *   1. Model preview (FBX Meshy hoặc model hiện tại)
 *   2. Auto-Rigging button (Humanoid) → backend analyze + bone tree
 *   3. ✓ Auto-Rigging complete — N bones status
 *   4. Bone tree preview + Go to Animation
 * Meshy FBX: dùng FBX thật có sẵn skeleton Mixamo — đọc bone tree
 * trực tiếp (không cần sinh) — giống workflow Meshy: upload → rig → animate
 * ============================================================ */
(function () {
  'use strict';

  const bus = PixiStudio.bus;
  const U = PixiStudio.Utils;

  const RIG_PRESETS = [
    { id: 'hero-glb', name: 'Hero · Kiếm hiệp', description: 'Humanoid GLB PBR để test auto-rig, material và export.', url: 'assets/models/kiem%20hiep.glb', type: 'glb' },
    { id: 'tripo-hero', name: 'Hero · Tripo GLB', description: 'Bản GLB chuyển đổi dùng kiểm thử tương thích Tripo/Meshy.', url: 'assets/models/tripo_convert_kiemhiep.glb', type: 'glb' },
    { id: 'beetle', name: 'Mega Beetle', description: 'Creature model để kiểm tra giới hạn humanoid rig. — FILE ĐÃ XÓA KHỎI REPO (404), không nạp được.', url: 'assets/models/Meshy_AI_Mega_Beetle_20260723_character.glb', type: 'glb', unavailable: true },
    { id: 'meshy-running', name: 'Meshy Humanoid Running', description: 'FBX Mixamo 46 bones, có clip Running để test animate.', url: 'assets/models/Meshy_AI_kiem_hiep_20261121_animated_mixamo_Running/Meshy_AI_kiem_hiep_20261121_animated_mixamo_Running.fbx', type: 'fbx' },
    /* Vòng Meshy→Mixamo FBX (2026-12-09): 2 model mẫu Meshy Smart Rig
       Beta của user. KHÔNG đẩy binary lên GitHub, KHÔNG nhúng model
       vào repo — bấm để mở file picker có sẵn của studio rồi chọn
       file trên máy (chấp nhận cả 2 tên user đã gửi: Boss1_naraka_
       1_wyj6 / _2_33yg, naraka_girl_0_640z / _3_gkui — cùng nội dung,
       md5 đã kiểm trùng). */
    { id: 'boss1-naraka', name: 'Boss1 Naraka · Meshy', description: 'Smart Rig Beta 57 xương Bone_000–056, 8.701 verts / 10.192 tris, 3 texture. Map 20/21 khớp (thiếu Neck — sẽ tổng hợp khi xuất). Chọn file Boss1_naraka_*.glb trên máy.', type: 'local-file', expect: /boss1_naraka_.*\.glb$/i, expectLabel: 'Boss1_naraka_1_wyj6.glb hoặc Boss1_naraka_2_33yg.glb' },
    { id: 'naraka-girl', name: 'naraka_girl · Meshy', description: 'Smart Rig Beta 60 xương Bone_000–059, 6.844 verts / 6.960 tris, 3 texture. Map 21/21 khớp; Hips lật 178° sẽ hiệu chỉnh khi xuất. Chọn file naraka_girl_*.glb trên máy.', type: 'local-file', expect: /naraka_girl_.*\.glb$/i, expectLabel: 'naraka_girl_0_640z.glb hoặc naraka_girl_3_gkui.glb' }
  ];

  const MeshyRigging = {
    state: 'idle',          // idle | rigging | rigged
    rigType: 'humanoid',
    boneCount: 0,
    boneNames: [],
    modelSource: '—',       // 'Meshy FBX' | 'Current model'
    /* Tùy chọn v2fun (vòng Meshy→v2fun, 2026-12-09) — mặc định CẢ HAI
       ĐỀU TẮT (lý do xem panel + IMPL-NOTES §2). */
    v2funTPose: false,
    v2funBareNames: false,
    lastV2FunCheck: null
  };

  /* ============================================================
     MẪU MESHY LOCAL-FILE (vòng Meshy→Mixamo FBX, 2026-12-09)
     Mở file picker có sẵn của studio để user chọn file .glb mẫu
     trên máy (không đẩy binary lên GitHub). Sau khi import xong
     (bus 'asset:imported') tự chạy phân tích cấu trúc nếu tên file
     khớp mẫu của preset.
     ============================================================ */
  MeshyRigging.loadLocalSample = function (p) {
    if (!p || p.type !== 'local-file') return;
    MeshyRigging._pendingSample = p.id;
    bus.emit('notify', {
      type: 'info', title: p.name,
      message: 'Chọn file trên máy: ' + (p.expectLabel || '*.glb') + ' — file KHÔNG được tải lên GitHub, chỉ đọc trong trình duyệt.',
      duration: 8000
    });
    if (PixiStudio.Importers && PixiStudio.Importers.openFileDialog) {
      PixiStudio.Importers.openFileDialog();
      return;
    }
    /* Fallback nếu Importers chưa sẵn sàng: input động 1 lần. */
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = '.glb,.gltf';
    input.onchange = function () {
      if (input.files && input.files.length && PixiStudio.Importers) PixiStudio.Importers.importFiles(input.files);
    };
    input.click();
  };

  MeshyRigging.loadFromUrl = function (url) {
    url = (url || '').trim();
    if (!url) { bus.emit('notify', { type: 'warning', title: 'Nạp từ URL', message: 'Dán link .glb trực tiếp vào ô trước.' }); return; }
    if (!/^https?:\/\//i.test(url)) { bus.emit('notify', { type: 'error', title: 'Nạp từ URL', message: 'Link phải bắt đầu bằng http(s):// — link folder share (Dropbox/Google Drive) không dùng được, cần link trực tiếp tới file.' }); return; }
    if (!PixiStudio.Models || !PixiStudio.Models.loadGLBFromBuffer) {
      bus.emit('notify', { type: 'error', title: 'Nạp từ URL', message: 'Models.loadGLBFromBuffer chưa sẵn sàng.' });
      return;
    }
    var name = url.split('/').pop().split('?')[0].replace(/\.glb$/i, '') || 'url-model';
    PixiStudio.Notifications.showLoading('Đang tải model từ URL…', 30);
    fetch(url).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status + ' — link hỏng hoặc host chặn CORS (thử Dropbox per-file share ?dl=1).');
      return res.arrayBuffer();
    }).then(function (buf) {
      return PixiStudio.Models.loadGLBFromBuffer(buf, name, buf.byteLength);
    }).then(function () {
      PixiStudio.Notifications.hideLoading();
      bus.emit('notify', { type: 'success', title: 'Đã nạp từ URL', message: name + ' — bấm “Phân tích model hiện tại” để xem bảng xương.' });
      MeshyRigging.analyzeCurrentModel();
    }).catch(function (err) {
      PixiStudio.Notifications.hideLoading();
      bus.emit('notify', { type: 'error', title: 'Nạp từ URL thất bại', message: String(err && err.message || err) });
    });
  };

  /* Phân tích cấu trúc model đang load: bảng xương (gốc → Mixamo),
     mesh/texture/clip, báo lỗi nếu file không hợp lệ. Dùng bảng
     MeshyBoneMap (không bịa tên); model lạ thì liệt kê xương thô. */
  MeshyRigging.analyzeCurrentModel = function () {
    var target = (PixiStudio.Viewport && PixiStudio.Viewport.getMainModel) ? PixiStudio.Viewport.getMainModel() : null;
    if (!target) {
      MeshyRigging.analysis = { error: 'Chưa có model nào trong scene — chọn 1 preset mẫu hoặc import file .glb trước.' };
      MeshyRigging.renderPanel();
      return MeshyRigging.analysis;
    }
    var MBM = PixiStudio.MeshyBoneMap;
    var bones = [], meshes = 0, skinned = 0, tris = 0, hasTexture = false;
    target.traverse(function (o) {
      if (o.isBone) bones.push(o);
      /* F1 (sửa sau kiểm chứng 2026-12-09): BỎ mesh helper xương của ARP
         Viewport (__arp_vp_joint/bone_*, userData.isBoneVisual) — khớp cách
         lọc của writer FBXBinary.collect() — nếu không panel đếm thừa
         128/133 mesh và tris/cao sai. */
      if (o.userData && o.userData.isBoneVisual) return;
      if (o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position) {
        meshes++;
        var pos = o.geometry.attributes.position;
        tris += Math.round((o.geometry.index ? o.geometry.index.count : pos.count) / 3);
        if (o.isSkinnedMesh) skinned++;
        if (o.material) {
          var mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach(function (m) {
            if (m && ((m.map && m.map.image) || (m.normalMap && m.normalMap.image))) hasTexture = true;
          });
        }
      }
    });
    var height = 0, minY = null;
    try {
      if (window.THREE && meshes) {
        var bb = new THREE.Box3();
        target.traverse(function (o) { if (o.isMesh && !(o.userData && o.userData.isBoneVisual)) bb.expandByObject(o); });
        if (!bb.isEmpty()) {
          var size = bb.getSize(new THREE.Vector3());
          height = Math.max(size.x, size.y, size.z);
          minY = bb.min.y;
        }
      }
    } catch (e) { /* đo kích thước thất bại thì để 0 */ }
    var clips = (target.animations && target.animations.length) || 0;
    var boneNames = bones.map(function (b) { return b.name; });
    var det = MBM ? MBM.detectModel(boneNames) : { modelId: 'unknown', confidence: 'none', reason: 'thiếu module MeshyBoneMap' };
    var req = (MBM && (det.modelId === 'boss1' || det.modelId === 'naraka_girl'))
      ? MBM.checkRequired(boneNames, det.modelId) : null;
    var map = (MBM && det.modelId) ? (det.modelId === 'boss1' ? MBM.BOSS1_MAP : det.modelId === 'naraka_girl' ? MBM.GIRL_MAP : null) : null;
    var rows = [];
    if (map) {
      Object.keys(map).forEach(function (oldName) {
        rows.push({ oldName: oldName, newName: map[oldName], mapped: true });
      });
      boneNames.forEach(function (n) {
        if (!map[n]) rows.push({ oldName: n, newName: '— giữ nguyên', mapped: false });
      });
    } else {
      boneNames.forEach(function (n) { rows.push({ oldName: n, newName: '— (không có bảng map cho model này)', mapped: false }); });
    }
    var invalid = null;
    if (!meshes) invalid = 'File không hợp lệ: không có mesh nào để xuất FBX.';
    else if (!bones.length) invalid = 'File không hợp lệ: mesh không có xương/skin (model tĩnh — xuất bằng Save Mixamo mesh-only, không dùng nút Meshy→Mixamo FBX).';
    MeshyRigging.analysis = {
      error: invalid, modelId: det.modelId, detected: det, required: req,
      bones: bones.length, meshes: meshes, skinnedMeshes: skinned, tris: tris,
      hasTexture: hasTexture, clips: clips, height: height, minY: minY, rows: rows
    };
    MeshyRigging.renderPanel();
    return MeshyRigging.analysis;
  };

  /* ============================================================
     AUTO-RIGGING — pipeline Meshy:
     • FBX Meshy loaded → skeleton Mixamo có sẵn (46 bones) → rigged ngay
     • FBX character (không anim) → đọc skeleton
     • Model khác → RigAutoGen backend analyze
     ============================================================ */
  MeshyRigging.autoRig = function () {
    MeshyRigging.state = 'rigging';
    MeshyRigging.renderPanel();
    PixiStudio.Notifications.showLoading('Auto-Rigging — phân tích skeleton…', 40);

    return new Promise(function (resolve) {
      /* Ưu tiên 1: FBX Meshy đã load (có sẵn rig) */
      if (PixiStudio.FbxRig.loaded && PixiStudio.FbxRig.skeleton) {
        setTimeout(function () {
          PixiStudio.FbxRig.addToViewport();
          MeshyRigging.state = 'rigged';
          MeshyRigging.boneCount = PixiStudio.FbxRig.skeleton.boneCount;
          MeshyRigging.boneNames = PixiStudio.FbxRig.skeleton.boneNames.slice();
          MeshyRigging.modelSource = 'Meshy FBX (Mixamo rig)';
          PixiStudio.Notifications.hideLoading();
          /* play Running preview so the user can verify actual motion */
          if (PixiStudio.FbxRig.generated.length) PixiStudio.FbxRig.play('Running');
          /* focus */
          if (PixiStudio.Viewport.orbit) {
            PixiStudio.Viewport.setView('perspective');
            PixiStudio.Viewport.orbit.dTarget.set(0, 1.0, 0);
            PixiStudio.Viewport.orbit.dRadius = 3.6;
          }
          bus.emit('notify', {
            type: 'success', title: '✓ Auto-Rigging complete',
            message: MeshyRigging.boneCount + ' bones Mixamo — model đã trong viewport, play Idle.'
          });
          MeshyRigging.renderPanel();
          resolve(true);
        }, 600);
        return;
      }

      /* Ưu tiên 2: load FBX Meshy từ server rồi rig */
      PixiStudio.FbxRig.autoLoad().then(function (result) {
        if (result) {
          PixiStudio.FbxRig.addToViewport();
          MeshyRigging.state = 'rigged';
          MeshyRigging.boneCount = PixiStudio.FbxRig.skeleton.boneCount;
          MeshyRigging.boneNames = PixiStudio.FbxRig.skeleton.boneNames.slice();
          MeshyRigging.modelSource = 'Meshy FBX (Mixamo rig)';
          PixiStudio.Notifications.hideLoading();
          if (PixiStudio.Viewport.orbit) {
            PixiStudio.Viewport.setView('perspective');
            PixiStudio.Viewport.orbit.dTarget.set(0, 1.0, 0);
            PixiStudio.Viewport.orbit.dRadius = 3.6;
          }
          if (PixiStudio.FbxRig.generated.length) PixiStudio.FbxRig.play('Running');
          bus.emit('notify', {
            type: 'success', title: '✓ Auto-Rigging complete',
            message: MeshyRigging.boneCount + ' bones Mixamo từ ' + PixiStudio.FbxRig.fileName
          });
          MeshyRigging.renderPanel();
          resolve(true);
          return;
        }

        /* Ưu tiên 3: backend analyze trên model hiện tại */
        PixiStudio.Notifications.updateLoading(60, 'Backend analyze vertex distribution…');
        PixiStudio.RigAutoGen.generateAsync(null, 'Studio Humanoid').then(function (skeleton) {
          PixiStudio.RigAutoGen.generate(null, 'Studio Humanoid');
          if (skeleton) PixiStudio.RigAutoGen.applyBackendAnchors(skeleton);
          if (PixiStudio.RigAutoGen.current && PixiStudio.AnimAutoGen) {
            PixiStudio.RigAutoGen.current.clips = PixiStudio.AnimAutoGen.generateAll(PixiStudio.RigAutoGen.current);
          }
          PixiStudio.RigAutoGen.playing = true;
          if (PixiStudio.AnimAutoGen) PixiStudio.AnimAutoGen.play('Idle');
          PixiStudio.Viewport.focusSelected();

          MeshyRigging.state = 'rigged';
          MeshyRigging.boneCount = PixiStudio.RigAutoGen.current ? Object.keys(PixiStudio.RigAutoGen.current.bones).length : 0;
          MeshyRigging.modelSource = 'Current model (backend analyze)';
          PixiStudio.Notifications.hideLoading();
          MeshyRigging.renderPanel();
          resolve(true);
        });
      });
    });
  };

  /* ============================================================
     PANEL RENDER — Meshy Rigging style
     ============================================================ */
  MeshyRigging.renderPanel = function () {
    let body = document.getElementById('rigging-page-body');
    /* Khi user mở toolbar Rig, page-rigging bị ẩn; render vào page-rig chính
       để hai nút Studio/Mixamo và Rig Bridge nằm cùng workflow, không lộn xộn. */
    if (!body || body.closest('.lp-page') && body.closest('.lp-page').classList.contains('hidden')) body = document.getElementById('rig-page-body');
    if (!body) return;
    const isMainRig = body.id === 'rig-page-body';
    const currentRig = PixiStudio.RigAutoGen && PixiStudio.RigAutoGen.current;
    if (currentRig && currentRig.target) {
      MeshyRigging.state = 'rigged';
      MeshyRigging.boneCount = currentRig.boneCount || Object.keys(currentRig.bones || {}).length;
      MeshyRigging.modelSource = currentRig.preset || currentRig.name || 'Current model';
    }
    if (isMainRig) {
      const oldRoot = document.getElementById('meshy-rigging-root');
      if (oldRoot) oldRoot.remove();
      const root = U.el('div', { id: 'meshy-rigging-root' });
      body.appendChild(root);
      body = root;
    } else {
      /* F4 (sửa sau kiểm chứng 2026-12-09): dọn bản #meshy-rigging-root cũ
         còn nằm trong #rig-page-body (ẩn) để khỏi trùng id khi đổi trang. */
      var staleRoot = document.getElementById('meshy-rigging-root');
      if (staleRoot) staleRoot.remove();
      body.innerHTML = '';
    }
    const rigged = MeshyRigging.state === 'rigged';

    /* Character Rig Presets — model thật, mô tả và tải/test giống workflow
       Tripo/Meshy; không tạo kết quả giả. */
    const presetBlock = U.el('div', { class: 'section-block', style: 'margin-bottom:10px;' });
    presetBlock.appendChild(U.el('div', { class: 'section-head' }, [U.el('span', { html: U.icon('model') }), U.el('span', { text: 'Character Rig Presets' })]));
    const presetBody = U.el('div', { class: 'section-content' });
    const presetGrid = U.el('div', { style: 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;' });
    RIG_PRESETS.forEach(function (p) {
      const card = U.el('div', { style: 'border:1px solid var(--border-soft);border-radius:8px;padding:6px;min-width:0;' + (p.unavailable ? 'opacity:.55;' : '') });
      card.appendChild(U.el('b', { text: p.name + (p.unavailable ? ' — ⏸ không có file' : ''), style: 'font-size:11px;display:block;' }));
      card.appendChild(U.el('div', { class: 'dim small', text: p.description, style: 'line-height:1.35;margin:3px 0 6px;' }));
      const row = U.el('div', { style: 'display:flex;gap:4px;' });
      if (p.unavailable) {
        /* Preset beetle trỏ file đã xóa khỏi repo (404) — giữ card để
           thấy rõ, nhưng vô hiệu hóa thay vì để nút bấm rồi lỗi. */
        row.appendChild(U.el('button', { class: 'btn sm grow', text: 'File đã xóa khỏi repo', onclick: function () {
          bus.emit('notify', { type: 'warning', title: 'Mega Beetle', message: 'File assets/models/Meshy_AI_Mega_Beetle_20260723_character.glb đã bị xóa khỏi repo nên preset này không nạp được.' });
        } }));
      } else if (p.type === 'local-file') {
        /* Model mẫu Meshy của user: không có URL repo — mở file picker
           có sẵn của studio (Importers.openFileDialog), không nhúng
           binary vào repo. */
        row.appendChild(U.el('button', { class: 'btn sm primary grow', text: 'Chọn file…', onclick: function () { MeshyRigging.loadLocalSample(p); } }));
      } else {
        row.appendChild(U.el('button', { class: 'btn sm primary grow', text: 'Load / Rig', onclick: function () {
          if (PixiStudio.AnimateStudio) {
            const found = (window.PixiStudio.AnimateStudio && window.PixiStudio.AnimateStudio.loadPreset) ? window.PixiStudio.AnimateStudio.loadPreset(p) : null;
            if (found && found.then) found.then(function () { MeshyRigging.renderPanel(); });
          } else bus.emit('notify', { type: 'warning', title: 'Preset', message: 'Animate Studio chưa sẵn sàng.' });
        } }));
        row.appendChild(U.el('a', { class: 'btn sm', text: 'File', href: p.url, download: '', target: '_blank' }));
      }
      card.appendChild(row); presetGrid.appendChild(card);
    });
    presetBody.appendChild(presetGrid);
    /* Nạp model mẫu bằng URL (phụ — chỉ thêm vì không phá code có sẵn):
       fetch → ArrayBuffer → loadGLBFromBuffer. Cần link trực tiếp tới
       file .glb và host mở CORS (vd Dropbox per-file share ?dl=1);
       link folder share KHÔNG dùng được. Lỗi mạng/CORS báo rõ. */
    const urlRow = U.el('div', { style: 'display:flex;gap:4px;margin-top:6px;' });
    const urlInput = U.el('input', { class: 'select', type: 'text', placeholder: 'Dán link .glb trực tiếp (Dropbox ?dl=1, cần CORS)…', style: 'flex:1;min-width:0;' });
    urlRow.appendChild(urlInput);
    urlRow.appendChild(U.el('button', { class: 'btn sm', text: 'Nạp từ URL', onclick: function () { MeshyRigging.loadFromUrl(urlInput.value); } }));
    presetBody.appendChild(urlRow);
    presetBody.appendChild(U.el('div', { class: 'dim small', style: 'line-height:1.4;margin-top:4px;', text: 'Mẫu Meshy (Boss1 / naraka_girl) không có trên GitHub — dùng nút “Chọn file…” ở 2 card cuối để chọn file trên máy. Nạp từ URL chỉ dùng khi link trực tiếp mở được CORS.' }));
    presetBlock.appendChild(presetBody); body.appendChild(presetBlock);

    /* ==== Phân tích cấu trúc model (vòng Meshy→Mixamo FBX) ==== */
    const anaBlock = U.el('div', { class: 'section-block', style: 'margin-bottom:10px;' });
    anaBlock.appendChild(U.el('div', { class: 'section-head' }, [U.el('span', { html: U.icon('rig') }), U.el('span', { text: 'Phân tích cấu trúc — Meshy → Mixamo' })]));
    const anaBody = U.el('div', { class: 'section-content' });
    const anaRow = U.el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;' });
    anaRow.appendChild(U.el('button', { class: 'btn sm primary grow', text: 'Phân tích model hiện tại', onclick: function () { MeshyRigging.analyzeCurrentModel(); } }));
    anaRow.appendChild(U.el('button', { class: 'btn sm grow', text: 'Kiểm tra Mixamo', onclick: function () {
      const target = PixiStudio.Viewport && PixiStudio.Viewport.getMainModel ? PixiStudio.Viewport.getMainModel() : null;
      if (!target) { bus.emit('notify', { type: 'warning', title: 'Kiểm tra Mixamo', message: 'Chưa có model nào trong scene.' }); return; }
      if (!PixiStudio.SaveManager || !PixiStudio.SaveManager.checkMeshyMixamo) { bus.emit('notify', { type: 'error', title: 'Kiểm tra Mixamo', message: 'SaveManager.checkMeshyMixamo chưa sẵn sàng.' }); return; }
      const res = PixiStudio.SaveManager.checkMeshyMixamo(target);
      MeshyRigging.lastMixamoCheck = res;
      MeshyRigging.renderPanel();
      bus.emit('notify', {
        type: res.ok ? 'success' : 'error', title: 'Kiểm tra Mixamo — ' + (res.ok ? 'PASS' : 'FAIL'),
        message: res.verdict || res.error || '',
        duration: 12000
      });
    } }));
    anaRow.appendChild(U.el('button', { class: 'btn sm grow', text: 'Xuất FBX Meshy→Mixamo', title: 'FBX xuất từ trình duyệt cao 2,00 m do studio chuẩn hóa model về 2,0 m khi import (xem ghi chú dưới). File mẫu script Node giữ cao gốc 1,90/1,70 m.', onclick: function () {
      if (PixiStudio.SaveManager) PixiStudio.SaveManager.save('fbx-meshy-mixamo');
      else bus.emit('notify', { type: 'error', title: 'Meshy→Mixamo FBX', message: 'SaveManager chưa sẵn sàng.' });
    } }));
    anaBody.appendChild(anaRow);
    /* F2 (sửa sau kiểm chứng 2026-12-09): ghi rõ FBX từ nút này bake scale
       chuẩn hóa 2,0 m của studio — không giữ cao gốc 1,90/1,70 m. */
    anaBody.appendChild(U.el('div', { class: 'dim small', style: 'line-height:1.4;margin-bottom:6px;', text: 'Lưu ý: FBX xuất từ nút này cao 2,00 m (studio chuẩn hóa mọi model import về 2,0 m); chỉ file mẫu xuất bằng script Node mới giữ cao gốc Boss1 1,90 m / girl 1,70 m.' }));
    const ana = MeshyRigging.analysis;
    if (ana) {
      if (ana.error) {
        anaBody.appendChild(U.el('div', { style: 'color:var(--danger);font-size:12px;line-height:1.5;', text: '⚠️ ' + ana.error }));
      } else {
        const reqTxt = ana.required
          ? ('Khớp bắt buộc: CORE ' + ana.required.core17.mapped + '/17 · Meshy ' + ana.required.meshy19.mapped + '/19 · CANON ' + ana.required.canon21.mapped + '/21' +
            (ana.required.core17.missing.length ? ' · thiếu: ' + ana.required.core17.missing.join(', ') : ' · đủ khớp') +
            (ana.required.synthesizable.length ? ' (Neck sẽ tổng hợp khi xuất)' : ''))
          : ('Model: ' + ana.modelId + ' — không có bảng map, liệt kê xương thô.');
        anaBody.appendChild(U.el('div', { class: 'dim small', style: 'line-height:1.6;margin-bottom:6px;', html:
          '<b>' + (ana.modelId === 'boss1' ? 'Boss1 Naraka' : ana.modelId === 'naraka_girl' ? 'naraka_girl' : ana.modelId) + '</b> · ' +
          ana.meshes + ' mesh · ' + ana.tris.toLocaleString() + ' tris · ' + ana.bones + ' xương · ' + ana.skinnedMeshes + ' skinned mesh · ' +
          (ana.hasTexture ? 'có texture' : 'KHÔNG texture') + ' · ' + ana.clips + ' clip · cao ' + ana.height.toFixed(2) + ' m' +
          (ana.minY !== null ? ' · đáy y=' + ana.minY.toFixed(3) : '') + '<br>' + reqTxt }));
        const tbl = U.el('div', { style: 'max-height:220px;overflow-y:auto;border:1px solid var(--border-soft);border-radius:6px;' });
        const head = U.el('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:4px 8px;font-weight:700;font-size:11px;border-bottom:1px solid var(--border-soft);position:sticky;top:0;background:var(--bg);' });
        head.appendChild(U.el('span', { text: 'Xương gốc (Bone_00x)' }));
        head.appendChild(U.el('span', { text: '→ Tên Mixamo' }));
        tbl.appendChild(head);
        ana.rows.forEach(function (r) {
          const row = U.el('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:3px 8px;font-size:11px;border-bottom:1px solid var(--border-soft);' });
          row.appendChild(U.el('span', { text: r.oldName }));
          const nm = U.el('span', { text: r.newName });
          if (!r.mapped) nm.style.color = 'var(--danger)';
          row.appendChild(nm);
          tbl.appendChild(row);
        });
        anaBody.appendChild(tbl);
      }
    }
    const chk = MeshyRigging.lastMixamoCheck;
    if (chk) {
      const box = U.el('div', { style: 'margin-top:8px;padding:6px 8px;border:1px solid var(--border-soft);border-radius:6px;font-size:12px;line-height:1.55;' });
      box.appendChild(U.el('b', { text: (chk.ok ? '✓ ' : '✗ ') + (chk.verdict || chk.error || '') }));
      if (chk.before) {
        box.appendChild(U.el('div', { class: 'dim small', style: 'margin-top:4px;', text: 'Trước khi map: ' + (chk.before.errors.length ? 'LỖI — ' + chk.before.errors.join('; ') : 'không lỗi chặn') + (chk.before.warnings.length ? ' · cảnh báo: ' + chk.before.warnings.join('; ') : '') }));
      }
      if (chk.afterMap) {
        box.appendChild(U.el('div', { class: 'dim small', text: 'Sau khi map: ' + chk.afterMap.summary + (chk.afterMap.errors.length ? ' · LỖI: ' + chk.afterMap.errors.join('; ') : '') }));
      }
      if (chk.mapReport) {
        const mr = chk.mapReport;
        box.appendChild(U.el('div', { class: 'dim small', text: 'Map: ' + mr.renamed + ' xương đổi tên' +
          (mr.neck && mr.neck.ok ? ' · +Neck tổng hợp (' + mr.neck.neckToHeadLength.toFixed(3) + ' m)' : '') +
          (mr.hips && mr.hips.applied ? ' · Hips ' + mr.hips.beforeDeg.toFixed(1) + '°→' + mr.hips.afterDeg.toFixed(1) + '°' : '') +
          (mr.unmapped && mr.unmapped.length ? ' · ' + mr.unmapped.length + ' xương giữ tên gốc' : '') }));
      }
      anaBody.appendChild(box);
    }
    anaBlock.appendChild(anaBody);
    body.appendChild(anaBlock);

    /* ==== Xuất cho v2fun — tay duỗi ở tư thế nghỉ (vòng Meshy→v2fun,
       2026-12-09) ==== */
    const v2fBlock = U.el('div', { class: 'section-block', style: 'margin-bottom:10px;' });
    v2fBlock.appendChild(U.el('div', { class: 'section-head' }, [U.el('span', { html: U.icon('model') }), U.el('span', { text: 'Xuất cho v2fun — tay duỗi ở tư thế nghỉ' })]));
    const v2fBody = U.el('div', { class: 'section-content' });
    const v2fRow = U.el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;' });
    v2fRow.appendChild(U.el('button', { class: 'btn sm primary grow', text: 'Kiểm tra v2fun', onclick: function () {
      const target = PixiStudio.Viewport && PixiStudio.Viewport.getMainModel ? PixiStudio.Viewport.getMainModel() : null;
      if (!target) { bus.emit('notify', { type: 'warning', title: 'Kiểm tra v2fun', message: 'Chưa có model nào trong scene.' }); return; }
      if (!PixiStudio.SaveManager || !PixiStudio.SaveManager.checkMeshyV2Fun) { bus.emit('notify', { type: 'error', title: 'Kiểm tra v2fun', message: 'SaveManager.checkMeshyV2Fun chưa sẵn sàng.' }); return; }
      const res = PixiStudio.SaveManager.checkMeshyV2Fun(target, { tpose: !!MeshyRigging.v2funTPose, bareNames: !!MeshyRigging.v2funBareNames });
      MeshyRigging.lastV2FunCheck = res;
      MeshyRigging.renderPanel();
      bus.emit('notify', {
        type: res.ok ? 'success' : 'error', title: 'Kiểm tra v2fun — ' + (res.ok ? 'PASS' : 'FAIL'),
        message: res.verdict || res.error || '',
        duration: 12000
      });
    } }));
    v2fRow.appendChild(U.el('button', { class: 'btn sm grow', text: 'Xuất FBX+GLB cho v2fun', title: 'FBX+GLB xuất từ trình duyệt cao 2,00 m do studio chuẩn hóa model về 2,0 m khi import (xem ghi chú dưới). File mẫu script Node giữ cao gốc 1,90/1,70 m.', onclick: function () {
      if (PixiStudio.SaveManager) PixiStudio.SaveManager.save('fbx-meshy-v2fun', { v2funTPose: !!MeshyRigging.v2funTPose, v2funBareNames: !!MeshyRigging.v2funBareNames });
      else bus.emit('notify', { type: 'error', title: 'Meshy→v2fun', message: 'SaveManager chưa sẵn sàng.' });
    } }));
    v2fBody.appendChild(v2fRow);
    /* Tùy chọn v2fun — mặc định CẢ HAI ĐỀU TẮT (xem IMPL-NOTES §2):
       - T-pose TẮT: giữ A-pose gốc (34,9°). v2fun chấp nhận cả A-pose
         lẫn T-pose; T-pose chỉ giúp auto-rig đặt marker chính xác hơn,
         nhưng xoay cả cánh tay + giáp vai nên mặc định không bật.
       - Tên trần TẮT: giữ mixamorig:* như nút Mixamo; chỉ bật để thử
         nghiệm giả thuyết H3 (importer v2fun đọc tên mất dấu ':'). */
    const syncV2FunOpts = function () {
      window.PixiStudio = window.PixiStudio || {};
      PixiStudio.MeshyV2FunOptions = { tpose: !!MeshyRigging.v2funTPose, bareNames: !!MeshyRigging.v2funBareNames };
    };
    const optTPose = U.el('label', { style: 'display:flex;gap:6px;align-items:flex-start;font-size:12px;line-height:1.45;margin-bottom:6px;cursor:pointer;' });
    const cbTPose = U.el('input', { type: 'checkbox' });
    cbTPose.checked = !!MeshyRigging.v2funTPose;
    cbTPose.addEventListener('change', function () { MeshyRigging.v2funTPose = cbTPose.checked; syncV2FunOpts(); });
    optTPose.appendChild(cbTPose);
    optTPose.appendChild(U.el('span', { text: 'T-pose (cho auto-rig v2fun): tay ra ngang 90°, khuỷu duỗi về 5°. Mặc định TẮT — giữ A-pose gốc.' }));
    v2fBody.appendChild(optTPose);
    const optBare = U.el('label', { style: 'display:flex;gap:6px;align-items:flex-start;font-size:12px;line-height:1.45;margin-bottom:6px;cursor:pointer;' });
    const cbBare = U.el('input', { type: 'checkbox' });
    cbBare.checked = !!MeshyRigging.v2funBareNames;
    cbBare.addEventListener('change', function () { MeshyRigging.v2funBareNames = cbBare.checked; syncV2FunOpts(); });
    optBare.appendChild(cbBare);
    optBare.appendChild(U.el('span', { text: 'Tên xương trần (không mixamorig:) — chỉ để thử nghiệm H3. Mặc định TẮT — giữ mixamorig:*.' }));
    v2fBody.appendChild(optBare);
    syncV2FunOpts();
    /* Ghi chú trung thực (R9): không hứa "tay đúng như Mixamo". */
    v2fBody.appendChild(U.el('div', { class: 'dim small', style: 'line-height:1.5;margin-bottom:6px;', text: 'Lưu ý: v2fun dùng skeleton chuẩn không có xương ngón (theo docs v2fun) — file này đã duỗi ngón ở tư thế nghỉ (cong 18–61° về 0°) để tay không bị nắm cục; tay sẽ KHÔNG mở/đóng theo animation v2fun, muốn ngón cử động phải rig thủ công. FBX+GLB xuất từ nút này cao 2,00 m (studio chuẩn hóa mọi model import về 2,0 m); chỉ file mẫu xuất bằng script Node mới giữ cao gốc Boss1 1,90 m / girl 1,70 m. Thử GLB trước, FBX sau (hoặc ngược lại) rồi báo kết quả từng file.' }));
    const vchk = MeshyRigging.lastV2FunCheck;
    if (vchk) {
      const box = U.el('div', { style: 'margin-top:8px;padding:6px 8px;border:1px solid var(--border-soft);border-radius:6px;font-size:12px;line-height:1.55;' });
      box.appendChild(U.el('b', { text: (vchk.ok ? '✓ ' : '✗ ') + (vchk.verdict || vchk.error || '') }));
      if (vchk.v2funReport) {
        const vr = vchk.v2funReport;
        const lines = [];
        if (vr.fingers) lines.push('Ngón: cong tối đa ' + vr.fingers.maxCurlBefore.toFixed(1) + '° → ' + vr.fingers.maxCurlAfter.toFixed(1) + '° (ngưỡng ≤15°)');
        if (vr.wrists) {
          const wl = vr.wrists.sides.Left, wr = vr.wrists.sides.Right;
          if (wl && wl.after && wr && wr.after) lines.push('Cổ tay: swing ' + wl.before.swingDeg.toFixed(1) + '°/' + wr.before.swingDeg.toFixed(1) + '° → ' + wl.after.swingDeg.toFixed(1) + '° · twist ' + wl.before.twistDeg.toFixed(1) + '°/' + wr.before.twistDeg.toFixed(1) + '° → ' + wl.after.twistDeg.toFixed(1) + '°/' + wr.after.twistDeg.toFixed(1) + '°');
        }
        if (vr.strayFix) lines.push('Stray weights: đã gỡ ' + vr.strayFix.totalFixed + ' influence (quy tắc A ' + (vr.strayFix.perRule ? vr.strayFix.perRule.A : '?') + ' + B ' + (vr.strayFix.perRule ? vr.strayFix.perRule.B : '?') + ') · orphan gán lại ' + vr.strayFix.reassigned + '/' + vr.strayFix.orphanVerts);
        if (vr.tpose) lines.push('T-pose: tay ' + vr.tpose.sides.Left.after.armFromDownDeg.toFixed(1) + '° · khuỷu ' + vr.tpose.sides.Left.after.elbowBendDeg.toFixed(1) + '°');
        if (vr.bake) lines.push('Bake: ' + vr.bake.meshes + ' mesh · ' + vr.bake.verts + ' verts · lệch identity ' + vr.bake.maxIdentityDrift);
        if (vr.bakeHeightCheck) lines.push('Cao sau bake: ' + vr.bakeHeightCheck.heightAfterM.toFixed(3) + ' m (trước ' + vr.bakeHeightCheck.heightBeforeM.toFixed(3) + ' m · tỉ lệ ' + vr.bakeHeightCheck.ratio.toFixed(4) + ') · file ≈ ' + vr.bakeHeightCheck.expectedFileHeightM.toFixed(2) + ' m');
        lines.forEach(function (ln) { box.appendChild(U.el('div', { class: 'dim small', text: ln })); });
      }
      if (vchk.afterMap) {
        box.appendChild(U.el('div', { class: 'dim small', text: 'Sau khi map+v2fun: ' + vchk.afterMap.summary + (vchk.afterMap.errors.length ? ' · LỖI: ' + vchk.afterMap.errors.join('; ') : '') }));
      }
      v2fBody.appendChild(box);
    }
    v2fBlock.appendChild(v2fBody);
    body.appendChild(v2fBlock);

    /* ==== Auto-Rigging card ==== */
    const card = U.el('div', { class: 'section-block' }, [
      U.el('div', { class: 'section-head' }, [
        U.el('span', { html: U.icon('rig') }),
        U.el('span', { text: 'Auto-Rigging — Meshy Pipeline' })
      ])
    ]);
    const cc = U.el('div', { class: 'section-content' });

    /* Model preview thumb */
    const previewRow = U.el('div', { style: 'display:flex;gap:10px;align-items:center;margin-bottom:10px;' });
    const thumb = U.el('div', { style: 'width:56px;height:56px;border-radius:10px;background:linear-gradient(150deg,#2c2c40,#1a1a2c);border:1px solid var(--border);display:grid;place-items:center;color:#b79bff;flex:none;' });
    thumb.innerHTML = U.icon(rigged ? 'character' : 'cube', 'ic-lg');
    previewRow.appendChild(thumb);
    const info = U.el('div', { style: 'flex:1;min-width:0;' });
    const model = PixiStudio.Models.getCurrent();
    info.appendChild(U.el('b', { text: rigged ? 'Rigged Model' : (model ? model.name : 'Chưa chọn model'), style: 'font-size:12.5px;display:block;' }));
    info.appendChild(U.el('span', { class: 'dim small', text: MeshyRigging.modelSource }));
    previewRow.appendChild(info);
    cc.appendChild(previewRow);

    /* Rigging type select */
    const rw = U.el('div', { class: 'select-wrap', style: 'margin-bottom:10px;' });
    const sel = U.el('select', { class: 'select', id: 'meshy-rig-type' });
    [['humanoid', 'Humanoid (Mixamo-compatible)'], ['humanoid23', 'Humanoid 23 bones (Studio)'], ['quadruped', 'Quadruped — ⏸ planned']].forEach(function (o) {
      const opt = U.el('option', { value: o[0], text: o[1] });
      if (o[0] === MeshyRigging.rigType) opt.selected = true;
      sel.appendChild(opt);
    });
    sel.addEventListener('change', function () {
      if (sel.value === 'quadruped') {
        bus.emit('notify', { type: 'warning', title: 'Quadruped', message: 'Planned v5.1 — hiện chỉ hỗ trợ Humanoid.' });
        sel.value = MeshyRigging.rigType === 'quadruped' ? 'humanoid' : MeshyRigging.rigType;
        return;
      }
      MeshyRigging.rigType = sel.value;
    });
    rw.appendChild(sel);
    cc.appendChild(rw);

    /* AUTO-RIGGING button lớn kiểu Meshy */
    cc.appendChild(U.el('button', {
      class: 'btn primary lg block' + (MeshyRigging.state === 'rigging' ? '' : ''),
      style: MeshyRigging.state === 'rigging' ? 'opacity:.7;' : '',
      html: MeshyRigging.state === 'rigging'
        ? '<span class="spinner"></span>&nbsp; Rigging…'
        : U.icon('wand') + '&nbsp; Auto-Rigging',
      onclick: function () {
        if (MeshyRigging.state !== 'rigging') MeshyRigging.autoRig();
      }
    }));

    /* Status sau rig */
    if (rigged) {
      const st = U.el('div', { class: 'check-row', style: 'margin-top:10px;' }, [
        U.el('span', { class: 'check', html: U.icon('check', 'ic-sm') }),
        U.el('span', { text: '✓ Auto-Rigging complete — ' + MeshyRigging.boneCount + ' bones' })
      ]);
      cc.appendChild(st);
    }
    card.appendChild(cc);
    body.appendChild(card);

    /* ==== Bone tree ==== */
    if (rigged) {
      const boneSection = U.el('div', { class: 'section-block' }, [
        U.el('div', { class: 'section-head' }, [
          U.el('span', { html: U.icon('rig') }),
          U.el('span', { text: 'Bone Tree (' + MeshyRigging.boneNames.length + ')' })
        ])
      ]);
      const bc = U.el('div', { class: 'section-content', style: 'max-height:180px;overflow-y:auto;' });
      const core = MeshyRigging.boneNames.filter(function (n) {
        return /Hips|Spine|Chest|Neck|Head|Arm|Hand|UpLeg|Leg|Foot|Shoulder|Root/i.test(n) &&
          !/Thumb|Middle|Ring|Index|Pinkie|Toe/i.test(n);
      });
      core.forEach(function (n) {
        bc.appendChild(U.el('div', { class: 'tree-row', style: 'padding:3px 6px;' }, [
          U.el('span', { class: 't-icon', html: U.icon('bone', 'ic-sm') }),
          U.el('span', { class: 't-name', text: n })
        ]));
      });
      boneSection.appendChild(bc);
      body.appendChild(boneSection);

      /* Rigging QA/actions kiểu Tripo: các nút đều tác động lên rig thật,
         không giả lập kết quả cloud. */
      const qaRow = U.el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;margin:8px 0;' });
      qaRow.appendChild(U.el('button', { class: 'btn sm', text: 'Rig QA', onclick: function () {
        const root = PixiStudio.FbxRig && PixiStudio.FbxRig.loaded ? PixiStudio.FbxRig.fbxRoot : (PixiStudio.RigAutoGen.current && PixiStudio.RigAutoGen.current.target);
        let bones = 0, skinned = 0, meshes = 0;
        if (root) root.traverse(function (o) { if (o.isBone) bones++; if (o.isSkinnedMesh) { skinned++; meshes++; } else if (o.isMesh && !(o.userData && o.userData.isBoneVisual)) meshes++; });
        const quality = bones && skinned ? 'Ready for animation' : 'Needs skin binding';
        bus.emit('notify', { type: bones && skinned ? 'success' : 'warning', title: 'Rig QA', message: bones + ' bones · ' + skinned + '/' + meshes + ' skinned mesh · ' + quality });
      }}));
      qaRow.appendChild(U.el('button', { class: 'btn sm', text: 'Skeleton', onclick: function () {
        if (PixiStudio.RigAutoGen && PixiStudio.RigAutoGen.current) PixiStudio.RigAutoGen.toggleVisibility();
        if (PixiStudio.FbxRig && PixiStudio.FbxRig.fbxRoot) PixiStudio.FbxRig.fbxRoot.traverse(function (o) { if (o.isSkeletonHelper) o.visible = !o.visible; });
      }}));
      qaRow.appendChild(U.el('button', { class: 'btn sm', text: 'Re-bind skin', onclick: function () {
        if (PixiStudio.RigAutoGen && PixiStudio.RigAutoGen.rebindSkin) {
          const n = PixiStudio.RigAutoGen.rebindSkin();
          bus.emit('notify', { type: 'success', title: 'Skin re-bound', message: n + ' mesh đã bind lại với skeleton hiện tại.' });
        } else bus.emit('notify', { type: 'warning', title: 'Re-bind skin', message: 'Rig hiện tại là FBX skeleton; dùng clip preview để kiểm tra bind.' });
      }}));
      qaRow.appendChild(U.el('button', { class: 'btn sm', text: 'Export Rig JSON', onclick: function () {
        const src = PixiStudio.FbxRig && PixiStudio.FbxRig.loaded ? PixiStudio.FbxRig.skeleton : (PixiStudio.RigAutoGen.current ? { boneCount: PixiStudio.RigAutoGen.current.boneCount, bones: Object.keys(PixiStudio.RigAutoGen.current.bones) } : null);
        if (src) U.downloadText(JSON.stringify({ format: 'pixi-studio-rig-1', exportedAt: new Date().toISOString(), skeleton: src }, null, 2), 'rig-skeleton.json', 'application/json');
        else bus.emit('notify', { type: 'warning', title: 'Export Rig', message: 'Chưa có skeleton.' });
      }}));
      cc.appendChild(qaRow);
      body.appendChild(U.el('button', {
        class: 'btn accent lg block',
        style: 'margin-bottom:12px;',
        html: U.icon('animation') + '&nbsp; Go to Animation — play clips',
        onclick: function () { PixiStudio.Toolbar.selectTool('animation'); if (PixiStudio.FbxRig.loaded) PixiStudio.FbxRig.play('Running'); }
      }));
    }

    /* Rig Bridge: đổi quy ước giữa Tripo Studio / Meshy Mixamo / Studio Humanoid.
       Cùng một mesh chỉ có một skin active; khi đổi bridge sẽ tháo rig cũ và bind
       lại, tránh hai skeleton dùng chung chồng lên nhau. */
    {
      const bridge = U.el('div', { class: 'section-block', style: 'margin-top:10px;' });
      bridge.appendChild(U.el('div', { class: 'section-head' }, [U.el('span', { html: U.icon('link') }), U.el('span', { text: 'Rig Bridge — Tripo ↔ Meshy' })]));
      const br = U.el('div', { class: 'section-content' });
      const desc = U.el('div', { class: 'dim small', style: 'line-height:1.45;margin-bottom:7px;', text: 'Chọn chuẩn đích để retarget clip/skin. Meshy = Mixamo naming; Tripo Studio = Studio Humanoid. Chỉ một rig active trên mesh tại một thời điểm.' });
      br.appendChild(desc);
      const select = U.el('select', { class: 'select', style: 'margin-bottom:7px;' });
      [['Studio Humanoid', 'Tripo Studio / Studio Humanoid'], ['Mixamo Compatible', 'Meshy / Mixamo Compatible']].forEach(function (o) { select.appendChild(U.el('option', { value: o[0], text: o[1] })); });
      select.value = (PixiStudio.RigAutoGen.current && PixiStudio.RigAutoGen.current.preset) || 'Studio Humanoid';
      br.appendChild(select);
      const row = U.el('div', { style: 'display:flex;gap:5px;flex-wrap:wrap;' });
      row.appendChild(U.el('button', { class: 'btn sm primary grow', text: 'Apply Bridge', onclick: function () {
        const target = PixiStudio.Viewport.getMainModel();
        if (!target || !PixiStudio.RigAutoGen) { bus.emit('notify', { type: 'warning', title: 'Bridge', message: 'Chưa có model active.' }); return; }
        const rig = PixiStudio.RigAutoGen.generate(target, select.value);
        if (rig) {
          if (PixiStudio.Viewport.focusSelected) PixiStudio.Viewport.focusSelected();
          MeshyRigging.state = 'rigged';
          MeshyRigging.boneCount = rig.boneCount;
          MeshyRigging.modelSource = select.value === 'Mixamo Compatible' ? 'Meshy/Mixamo bridge' : 'Tripo Studio bridge';
          MeshyRigging.renderPanel();
          bus.emit('notify', { type: 'success', title: 'Bridge applied', message: select.value + ' · ' + rig.boneCount + ' bone · skin cũ đã tháo trước khi bind lại.' });
        }
      } }));
      row.appendChild(U.el('button', { class: 'btn sm grow', text: 'Bridge QA', onclick: function () {
        const r = PixiStudio.RigAutoGen.current;
        const t = PixiStudio.Viewport.getMainModel();
        let bones = 0, skinned = 0;
        if (t) t.traverse(function (o) { if (o.isBone) bones++; if (o.isSkinnedMesh) skinned++; });
        bus.emit('notify', { type: bones && skinned ? 'success' : 'warning', title: 'Bridge QA', message: 'active=' + (r ? r.preset : 'none') + ' · ' + bones + ' bone · ' + skinned + ' skinned mesh' });
      } }));
      row.appendChild(U.el('button', { class: 'btn sm', text: 'Export Bridge GLB', onclick: function () {
        if (PixiStudio.AnimGLBExport && PixiStudio.AnimGLBExport.exportNow) PixiStudio.AnimGLBExport.exportNow({ preset: select.value, includeFbx: true, includeGlb: true });
        else bus.emit('notify', { type: 'warning', title: 'Export Bridge', message: 'Animation export module chưa sẵn sàng.' });
      } }));
      br.appendChild(row); bridge.appendChild(br); body.appendChild(bridge);
    }

    /* ==== Pipeline info ==== */
    body.appendChild(U.el('div', { class: 'dim small', style: 'line-height:1.6;margin-bottom:12px;padding:0 2px;', html:
      '<b style="color:#b79bff">Rig/Animation Bridge:</b> Upload model → chọn <b>Studio Humanoid</b> hoặc <b>Meshy/Mixamo</b> → ' +
      '<b>Bridge QA</b> → Preview animation → Export GLB/FBX. Chỉ một skeleton active trên mesh; đổi chuẩn sẽ tháo skin cũ và bind lại.' }));
  };

  MeshyRigging.init = function () {
    if (!MeshyRigging._boundEvents) {
      MeshyRigging._boundEvents = true;
      bus.on('rig:created', function (e) {
        MeshyRigging.state = 'rigged';
        MeshyRigging.boneCount = e && e.boneCount || (PixiStudio.RigAutoGen.current && PixiStudio.RigAutoGen.current.boneCount) || 0;
        MeshyRigging.modelSource = e && e.preset ? e.preset : 'Current model';
        MeshyRigging.renderPanel();
      });
      bus.on('rig:autogen', function (e) {
        MeshyRigging.state = 'rigged';
        MeshyRigging.boneCount = e && e.boneCount || 0;
        MeshyRigging.modelSource = e && e.preset ? e.preset : 'Current model';
        MeshyRigging.renderPanel();
      });
      bus.on('skin:bound', function (e) { if (e && e.count) MeshyRigging.state = 'rigged'; MeshyRigging.renderPanel(); });
      /* Mẫu Meshy vừa import xong (nút "Chọn file…" ở preset
         local-file): tự chạy phân tích cấu trúc nếu tên file khớp. */
      bus.on('asset:imported', function (e) {
        if (!MeshyRigging._pendingSample || !e || !e.name) return;
        var preset = null;
        RIG_PRESETS.forEach(function (p) { if (p.id === MeshyRigging._pendingSample) preset = p; });
        MeshyRigging._pendingSample = null;
        if (!preset || !preset.expect) return;
        if (!preset.expect.test(e.name)) {
          bus.emit('notify', { type: 'warning', title: preset.name, message: 'File đã chọn (' + e.name + ') không khớp mẫu ' + (preset.expectLabel || '') + ' — vẫn phân tích thử, kiểm tra lại bảng xương.' });
        }
        setTimeout(function () { MeshyRigging.analyzeCurrentModel(); }, 300);
      });
    }
    MeshyRigging.renderPanel();
  };

  window.PixiStudio.MeshyRigging = MeshyRigging;
})();
