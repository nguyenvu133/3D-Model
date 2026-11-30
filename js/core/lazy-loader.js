/* ============================================================
 * core/lazy-loader.js — Lazy-load các nhóm tính năng nặng
 * (fix lần đầu mở trang nặng 6.32 MB — 2026-11-30)
 *
 * Vấn đề: index.html cũ tải 175 script (~6.20 MB) + 9 CSS ngay lúc
 * mở trang, tất cả đều parser-blocking — mạng chậm là đứng ở splash.
 * Loader này giữ lại core nhẹ (~1.6 MB) để vào màn hình chính nhanh,
 * các nhóm nặng (ARP, Export, AI, ...) nạp sau:
 *   - Nạp nền sau boot (idle, không chặn tương tác), có chip trạng
 *     thái + nút Hủy.
 *   - Nạp theo yêu cầu khi bấm nút (ensure) — bấm lần đầu thì hiện
 *     "Đang tải…" rồi chạy tính năng, không chết lặng, không throw.
 *
 * Thứ tự file TRONG mỗi nhóm = đúng thứ tự trong index.html cũ
 * (vd arp-panel.js trước các tab module) — đừng xáo trộn.
 * URL động gắn ?v=<BUILD> giống tag tĩnh (đọc từ
 * window.__PIXISTUDIO_BUILD hoặc PixiStudio.BUILD — bump-version.js
 * đổi cả 2 chỗ này nên loader luôn khớp bản mới).
 * ============================================================ */
(function () {
  'use strict';

  var PS = window.PixiStudio = window.PixiStudio || {};
  var bus = PS.bus;

  /* ---------- Version cho ?v= (khớp tag tĩnh) ---------- */
  function buildVersion() {
    try {
      if (window.__PIXISTUDIO_BUILD) return String(window.__PIXISTUDIO_BUILD);
      if (PS.BUILD) return String(PS.BUILD);
    } catch (e) { /* bỏ qua */ }
    return '';
  }
  function urlFor(path) {
    var v = buildVersion();
    return v ? path + '?v=' + v : path;
  }

  function notify(type, title, message) {
    try {
      if (bus && typeof bus.emit === 'function') bus.emit('notify', { type: type, title: title, message: message });
    } catch (e) { /* bỏ qua */ }
    try { console.log('[LazyLoader] ' + title + ': ' + message); } catch (e) { /* bỏ qua */ }
  }

  /* ---------- Fallback CDN cho file vendor lazy (y hệt tag tĩnh cũ:
   * local lỗi → jsdelivr → unpkg → reject). File app không fallback
   * (thiếu file app là lỗi deploy, báo thẳng tên file). ---------- */
  var FALLBACKS = {
    'js/vendor/GLTFExporter.js': ['https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/exporters/GLTFExporter.js', 'https://unpkg.com/three@0.128.0/examples/js/exporters/GLTFExporter.js'],
    'js/vendor/OBJExporter.js': ['https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/exporters/OBJExporter.js', 'https://unpkg.com/three@0.128.0/examples/js/exporters/OBJExporter.js'],
    'js/vendor/STLExporter.js': ['https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/exporters/STLExporter.js', 'https://unpkg.com/three@0.128.0/examples/js/exporters/STLExporter.js'],
    'js/vendor/OBJLoader.js': ['https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/OBJLoader.js', 'https://unpkg.com/three@0.128.0/examples/js/loaders/OBJLoader.js'],
    'js/vendor/MTLLoader.js': ['https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/MTLLoader.js', 'https://unpkg.com/three@0.128.0/examples/js/loaders/MTLLoader.js'],
    'js/vendor/STLLoader.js': ['https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/STLLoader.js', 'https://unpkg.com/three@0.128.0/examples/js/loaders/STLLoader.js']
  };

  /* ---------- Định nghĩa nhóm (thứ tự file = thứ tự index.html cũ) ----------
   * page: id trang toolbar tương ứng — sau khi nhóm nạp xong mà trang
   * đó đang mở thì render lại để nội dung hiện ra.
   * deps: nhóm phải nạp trước (vd ARP xuất FBX cần FBXBinary ở export).
   * onReady: chạy 1 lần duy nhất sau khi nhóm nạp xong (init các module
   * mà App.boot() trước đây gọi ở step 60 — giờ boot bỏ qua vì chưa nạp). */
  var GROUPS = {
    'export': {
      label: 'Export / Save',
      page: 'export',
      files: [
        'js/vendor/GLTFExporter.js', 'js/vendor/OBJExporter.js', 'js/vendor/STLExporter.js',
        'js/exporter/exporter.js', 'js/exporter/anim-glb-export.js',
        'js/exporter/fbx-binary.js', 'js/exporter/mixamo-validator.js',
        'js/exporter/mixamo-safe-export.js', 'js/exporter/glb-writer.js',
        'js/exporter/zip-writer.js', 'js/exporter/save-manager.js',
        'js/exporter/golden-standard-export.js', 'js/exporter/export-presets.js'
      ],
      onReady: function () {
        if (PS.Exporter && typeof PS.Exporter.init === 'function') PS.Exporter.init();
        if (PS.SaveManager && typeof PS.SaveManager.init === 'function') PS.SaveManager.init();
      }
    },
    'arp': {
      label: 'Auto Rig Pro',
      page: null,
      deps: ['export'],
      files: [
        'js/rig/auto-rig-pro.js', 'js/ui/arp-panel.js',
        'js/rig/arp-plugins.js', 'js/rig/arp-plugin-modelstats.js',
        'js/rig/arp-automatch.js', 'js/rig/arp-restpose.js',
        'js/rig/arp-animal-presets.js', 'js/rig/arp-smart.js',
        'js/rig/arp-decimate.js', 'js/rig/arp-remap.js',
        'js/rig/arp-retarget-scale.js', 'js/rig/arp-export.js',
        'js/rig/arp-quickrig.js', 'js/rig/arp-constraints.js',
        'js/rig/arp-qr3-pose.js', 'js/rig/arp-qr3-keyframe.js',
        'js/rig/arp-anim-compression.js', 'js/rig/arp-qr3-advik.js',
        'js/rig/arp-qr3-gizmo.js', 'js/rig/arp-qr3-face.js',
        'js/rig/arp-qr3-prop.js', 'js/rig/arp-qr3-history.js',
        'js/rig/arp-qr3-liveretarget.js', 'js/rig/arp-boneshape.js',
        'js/rig/arp-autofix.js', 'js/rig/arp-plugin-mixamorig.js',
        'js/rig/arp-riglayers.js', 'js/rig/arp-validate.js',
        'js/rig/arp-vp-core.js', 'js/rig/arp-shared-skeleton.js',
        'js/rig/arp-vp-skeleton.js', 'js/rig/arp-vp-labels.js',
        'js/rig/arp-vp-ik.js', 'js/rig/arp-vp-select.js',
        'js/rig/arp-vp-trails.js', 'js/rig/arp-vp-measure.js',
        'js/rig/arp-vp-presets.js', 'js/ui/arp-vp-toolbar.js',
        'js/rig/arp-clipbind.js', 'js/rig/arp-animator.js',
        'js/rig/arp-mirror.js', 'js/rig/arp-roll.js',
        'js/rig/arp-sync-clips.js', 'js/rig/arp-export-sync.js',
        'js/rig/arp-sync-control.js', 'js/rig/arp-sync-history.js',
        'js/rig/arp-sync-viewport.js', 'js/rig/arp-anim-video.js'
      ],
      onReady: function () {
        /* Bấm chọn xương trong viewport (trước đây App.boot step 38
           gọi — giờ nhóm arp nạp sau boot nên gọi lại ở đây; init đã
           có guard chống gọi 2 lần). */
        if (PS.ArpVpSelect && typeof PS.ArpVpSelect.init === 'function') {
          try { PS.ArpVpSelect.init(); } catch (e) { /* bỏ qua */ }
        }
      }
    },
    'ai': {
      label: 'AI Panel',
      page: 'ai',
      files: [
        'js/ai/local-autogen.js', 'js/ai/tripo-adapter.js',
        'js/ai/meshy-adapter.js', 'js/ai/ai-panel.js'
      ],
      onReady: function () {
        if (PS.AIPanel && typeof PS.AIPanel.init === 'function') PS.AIPanel.init();
        /* AI dot ở status bar (Topbar.updateStatus đọc PixiStudio.AI —
           lúc boot AI chưa nạp nên dot ở mặc định; nạp xong thì vẽ lại). */
        if (PS.Topbar && typeof PS.Topbar.updateStatus === 'function') {
          try { PS.Topbar.updateStatus(); } catch (e) { /* bỏ qua */ }
        }
      }
    },
    'anim': {
      label: 'Animation',
      page: 'animation',
      files: [
        'js/animation/animate-studio.js', 'js/animation/m2m-motion.js',
        'js/animation/mesh2motion-studio.js', 'js/animation/anim-auto-gen.js',
        'js/animation/ik-solver.js', 'js/animation/anim-blender.js',
        'js/animation/anim-layers.js', 'js/animation/anim-curves.js',
        'js/animation/anim-blendtree.js', 'js/animation/anim-statemachine.js',
        'js/animation/anim-graph-store.js', 'js/animation/anim-graph-editor.js',
        'js/animation/anim-graph-asset-preview.js', 'js/animation/pose-library.js',
        'js/animation/anim-queue.js', 'js/animation/anim-prompt.js',
        'js/animation/motion-library.js', 'js/animation/fbx-rig-import.js'
      ],
      onReady: function () {
        if (PS.AnimAutoGen && typeof PS.AnimAutoGen.renderPanel === 'function') PS.AnimAutoGen.renderPanel();
      }
    },
    'scene': {
      label: 'Scene',
      page: 'scene',
      files: [
        'js/scene/scene-manager.js', 'js/scene/scene-prefab.js',
        'js/scene/scene-templates.js', 'js/scene/scene-lightbake.js',
        'js/scene/scene-culling.js', 'js/scene/scene-director.js',
        'js/scene/scene-streaming.js', 'js/scene/scene-diff.js',
        'js/scene/scene-validate.js'
      ],
      onReady: null
    },
    'physics': {
      label: 'Physics',
      page: null,
      files: [
        'js/physics/physics-engine.js', 'js/physics/physics-ragdoll.js',
        'js/physics/physics-manager.js', 'js/physics/physics-panel.js'
      ],
      onReady: null
    },
    'rigging': {
      label: 'Rigging',
      page: 'rig',
      files: [
        'js/rigging/skeleton.js', 'js/rigging/rig-manager.js',
        'js/rigging/bone-editor.js', 'js/rigging/rig-auto-gen.js',
        'js/rigging/mixamo-skeleton-data.js', 'js/rigging/mixamo-skeleton.js',
        'js/rigging/creature-rigs.js', 'js/rigging/rig-oneclick.js',
        'js/rigging/meshy-rigging.js', 'js/rigging/character-controller.js'
      ],
      onReady: function () {
        if (PS.RigAutoGen && typeof PS.RigAutoGen.renderPanel === 'function') PS.RigAutoGen.renderPanel();
        if (PS.MeshyRigging && typeof PS.MeshyRigging.init === 'function') PS.MeshyRigging.init();
      }
    },
    'assets-extra': {
      label: 'Asset Library mở rộng',
      page: null,
      files: [
        'js/assets/fbx-import.js',
        'js/assets/asset-library-preview.js'
      ],
      onReady: null
    },
    'loaders-extra': {
      label: 'Loader OBJ/STL',
      page: null,
      files: [
        'js/vendor/OBJLoader.js', 'js/vendor/MTLLoader.js',
        'js/vendor/STLLoader.js'
      ],
      onReady: null
    },
    'characters': {
      label: 'Nhân vật mẫu',
      page: null,
      /* LƯU Ý: js/characters/coco.js KHÔNG có trong nhóm — file đó 404
         trên GitHub, tag tĩnh cũ trong index.html vẫn giữ nguyên (đừng
         đưa vào đây, đừng xóa tag khi chưa có duyệt riêng). */
      files: ['js/characters/thandieu.js', 'js/characters/hy3d.js'],
      onReady: null
    },
    'pixi': {
      label: 'Hiệu ứng PixiJS',
      page: null,
      files: ['js/vendor/pixi-7.4.3.min.js'],
      onReady: function () {
        if (PS.RendererManager && typeof PS.RendererManager._activatePixiOverlay === 'function') {
          try { PS.RendererManager._activatePixiOverlay(); } catch (e) { /* bỏ qua */ }
        }
      }
    },
    'mapeditor': {
      label: 'Cầu nối Map Editor',
      page: null,
      files: [
        'js/mapeditor/core/SceneData.js', 'js/mapeditor/link/SharedScene.js',
        'js/mapeditor/editor/Placement.js'
      ],
      onReady: null
    }
  };

  /* Thứ tự nạp nền sau boot: tính năng dùng nhiều nhất trước, cầu nối
     Map Editor + hiệu ứng bụi cuối cùng. */
  var BACKGROUND_ORDER = ['export', 'arp', 'ai', 'anim', 'scene', 'physics',
    'rigging', 'assets-extra', 'loaders-extra', 'characters', 'pixi', 'mapeditor'];

  /* ---------- Trạng thái ---------- */
  var state = {};    /* name -> 'idle' | 'loading' | 'loaded' | 'failed' */
  var pending = {};  /* name -> Promise đang nạp */
  var inited = {};   /* name -> true (onReady đã chạy 1 lần) */
  var progressCbs = [];
  var bg = {
    running: false, cancelled: false, queue: [],
    totalFiles: 0, doneFiles: 0, startedAt: 0, currentGroup: null, currentFile: null
  };

  function groupLabel(name) {
    return (GROUPS[name] && GROUPS[name].label) || name;
  }
  function emitProgress(info) {
    for (var i = 0; i < progressCbs.length; i++) {
      try { progressCbs[i](info); } catch (e) { /* bỏ qua */ }
    }
  }

  /* ---------- Nạp 1 file script (tuần tự, giữ thứ tự) ----------
   * BỀN KHI TẢI (user 2026-11-30 ~23:08: lỗi load 6.2 MB lặp lại):
   * mỗi lần tải có timeout 30s (mặc định, chỉnh qua
   * window.__LAZYLOAD_SCRIPT_TIMEOUT_MS khi kiểm thử) — request treo
   * không lỗi/không về thì fail nhanh thay vì kẹt vĩnh viễn; fail thì
   * loadFileWithFallback thử CDN (file vendor), hết chuỗi thì nhóm
   * 'failed' và lần bấm sau retry lại được (pending đã dọn). */
  function scriptTimeoutMs() {
    try {
      var v = window.__LAZYLOAD_SCRIPT_TIMEOUT_MS;
      if (typeof v === 'number' && v > 0) return v;
    } catch (e) { /* bỏ qua */ }
    return 30000;
  }
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.async = false; /* giữ thứ tự thực thi với script động khác */
      s.src = src;
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        try { if (s.parentNode) s.parentNode.removeChild(s); } catch (e) { /* bỏ qua */ }
        reject(new Error('Tải script quá lâu (timeout): ' + src));
      }, scriptTimeoutMs());
      s.onload = function () { if (done) return; done = true; clearTimeout(timer); resolve(); };
      s.onerror = function () { if (done) return; done = true; clearTimeout(timer); reject(new Error('Không tải được script: ' + src)); };
      document.head.appendChild(s);
    });
  }
  function loadFileWithFallback(path) {
    var urls = [urlFor(path)].concat(FALLBACKS[path] || []);
    function attempt(i) {
      if (i >= urls.length) return Promise.reject(new Error('Không tải được file: ' + path));
      return loadScript(urls[i]).catch(function () { return attempt(i + 1); });
    }
    return attempt(0);
  }

  /* ---------- Nạp 1 nhóm (cache + dedupe + deps) ---------- */
  function loadGroup(name) {
    var g = GROUPS[name];
    if (!g) return Promise.reject(new Error('Nhóm lazy-load không tồn tại: ' + name));
    if (state[name] === 'loaded') return Promise.resolve();
    if (pending[name]) return pending[name];
    state[name] = 'loading';
    var chain = Promise.resolve();
    (g.deps || []).forEach(function (dep) {
      chain = chain.then(function () { return loadGroup(dep); });
    });
    g.files.forEach(function (f) {
      chain = chain.then(function () {
        bg.currentGroup = name;
        bg.currentFile = f;
        emitProgress({ type: 'file-start', group: name, file: f, doneFiles: bg.doneFiles, totalFiles: bg.totalFiles });
        return loadFileWithFallback(f).then(function () {
          bg.doneFiles++;
          emitProgress({ type: 'file-done', group: name, file: f, doneFiles: bg.doneFiles, totalFiles: bg.totalFiles });
        });
      });
    });
    chain = chain.then(function () {
      state[name] = 'loaded';
      runOnReady(name);
    }).catch(function (err) {
      state[name] = 'failed';
      throw err;
    });
    /* dọn pending để lần sau retry được (file đã nạp rồi thì chạy lại
       cũng chỉ định nghĩa lại namespace — chấp nhận được ở đường retry). */
    pending[name] = chain.then(function (v) { delete pending[name]; return v; },
      function (err) { delete pending[name]; throw err; });
    return pending[name];
  }

  /* Chạy onReady 1 lần duy nhất + render lại trang toolbar đang mở. */
  function runOnReady(name) {
    if (inited[name]) return;
    inited[name] = true;
    var g = GROUPS[name];
    if (!g) return;
    if (typeof g.onReady === 'function') {
      try { g.onReady(); } catch (e) { console.error('[LazyLoader] onReady lỗi (' + name + '):', e); }
    }
    if (g.page) refreshPage(g.page);
  }
  function refreshPage(pageId) {
    try {
      if (PS.Toolbar && PS.Toolbar.activeTool === pageId && typeof PS.Toolbar.renderPage === 'function') {
        PS.Toolbar.renderPage(pageId);
      }
    } catch (e) { /* bỏ qua */ }
  }

  /* ---------- Nạp theo yêu cầu (bấm nút) ----------
   * Nhóm đã nạp → chạy fn ngay. Chưa nạp → báo "Đang tải…", nạp xong
   * mới chạy fn. Lỗi → notify rõ tên file rồi RESOLVE (không reject).
   * KHÔNG reject là cố ý (fix 2026-11-30 ~23:5x, phát hiện từ probe
   * case D): mọi call-site của ensure()/ensureAll() đều fire-and-
   * forget (onClick, render guard, keydown — ~15 chỗ, không chỗ nào
   * .catch() hay await), nên reject sẽ thành unhandled rejection →
   * pageerror mỗi khi 1 nhóm tải lỗi dưới mạng chập chờn. Ai cần xử
   * lý lỗi thì dùng loadGroup()/loadGroups() (vẫn reject như cũ). */
  function ensure(group, fn, opts) {
    opts = opts || {};
    if (state[group] === 'loaded') {
      try {
        var r = fn ? fn() : undefined;
        return Promise.resolve(r);
      } catch (e) {
        notify('error', 'Lỗi', (e && e.message) || String(e));
        return Promise.resolve(undefined);
      }
    }
    if (state[group] !== 'loading' && !opts.silent) {
      notify('info', 'Đang tải…', 'Đang tải ' + groupLabel(group) + ' — xong sẽ chạy ngay.');
    }
    return loadGroup(group).then(function () {
      try { return fn ? fn() : undefined; }
      catch (e) { notify('error', 'Lỗi', (e && e.message) || String(e)); return undefined; }
    }).catch(function (err) {
      notify('error', 'Tải thất bại', (err && err.message) || String(err));
      return undefined;
    });
  }
  function ensureAll(groups, fn, opts) {
    var chain = Promise.resolve();
    (groups || []).forEach(function (g) {
      chain = chain.then(function () { return loadGroup(g); });
    });
    return chain.then(function () {
      try { return fn ? fn() : undefined; }
      catch (e) { notify('error', 'Lỗi', (e && e.message) || String(e)); return undefined; }
    }).catch(function (err) {
      notify('error', 'Tải thất bại', (err && err.message) || String(err));
      return undefined;
    });
  }

  /* ---------- Nạp nền sau boot (idle, có chip + nút Hủy) ---------- */
  function scheduleIdle(fn) {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(function () { fn(); }, { timeout: 2000 });
    } else {
      setTimeout(fn, 50);
    }
  }

  var chipEl = null;
  function chip() {
    if (chipEl) return chipEl;
    var el = document.createElement('div');
    el.id = 'lazyload-chip';
    el.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:9000;min-width:230px;max-width:300px;' +
      'background:rgba(20,22,34,.94);color:#eef1f8;border:1px solid #3a4060;border-radius:10px;' +
      'padding:9px 11px;font:12px/1.5 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.45);';
    el.innerHTML =
      '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">' +
      '<b id="lazyload-chip-title" style="font-size:12px;">Đang tải thêm tính năng…</b>' +
      '<button id="lazyload-chip-cancel" style="flex:none;padding:2px 9px;border-radius:6px;border:1px solid #666;background:transparent;color:#eef1f8;cursor:pointer;font-size:12px;">Hủy</button>' +
      '</div>' +
      '<div style="height:6px;background:#2c3350;border-radius:3px;margin:7px 0 5px;overflow:hidden;">' +
      '<div id="lazyload-chip-bar" style="height:100%;width:0%;background:#713bff;border-radius:3px;transition:width .2s;"></div>' +
      '</div>' +
      '<div id="lazyload-chip-detail" style="opacity:.85;font-size:11px;">Chuẩn bị…</div>';
    var cancelBtn = el.querySelector('#lazyload-chip-cancel');
    if (cancelBtn) cancelBtn.addEventListener('click', function () { cancelBackground(); });
    document.body.appendChild(el);
    chipEl = el;
    return el;
  }
  function updateChip() {
    if (!chipEl) return;
    var total = bg.totalFiles, done = bg.doneFiles;
    var pct = total ? Math.round(done / total * 100) : 100;
    var bar = chipEl.querySelector('#lazyload-chip-bar');
    if (bar) bar.style.width = pct + '%';
    var detail = chipEl.querySelector('#lazyload-chip-detail');
    if (detail) {
      var eta = '';
      if (done > 0 && total > done) {
        var elapsed = (Date.now() - bg.startedAt) / 1000;
        var left = Math.max(0, Math.round(elapsed / done * (total - done)));
        eta = ' · còn ~' + (left >= 60 ? Math.round(left / 60) + ' phút' : left + 's');
      }
      var fileName = bg.currentFile ? bg.currentFile.split('/').pop() : '';
      detail.textContent = pct + '% · ' + (bg.currentGroup ? groupLabel(bg.currentGroup) : '') +
        ' (' + done + '/' + total + ' file)' + (fileName ? ' · ' + fileName : '') + eta;
    }
  }
  function hideChip() {
    if (chipEl && chipEl.parentNode) chipEl.parentNode.removeChild(chipEl);
    chipEl = null;
  }

  function startBackground() {
    if (bg.running) return;
    bg.running = true;
    bg.cancelled = false;
    bg.queue = BACKGROUND_ORDER.filter(function (n) { return state[n] !== 'loaded'; });
    bg.totalFiles = 0;
    bg.queue.forEach(function (n) { bg.totalFiles += (GROUPS[n] ? GROUPS[n].files.length : 0); });
    bg.doneFiles = 0;
    bg.startedAt = Date.now();
    bg.currentGroup = null;
    bg.currentFile = null;
    if (!bg.totalFiles) { bg.running = false; return; }
    chip();
    updateChip();
    stepBackground();
  }
  function stepBackground() {
    if (bg.cancelled) { bg.running = false; hideChip(); return; }
    var next = bg.queue.shift();
    if (!next) {
      bg.running = false;
      hideChip();
      return;
    }
    scheduleIdle(function () {
      if (bg.cancelled) { bg.running = false; hideChip(); return; }
      loadGroup(next).catch(function (err) {
        /* 1 nhóm lỗi không chặn các nhóm khác — ghi log rồi đi tiếp. */
        console.error('[LazyLoader] nhóm ' + next + ' lỗi:', err);
      }).then(function () {
        updateChip();
        stepBackground();
      });
    });
  }
  function cancelBackground() {
    /* Dừng sau nhóm đang nạp (script đang tải dở không hủy ngang được
       an toàn — để nó chạy xong rồi dừng, các tính năng vẫn nạp được
       khi bấm dùng). */
    bg.cancelled = true;
    bg.running = false;
    hideChip();
    notify('info', 'Đã hủy tải nền', 'Các tính năng sẽ tự tải khi bạn bấm dùng.');
  }

  var Loader = {
    GROUPS: GROUPS,
    BACKGROUND_ORDER: BACKGROUND_ORDER,
    loadGroup: loadGroup,
    loadGroups: function (names) {
      var chain = Promise.resolve();
      (names || []).forEach(function (n) { chain = chain.then(function () { return loadGroup(n); }); });
      return chain;
    },
    ensure: ensure,
    ensureAll: ensureAll,
    isLoaded: function (name) { return state[name] === 'loaded'; },
    isLoading: function (name) { return state[name] === 'loading'; },
    getState: function (name) { return state[name] || 'idle'; },
    onProgress: function (cb) {
      if (typeof cb === 'function') progressCbs.push(cb);
      return function () {
        var i = progressCbs.indexOf(cb);
        if (i !== -1) progressCbs.splice(i, 1);
      };
    },
    startBackground: startBackground,
    cancelBackground: cancelBackground,
    _test: {
      GROUPS: GROUPS,
      FALLBACKS: FALLBACKS,
      state: state,
      pending: pending,
      bg: bg,
      buildVersion: buildVersion,
      urlFor: urlFor,
      loadScript: loadScript,
      scriptTimeoutMs: scriptTimeoutMs,
      loadFileWithFallback: loadFileWithFallback
    }
  };

  PS.LazyLoader = Loader;
})();
