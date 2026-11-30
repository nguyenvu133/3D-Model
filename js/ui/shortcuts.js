/* ============================================================
 * ui/shortcuts.js — Keyboard shortcuts toàn cục
 * ============================================================ */
(function () {
  'use strict';

  const bus = PixiStudio.bus;
  const U = PixiStudio.Utils;

  const Shortcuts = {};

  Shortcuts.setGizmoMode = function (mode) {
    PixiStudio.State.set('gizmoMode', mode);
    PixiStudio.Gizmo.setMode(mode);
    /* sync viewport tools UI */
    U.$$('#viewport-tools .vtool').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-tool') === mode);
    });
  };

  /* LAZY-LOAD (2026-11-30): đảm bảo nhóm đã nạp rồi mới chạy fn. */
  function ensureLazy(group, fn) {
    var LL = PixiStudio.LazyLoader;
    if (LL && typeof LL.ensure === 'function') return LL.ensure(group, fn);
    try { var r = fn ? fn() : undefined; return Promise.resolve(r); }
    catch (e) { return Promise.reject(e); }
  }

  Shortcuts.init = function () {
    /* LAZY-LOAD: shim Ctrl+S (capture phase, đăng ký TRƯỚC listener
       capture của SaveManager). SaveManager chưa nạp → nạp nhóm
       'export' rồi mới gọi SaveManager.save('project') (đúng hành vi
       Ctrl+S của save-manager.js:3851). SaveManager đã có → để
       listener của chính nó xử lý (đăng ký sau, chạy sau). */
    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && !e.shiftKey) {
        if (PixiStudio.SaveManager) return; /* để SaveManager tự xử lý */
        e.preventDefault();
        e.stopPropagation();
        ensureLazy('export', function () { PixiStudio.SaveManager.save('project'); });
      }
    }, true);

    document.addEventListener('keydown', function (e) {
      const target = e.target;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);

      /* Ctrl combos — hoạt động cả khi đang typing */
      if (e.ctrlKey || e.metaKey) {
        const key = e.key.toLowerCase();
        if (key === 's') { e.preventDefault(); PixiStudio.Storage.saveProject('quick-save'); bus.emit('notify', { type: 'success', title: 'Project saved', message: 'quick-save (localStorage)' }); return; }
        if (key === 'z') {
          e.preventDefault();
          /* Undo/Redo toàn diện (v2): Ctrl+Shift+Z = redo (chuẩn);
             Ctrl+Z = undo, Ctrl+Y = redo (giữ tương thích cũ). */
          if (e.shiftKey) PixiStudio.History.redo();
          else PixiStudio.History.undo();
          return;
        }
        if (key === 'y') { e.preventDefault(); PixiStudio.History.redo(); return; }
        if (key === 'd') { e.preventDefault(); ensureLazy('scene', function () { PixiStudio.Scene.duplicate(PixiStudio.State.get('selection')); }); return; }
        if (key === 'c' && PixiStudio.Timeline.keys.selectedKey) { e.preventDefault(); PixiStudio.Timeline.keys.copySelected(); return; }
        if (key === 'v' && !typing) { e.preventDefault(); PixiStudio.Timeline.keys.paste(); return; }
        return;
      }

      if (typing) return;

      /* Esc */
      if (e.key === 'Escape') {
        if (PixiStudio.Modals.isOpen()) PixiStudio.Modals.close();
        else {
          PixiStudio.Panels.contextMenu.close();
          PixiStudio.Panels.dropdown.close();
          PixiStudio.State.select(null);
        }
        return;
      }

      /* Gizmo modes */
      if (e.key === 'w' || e.key === 'W') { Shortcuts.setGizmoMode('move'); return; }
      if (e.key === 'e' || e.key === 'E') { Shortcuts.setGizmoMode('rotate'); return; }
      if (e.key === 'r' || e.key === 'R') { Shortcuts.setGizmoMode('scale'); return; }
      if (e.key === 'q' || e.key === 'Q') { Shortcuts.setGizmoMode('select'); return; }

      /* Focus */
      if (e.key === 'f' || e.key === 'F') { PixiStudio.Viewport.focusSelected(); return; }

      /* Space — play/pause */
      if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); PixiStudio.Playback.toggle(); return; }

      /* K — add keyframe */
      if (e.key === 'k' || e.key === 'K') {
        PixiStudio.Timeline.keys.addKey(PixiStudio.State.get('timelineChannel') || 'position');
        return;
      }

      /* Grid / wireframe */
      if (e.key === 'g' || e.key === 'G') {
        PixiStudio.GridEnv.setVisible(!PixiStudio.GridEnv.visible);
        const btn = document.getElementById('vp-grid-btn');
        if (btn) btn.classList.toggle('active', PixiStudio.GridEnv.visible);
        return;
      }
      if (e.key === 'x' || e.key === 'X') {
        const next = PixiStudio.State.get('shading') === 'wireframe' ? 'lit' : 'wireframe';
        PixiStudio.State.set('shading', next);
        document.getElementById('shading-select').value = next;
        PixiStudio.Viewport.invalidateShading();
        return;
      }

      /* Tab — collapse left */
      if (e.key === 'Tab') {
        e.preventDefault();
        const app = document.getElementById('app');
        app.classList.toggle('left-collapsed');
        PixiStudio.State.set('leftCollapsed', app.classList.contains('left-collapsed'));
        return;
      }

      /* Camera bookmarks: Alt+1..5 nhảy tới, Alt+Shift+1..5 lưu (học MapEditor) */
      if (e.altKey && e.key >= '1' && e.key <= '5') {
        e.preventDefault();
        const slot = parseInt(e.key, 10) - 1;
        if (e.shiftKey) {
          PixiStudio.Viewport.saveCameraBookmark(slot);
          bus.emit('notify', { type: 'success', title: 'Bookmark', message: 'Đã lưu vị trí camera ' + (slot + 1) + '.' });
        } else if (!PixiStudio.Viewport.gotoCameraBookmark(slot)) {
          bus.emit('notify', { type: 'warning', title: 'Bookmark', message: 'Vị trí ' + (slot + 1) + ' chưa lưu (Alt+Shift+' + (slot + 1) + ' để lưu).' });
        }
        return;
      }

      /* Number views */
      const viewMap = {
        '1': 'perspective', '2': 'quad', '3': 'front', '4': 'back',
        '5': 'left', '6': 'right', '7': 'top', '8': 'bottom'
      };
      if (viewMap[e.key]) {
        PixiStudio.Viewport.setView(viewMap[e.key]);
        const sel = document.getElementById('view-mode-select');
        if (sel) sel.value = viewMap[e.key];
        const sbView = document.getElementById('sb-view');
        if (sbView) sbView.textContent = 'View: ' + viewMap[e.key];
        return;
      }

      /* Delete */
      if (e.key === 'Delete' || e.key === 'Backspace') {
        /* nếu đang chọn keyframe → xoá key */
        if (PixiStudio.Timeline.keys.selectedKey) {
          PixiStudio.Timeline.keys.deleteSelected();
        } else {
          ensureLazy('scene', function () { PixiStudio.Scene.deleteObject(PixiStudio.State.get('selection')); });
        }
        return;
      }
    });

    /* Chặn mặc định Ctrl+S / Ctrl+D trong browser */
    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && ['s', 'd'].indexOf(e.key.toLowerCase()) !== -1) {
        e.preventDefault();
      }
    });
  };

  window.PixiStudio.Shortcuts = Shortcuts;
})();
