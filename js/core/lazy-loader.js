/* ============================================================
 * core/lazy-loader.js — Lazy-load các nhóm tính năng nặng
 * (2026-12-01 — fix chip tải nền đơ đứng hình trên mạng chậm: chip cập
 * nhật theo từng file; ETA trung thực theo tốc độ gần đây, không hiện
 * số giả khi chậm; tự tạm dừng tải nền khi mạng chết/chậm + nút Tải
 * tiếp; Hủy/tạm dừng thì nhóm dừng sau file đang tải, không chạy tới
 * hết nhóm; bấm dùng tính năng vẫn tải được nhóm đó.)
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
    running: false, cancelled: false, paused: false, queue: [],
    totalFiles: 0, doneFiles: 0, startedAt: 0, currentGroup: null, currentFile: null,
    /* Chống kẹt chip (2026-12-01): đếm lỗi file liên tiếp + mốc lần xong
       file gần nhất (để tự tạm dừng khi mạng chết/chậm); recentDone =
       mốc thời gian ≤6 lần xong file gần nhất (tính ETA theo tốc độ
       gần đây, không dùng tốc độ trung bình từ lúc bắt đầu). */
    consecFails: 0, lastDoneAt: 0, recentDone: [],
    signal: null /* {aborted:false} của nhóm đang nạp nền — Hủy/tạm dừng
                    thì nhóm dừng sau file đang tải, không chạy tới hết nhóm. */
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
  /* ---------- Ngưỡng chống kẹt (chỉnh qua window.__LAZYLOAD_* khi kiểm thử) ----------
   * stallMs: không file nào xong trong từng này thì mạng coi như chết.
   * maxConsecFails: từng này file lỗi liên tiếp thì mạng coi như chết.
   * watchdogMs: chu kỳ soi. slowGapMs: không xong file trong từng này
   * thì chip hết hiện ETA (đang chờ mạng). maxEtaSec: ETA ước tính quá
   * từng này thì chip chỉ nói "mạng rất chậm", không bịa số "~N phút". */
  function optMs(name, def) {
    try {
      var v = window[name];
      if (typeof v === 'number' && v > 0) return v;
    } catch (e) { /* bỏ qua */ }
    return def;
  }
  function stallMs() { return optMs('__LAZYLOAD_STALL_MS', 90000); }
  function maxConsecFails() { return optMs('__LAZYLOAD_MAX_CONSEC_FAILS', 3); }
  function watchdogMs() { return optMs('__LAZYLOAD_WATCHDOG_MS', 5000); }
  function slowGapMs() { return optMs('__LAZYLOAD_SLOW_GAP_MS', 20000); }
  function maxEtaSec() { return optMs('__LAZYLOAD_MAX_ETA_S', 300); }
  function fmtDur(sec) {
    sec = Math.max(0, Math.round(sec));
    if (sec >= 60) return Math.floor(sec / 60) + ' phút ' + (sec % 60) + 's';
    return sec + 's';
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

  /* ---------- Nạp 1 nhóm (cache + dedupe + deps) ----------
   * opts.signal: {aborted} của tải nền — Hủy/tự tạm dừng thì nhóm dừng
   * sau file đang tải (không chạy tới hết nhóm). Đường ensure() không
   * truyền signal nên không bị dừng. */
  function loadGroup(name, opts) {
    var g = GROUPS[name];
    if (!g) return Promise.reject(new Error('Nhóm lazy-load không tồn tại: ' + name));
    if (state[name] === 'loaded') return Promise.resolve();
    if (pending[name]) return pending[name];
    opts = opts || {};
    var signal = opts.signal || null;
    function aborted() { return !!(signal && signal.aborted); }
    state[name] = 'loading';
    var chain = Promise.resolve();
    (g.deps || []).forEach(function (dep) {
      chain = chain.then(function () {
        if (aborted()) return Promise.reject(new Error('Đã dừng tải nền: ' + name));
        return loadGroup(dep, opts);
      });
    });
    g.files.forEach(function (f) {
      chain = chain.then(function () {
        if (aborted()) return Promise.reject(new Error('Đã dừng tải nền: ' + name));
        bg.currentGroup = name;
        bg.currentFile = f;
        emitProgress({ type: 'file-start', group: name, file: f, doneFiles: bg.doneFiles, totalFiles: bg.totalFiles });
        return loadFileWithFallback(f).then(function () {
          bg.doneFiles++;
          bg.consecFails = 0;
          bg.lastDoneAt = Date.now();
          bg.recentDone.push(bg.lastDoneAt);
          if (bg.recentDone.length > 6) bg.recentDone.shift();
          emitProgress({ type: 'file-done', group: name, file: f, doneFiles: bg.doneFiles, totalFiles: bg.totalFiles });
        }, function (err) {
          /* Đếm lỗi file liên tiếp (mọi đường nạp đều đếm — bằng chứng
             mạng chết là chung; watchdog chỉ soi khi tải nền đang chạy). */
          bg.consecFails++;
          throw err;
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

  /* Nạp theo yêu cầu: nhóm bị dừng giữa chừng do tải nền tự tạm dừng /
     Hủy (lỗi 'Đã dừng tải nền') thì thử lại ngay 1 lần — đó là dừng có
     chủ ý của tải nền, không phải lỗi mạng; bấm dùng phải chạy được. */
  function loadForEnsure(group) {
    return loadGroup(group).catch(function (err) {
      if (err && String(err.message || '').indexOf('Đã dừng tải nền') === 0) return loadGroup(group);
      throw err;
    });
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
    return loadForEnsure(group).then(function () {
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
      chain = chain.then(function () { return loadForEnsure(g); });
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
  var chipMode = null; /* 'loading' | 'paused' */
  function chip() {
    if (chipEl) return chipEl;
    var el = document.createElement('div');
    el.id = 'lazyload-chip';
    el.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:9000;min-width:230px;max-width:300px;' +
      'background:rgba(20,22,34,.94);color:#eef1f8;border:1px solid #3a4060;border-radius:10px;' +
      'padding:9px 11px;font:12px/1.5 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.45);';
    /* 1 listener duy nhất (delegate): renderChipInner() vẽ lại innerHTML
       khi đổi chế độ nên không gắn listener riêng từng nút. */
    el.addEventListener('click', function (e) {
      var id = e.target && e.target.id;
      if (id === 'lazyload-chip-cancel') cancelBackground();
      else if (id === 'lazyload-chip-resume') resumeBackground();
    });
    document.body.appendChild(el);
    chipEl = el;
    renderChipInner('loading');
    return el;
  }
  /* Vẽ lại khung chip theo chế độ (chỉ gọi khi đổi chế độ — cập nhật
     %/tên file hằng ngày dùng updateChip, không vẽ lại cả khung). */
  function renderChipInner(mode) {
    if (!chipEl) return;
    chipMode = mode;
    var buttons;
    var title;
    if (mode === 'paused') {
      title = 'Mạng chậm — đã tạm dừng tải nền';
      buttons =
        '<button id="lazyload-chip-resume" style="flex:1;padding:4px 9px;border-radius:6px;border:1px solid #713bff;background:#713bff;color:#fff;cursor:pointer;font-size:12px;">Tải tiếp</button>' +
        '<button id="lazyload-chip-cancel" style="flex:1;padding:4px 9px;border-radius:6px;border:1px solid #666;background:transparent;color:#eef1f8;cursor:pointer;font-size:12px;">Hủy</button>';
      chipEl.innerHTML =
        '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">' +
        '<b id="lazyload-chip-title" style="font-size:12px;">' + title + '</b>' +
        '</div>' +
        '<div style="display:flex;gap:8px;margin-top:8px;">' + buttons + '</div>' +
        '<div style="height:6px;background:#2c3350;border-radius:3px;margin:7px 0 5px;overflow:hidden;">' +
        '<div id="lazyload-chip-bar" style="height:100%;width:0%;background:#713bff;border-radius:3px;transition:width .2s;"></div>' +
        '</div>' +
        '<div id="lazyload-chip-detail" style="opacity:.85;font-size:11px;">Chuẩn bị…</div>';
    } else {
      title = 'Đang tải thêm tính năng…';
      buttons =
        '<button id="lazyload-chip-cancel" style="flex:none;padding:2px 9px;border-radius:6px;border:1px solid #666;background:transparent;color:#eef1f8;cursor:pointer;font-size:12px;">Hủy</button>';
      chipEl.innerHTML =
        '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">' +
        '<b id="lazyload-chip-title" style="font-size:12px;">' + title + '</b>' +
        buttons +
        '</div>' +
        '<div style="height:6px;background:#2c3350;border-radius:3px;margin:7px 0 5px;overflow:hidden;">' +
        '<div id="lazyload-chip-bar" style="height:100%;width:0%;background:#713bff;border-radius:3px;transition:width .2s;"></div>' +
        '</div>' +
        '<div id="lazyload-chip-detail" style="opacity:.85;font-size:11px;">Chuẩn bị…</div>';
    }
    updateChip();
  }
  /* ETA theo tốc độ HOÀN THÀNH GẦN ĐÂY (≤6 file gần nhất), hoặc null khi
     chưa đủ mẫu. Không dùng tốc độ trung bình từ lúc bắt đầu — mạng sập
     giữa chừng thì số cũ thành số nói dối (vd "~49s" lúc mạng 68 B/s). */
  function recentEtaSec() {
    var t = bg.recentDone;
    if (t.length < 2) return null;
    var span = (t[t.length - 1] - t[0]) / 1000;
    if (span < 1) return null; /* xong quá nhanh/chưa đủ mẫu — chưa ước tính */
    var rate = (t.length - 1) / span; /* file/giây */
    if (!(rate > 0)) return null;
    var remain = bg.totalFiles - bg.doneFiles;
    if (remain <= 0) return 0;
    return remain / rate;
  }
  /* ETA trung thực (2026-12-01): khi quá chậm (không file nào xong
     >slowGapMs, hoặc ETA >5 phút) thì KHÔNG hiện "~Ns" nữa — chỉ hiện
     thời gian đã trôi + "mạng rất chậm"/"đang chờ mạng". */
  function updateChip() {
    if (!chipEl) return;
    var total = bg.totalFiles, done = bg.doneFiles;
    var pct = total ? Math.round(done / total * 100) : 100;
    var bar = chipEl.querySelector('#lazyload-chip-bar');
    if (bar) bar.style.width = pct + '%';
    var detail = chipEl.querySelector('#lazyload-chip-detail');
    if (!detail) return;
    var now = Date.now();
    var elapsed = Math.max(0, Math.round((now - bg.startedAt) / 1000));
    var fileName = bg.currentFile ? bg.currentFile.split('/').pop() : '';
    var head = pct + '% · ' + (bg.currentGroup ? groupLabel(bg.currentGroup) : '') +
      ' (' + done + '/' + total + ' file)' + (fileName ? ' · ' + fileName : '');
    if (bg.paused) {
      detail.textContent = head + ' · đã ' + fmtDur(elapsed) + ' — mạng chậm, đã tạm dừng.';
      return;
    }
    var gapMs = slowGapMs();
    if (done <= 0) {
      detail.textContent = head + (elapsed * 1000 >= gapMs
        ? ' · đang chờ file đầu tiên… (đã ' + fmtDur(elapsed) + ')' : '');
      return;
    }
    if (now - bg.lastDoneAt >= gapMs) {
      detail.textContent = head + ' · đang chờ mạng… (đã ' + fmtDur(elapsed) + ')';
      return;
    }
    var eta = recentEtaSec();
    if (eta === null) {
      detail.textContent = head + ' · đã ' + fmtDur(elapsed);
    } else if (eta > maxEtaSec()) {
      detail.textContent = head + ' · mạng rất chậm (đã ' + fmtDur(elapsed) + ')';
    } else {
      detail.textContent = head + ' · còn ~' + fmtDur(eta);
    }
  }
  /* Chip cập nhật theo TỪNG file (2026-12-01 — trước đây chỉ cập nhật
     sau mỗi NHÓM nên nhóm lớn như arp 48 file làm chip đứng yên nhiều
     phút, trông như đơ). */
  progressCbs.push(function () { updateChip(); });
  function hideChip() {
    if (chipEl && chipEl.parentNode) chipEl.parentNode.removeChild(chipEl);
    chipEl = null;
    chipMode = null;
  }

  /* ---------- Canh mạng chết/chậm khi tải nền (2026-12-01) ----------
   * Watchdog chạy mỗi vài giây trong lúc tải nền đang chạy: tự tạm dừng
   * khi (a) N file lỗi liên tiếp, hoặc (b) không file nào xong trong
   * stallMs. Chỉ soi tải nền — đường ensure() không bị dừng (nó chỉ
   * góp số liệu lỗi/xong chung). */
  var watchTimer = null;
  function startWatchdog() {
    stopWatchdog();
    try { watchTimer = setInterval(checkStall, watchdogMs()); } catch (e) { /* bỏ qua */ }
  }
  function stopWatchdog() {
    if (watchTimer !== null) { try { clearInterval(watchTimer); } catch (e) { /* bỏ qua */ } watchTimer = null; }
  }
  function checkStall() {
    if (!bg.running || bg.paused || bg.cancelled) { stopWatchdog(); return; }
    updateChip(); /* làm mới chữ "đang chờ mạng…" khi kẹt giữa file */
    if (bg.consecFails >= maxConsecFails()) { autoPauseBackground('fail'); return; }
    if (Date.now() - bg.lastDoneAt >= stallMs()) { autoPauseBackground('stall'); }
  }
  function autoPauseBackground(reason) {
    if (!bg.running || bg.paused) return;
    bg.paused = true;
    bg.running = false;
    if (bg.signal) bg.signal.aborted = true;
    stopWatchdog();
    if (chipEl) renderChipInner('paused');
    notify('warning', 'Mạng chậm — đã tạm dừng tải nền',
      reason === 'fail'
        ? 'Tải nền dừng sau ' + bg.consecFails + ' file lỗi liên tiếp. Bấm Tải tiếp để chạy tiếp — bấm dùng tính năng vẫn tải được nhóm đó.'
        : 'Không file nào tải xong trong ' + Math.round(stallMs() / 1000) + 's. Bấm Tải tiếp để chạy tiếp — bấm dùng tính năng vẫn tải được nhóm đó.');
    try { console.log('[LazyLoader] auto-pause (' + reason + '): ' + bg.doneFiles + '/' + bg.totalFiles); } catch (e) { /* bỏ qua */ }
  }
  function resumeBackground() {
    if (!bg.paused) return;
    bg.paused = false;
    bg.cancelled = false;
    bg.consecFails = 0;
    bg.lastDoneAt = Date.now();
    bg.recentDone = [];
    /* Chạy tiếp các nhóm còn lại + thử lại nhóm failed (state !== 'loaded').
       totalFiles GIỮ NGUYÊN (doneFiles đếm chung mọi đường nạp). */
    bg.queue = BACKGROUND_ORDER.filter(function (n) { return state[n] !== 'loaded'; });
    if (!bg.queue.length) { hideChip(); return; }
    bg.running = true;
    if (chipEl) renderChipInner('loading'); else chip();
    startWatchdog();
    stepBackground();
  }

  function startBackground() {
    if (bg.running) return;
    bg.running = true;
    bg.cancelled = false;
    bg.paused = false;
    bg.consecFails = 0;
    bg.recentDone = [];
    bg.queue = BACKGROUND_ORDER.filter(function (n) { return state[n] !== 'loaded'; });
    bg.totalFiles = 0;
    bg.queue.forEach(function (n) { bg.totalFiles += (GROUPS[n] ? GROUPS[n].files.length : 0); });
    bg.doneFiles = 0;
    bg.startedAt = Date.now();
    bg.lastDoneAt = bg.startedAt;
    bg.currentGroup = null;
    bg.currentFile = null;
    if (!bg.totalFiles) { bg.running = false; return; }
    chip();
    updateChip();
    startWatchdog();
    stepBackground();
  }
  function stepBackground() {
    if (bg.cancelled || bg.paused) { bg.running = false; stopWatchdog(); return; }
    var next = bg.queue.shift();
    if (!next) {
      bg.running = false;
      stopWatchdog();
      hideChip();
      return;
    }
    scheduleIdle(function () {
      if (bg.cancelled || bg.paused) { bg.running = false; stopWatchdog(); return; }
      var sig = { aborted: false };
      bg.signal = sig;
      loadGroup(next, { signal: sig }).catch(function (err) {
        /* 1 nhóm lỗi không chặn các nhóm khác — ghi log rồi đi tiếp.
           Lỗi 'Đã dừng tải nền' là dừng có chủ ý (Hủy/tạm dừng), không log. */
        if (err && String(err.message || '').indexOf('Đã dừng tải nền') !== 0) {
          console.error('[LazyLoader] nhóm ' + next + ' lỗi:', err);
        }
      }).then(function () {
        updateChip();
        stepBackground();
      });
    });
  }
  function cancelBackground() {
    /* Dừng sau file đang tải (signal) — trước đây nhóm chạy tới hết mới
       dừng. Tính năng vẫn nạp được khi bấm dùng (ensure không dùng signal). */
    bg.cancelled = true;
    bg.running = false;
    bg.paused = false;
    if (bg.signal) bg.signal.aborted = true;
    stopWatchdog();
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
    resumeBackground: resumeBackground,
    isPaused: function () { return !!bg.paused; },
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
      loadFileWithFallback: loadFileWithFallback,
      stallMs: stallMs,
      maxConsecFails: maxConsecFails,
      watchdogMs: watchdogMs,
      slowGapMs: slowGapMs,
      maxEtaSec: maxEtaSec,
      checkStall: checkStall,
      autoPauseBackground: autoPauseBackground,
      fmtDur: fmtDur
    }
  };

  PS.LazyLoader = Loader;
})();
