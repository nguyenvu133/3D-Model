/* ============================================================
 * core/utils.js — DOM helpers, icon registry, format helpers
 * PixiJS Studio × Tripo3D AI Studio v20.0
 * ============================================================ */
(function () {
  'use strict';

  const U = {};

  /* ---------- DOM helpers ---------- */
  U.$ = function (sel, root) { return (root || document).querySelector(sel); };
  U.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  U.el = function (tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        const v = attrs[k];
        if (v === undefined || v === null) return;
        if (k === 'class') node.className = v;
        else if (k === 'html') node.innerHTML = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') node.addEventListener(k.slice(2), v);
        else if (k === 'dataset') Object.keys(v).forEach(function (dk) { node.dataset[dk] = v[dk]; });
        else node.setAttribute(k, v);
      });
    }
    if (children) {
      if (!Array.isArray(children)) children = [children];
      children.forEach(function (c) {
        if (c === null || c === undefined) return;
        node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
      });
    }
    return node;
  };

  /* ---------- Misc ---------- */
  let _uid = 0;
  U.uid = function (prefix) { return (prefix || 'id') + '-' + (++_uid) + '-' + Date.now().toString(36); };
  U.clamp = function (v, min, max) { return Math.max(min, Math.min(max, v)); };
  U.lerp = function (a, b, t) { return a + (b - a) * t; };
  U.round = function (v, d) { const m = Math.pow(10, d === undefined ? 2 : d); return Math.round(v * m) / m; };
  U.pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
  U.random = function (min, max) { return min + Math.random() * (max - min); };
  U.pick = function (arr) { return arr[Math.floor(Math.random() * arr.length)]; };

  U.escapeHtml = function (s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };

  U.formatBytes = function (bytes) {
    if (!bytes && bytes !== 0) return '—';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
    return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
  };

  U.formatNumber = function (n) {
    if (n === undefined || n === null || isNaN(n)) return '—';
    return n.toLocaleString('en-US');
  };

  U.debounce = function (fn, wait) {
    let t = null;
    return function () {
      const args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, wait);
    };
  };

  U.throttle = function (fn, wait) {
    let last = 0;
    return function () {
      const now = Date.now();
      if (now - last >= wait) { last = now; fn.apply(this, arguments); }
    };
  };

  /* ---------- Download helpers ---------- */
  U.downloadBlob = function (blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 400);
  };

  U.downloadText = function (text, filename, mime) {
    U.downloadBlob(new Blob([text], { type: mime || 'application/octet-stream' }), filename);
  };

  U.downloadDataURL = function (dataUrl, filename) {
    const a = document.createElement('a');
    a.href = dataUrl; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); }, 200);
  };

  U.readFileAsArrayBuffer = function (file) {
    return new Promise(function (resolve, reject) {
      const r = new FileReader();
      r.onload = function () { resolve(r.result); };
      r.onerror = function () { reject(new Error('Không đọc được file: ' + file.name)); };
      r.readAsArrayBuffer(file);
    });
  };
  U.readFileAsDataURL = function (file) {
    return new Promise(function (resolve, reject) {
      const r = new FileReader();
      r.onload = function () { resolve(r.result); };
      r.onerror = function () { reject(new Error('Không đọc được file: ' + file.name)); };
      r.readAsDataURL(file);
    });
  };
  U.readFileAsText = function (file) {
    return new Promise(function (resolve, reject) {
      const r = new FileReader();
      r.onload = function () { resolve(r.result); };
      r.onerror = function () { reject(new Error('Không đọc được file: ' + file.name)); };
      r.readAsText(file);
    });
  };

  /* Fetch URL → ArrayBuffer (cho model mẫu chuẩn — biết đúng fileSize).
     Timeout mặc định 30s (fix loading đứng 2026-11-29): fetch trần không
     timeout — mạng chập chờn mà fetch treo không phản hồi thì promise không
     bao giờ settle → App.boot kẹt vĩnh viễn ở bước 85 "Loading sample
     model…" (overlay không ẩn, không báo lỗi). Hết timeout thì reject để
     loadDefault rơi về fallback chibi Hero_001 và boot xong. */
  /* file:// (mở trực tiếp index.html): trình duyệt CHẶN fetch() đọc file
     trong thư mục → tính năng cần đọc file local (preset model, /api)
     chỉ chạy khi mở qua server.bat (localhost). Trả về câu hướng dẫn để
     gắn vào thông báo lỗi, hoặc '' khi không phải file:// (hành vi cũ
     giữ nguyên). Dùng offline: thư mục 3D-Model dùng được không mạng. */
  U.offlineFileHint = function () {
    try {
      if (typeof location !== 'undefined' && location.protocol === 'file:') {
        return ' Mở studio bằng server.bat trong thư mục (localhost) để nạp file từ thư mục assets — trình duyệt chặn đọc file khi mở trực tiếp.';
      }
    } catch (e) {}
    return '';
  };

  U.readFileViaFetch = function (url, timeoutMs) {
    var timeout = timeoutMs || 30000;
    return new Promise(function (resolve, reject) {
      var settled = false;
      var controller = null;
      try { controller = (typeof AbortController !== 'undefined') ? new AbortController() : null; } catch (e) { controller = null; }
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        if (controller) { try { controller.abort(); } catch (e) {} }
        reject(new Error('Fetch timeout sau ' + timeout + 'ms: ' + url));
      }, timeout);
      var opts = controller ? { signal: controller.signal } : undefined;
      try {
        fetch(url, opts).then(function (r) {
          if (settled) return;
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.arrayBuffer();
        }).then(function (buf) {
          if (settled) return;
          settled = true; clearTimeout(timer); resolve(buf);
        }).catch(function (err) {
          if (settled) return;
          settled = true; clearTimeout(timer); reject(err);
        });
      } catch (err) {
        if (settled) return;
        settled = true; clearTimeout(timer); reject(err);
      }
    });
  };

  /* ============================================================
     ICON REGISTRY — bộ SVG stroke 24x24 (dùng chung toàn UI)
     ============================================================ */
  const P = {
    /* brand & basic */
    cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5M12 12L4 7.5M12 12v9"/>',
    /* modules */
    assets: '<path d="M4 7l4-3h8l4 3v12l-4 2H8l-4-2V7z"/><path d="M4 7l8 4 8-4M12 11v10"/>',
    model: '<path d="M12 3l7 4v10l-7 4-7-4V7l7-4z"/><circle cx="12" cy="9" r="1.6"/><circle cx="8" cy="14" r="1.6"/><circle cx="16" cy="14" r="1.6"/>',
    rig: '<path d="M5 19L15 9"/><circle cx="16.5" cy="7.5" r="3"/><circle cx="4.5" cy="19.5" r="2"/>',
    animation: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M10 9l5 3-5 3V9z"/><path d="M3 9h3M3 14h3M18 9h3M18 14h3"/>',
    material: '<circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r="1.4"/><circle cx="14.5" cy="8.5" r="1.4"/><circle cx="15.5" cy="13.5" r="1.4"/>',
    scene: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 12.5l9 5 9-5M3 17l9 5 9-5"/>',
    render: '<circle cx="12" cy="12" r="9"/><path d="M12 3v9l7 4"/><path d="M12 12l-8 3"/>',
    game: '<rect x="3" y="7" width="18" height="11" rx="4"/><path d="M7 11v3M5.5 12.5h3"/><circle cx="15.5" cy="11.5" r="1"/><circle cx="17.8" cy="13.5" r="1"/>',
    export: '<path d="M12 3v12M8 11l4 4 4-4"/><path d="M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2"/>',
    ai: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3z"/><path d="M19 15l.9 2.3 2.1.7-2.1.7L19 21l-.9-2.3-2.1-.7 2.1-.7L19 15z"/>',
    timeline: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 00-.2-1.6l2-1.5-2-3.4-2.3.9A7 7 0 0014.6 5L14 2.5h-4L9.4 5a7 7 0 00-1.9 1.1l-2.3-1-2 3.5 2 1.5A7 7 0 005 12c0 .5.1 1.1.2 1.6l-2 1.5 2 3.4 2.3-.9c.6.5 1.2.8 1.9 1.1L10 21.5h4l.6-2.5c.7-.3 1.3-.6 1.9-1.1l2.3.9 2-3.4-2-1.5c.1-.5.2-1.1.2-1.6z"/>',
    /* topbar actions */
    save: '<path d="M5 3h11l4 4v14H5V3z"/><path d="M8 3v5h7V3M8 13h8v8H8v-8z"/>',
    crown: '<path d="M3 8l4 4 5-7 5 7 4-4-1.5 11h-15L3 8z"/>',
    cloud: '<path d="M7 18a4 4 0 01-.5-8A5.5 5.5 0 0117.5 9a4.5 4.5 0 01-.5 9H7z"/>',
    'win-min': '<path d="M5 12h14"/>',
    'win-max': '<rect x="5" y="5" width="14" height="14" rx="1.5"/>',
    'win-close': '<path d="M6 6l12 12M18 6L6 18"/>',
    'panel-left': '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
    'panel-right': '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
    /* library */
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>',
    filter: '<path d="M4 5h16l-6 7v6l-4 2v-8L4 5z"/>',
    refresh: '<path d="M20 12a8 8 0 10-2.3 5.7"/><path d="M20 12V7m0 5h-5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    import: '<path d="M12 15V3M8 7l4-4 4 4"/><path d="M4 15v4a2 2 0 002 2h12a2 2 0 002-2v-4"/>',
    'chevron-left': '<path d="M14 6l-6 6 6 6"/>',
    'chevron-right': '<path d="M10 6l6 6-6 6"/>',
    caret: '<path d="M6 9l6 6 6-6"/>',
    /* viewport tools */
    cursor: '<path d="M5 3l14 8.5-6.5 1L9 19 5 3z"/>',
    move: '<path d="M12 3v18M3 12h18"/><path d="M12 3l-2.5 2.5M12 3l2.5 2.5M12 21l-2.5-2.5M12 21l2.5-2.5M3 12l2.5-2.5M3 12l2.5 2.5M21 12l-2.5-2.5M21 12l-2.5 2.5"/>',
    rotate: '<path d="M4 12a8 8 0 108-8"/><path d="M12 1.5L12 8l5-3.5"/>',
    scale: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 15l6-6M15 9v3.5M15 9h-3.5"/>',
    focus: '<circle cx="12" cy="12" r="3.5"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
    bone: '<path d="M7.5 16.5l9-9"/><path d="M6 21a2.6 2.6 0 01-2.6-2.6c0-1 .5-1.7 1.3-2.2-.4-1.4.7-2.9 2.3-2.9.6 0 1.1.2 1.5.5l7.6-7.6c-.3-.4-.5-.9-.5-1.5 0-1.6 1.5-2.7 2.9-2.3.5-.8 1.2-1.3 2.2-1.3A2.6 2.6 0 0123 3.9c0 1-.5 1.7-1.3 2.2.4 1.4-.7 2.9-2.3 2.9-.6 0-1.1-.2-1.5-.5l-7.6 7.6c.3.4.5.9.5 1.5 0 1.6-1.5 2.7-2.9 2.3-.5.8-1.2 1.3-2.2 1.3z" transform="scale(.78) translate(2 2)"/>',
    grid: '<path d="M3 9h18M3 15h18M9 3v18M15 3v18"/><rect x="3" y="3" width="18" height="18" rx="1.5"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M3 17l5-4 4 3 4-4 5 5"/>',
    expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    aperture: '<circle cx="12" cy="12" r="9"/><path d="M12 3v9l7.8 4.5M12 12l-7.8 4.5M12 12L4.2 7.5M12 12l7.8-4.5"/>',
    gamepad: '<rect x="3" y="7" width="18" height="11" rx="4"/><path d="M7 11v3M5.5 12.5h3"/><circle cx="15.5" cy="11" r="1.2"/><circle cx="17.5" cy="13.5" r="1.2"/>',
    rocket: '<path d="M12 3c4 2 6 6 6 10l-3 2h-6l-3-2c0-4 2-8 6-10z"/><path d="M9 15l-3 6M15 15l3 6M12 17v4"/><circle cx="12" cy="9" r="1.8"/>',
    /* playback */
    play: '<path d="M7 5l12 7-12 7V5z"/>',
    pause: '<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
    'skip-start': '<path d="M5 5v14M19 5l-10 7 10 7V5z"/>',
    'skip-end': '<path d="M19 5v14M5 5l10 7L5 19V5z"/>',
    prev: '<path d="M15 5l-7 7 7 7"/>',
    next: '<path d="M9 5l7 7-7 7"/>',
    loop: '<path d="M4 12a8 8 0 018-8h5"/><path d="M14 1.5L17.5 4 14 6.5M20 12a8 8 0 01-8 8H7"/><path d="M10 17.5L6.5 20 10 22.5"/>',
    /* undo / redo / history (topbar v2, 2026-11-27) */
    undo: '<path d="M8 5L3 10l5 5"/><path d="M3 10h11a6 6 0 016 6v1"/>',
    redo: '<path d="M16 5l5 5-5 5"/><path d="M21 10H10a6 6 0 00-6 6v1"/>',
    history: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/><path d="M3.5 12a8.5 8.5 0 015-7.7"/>',
    key: '<rect x="10.5" y="3.5" width="9" height="9" rx="1.5" transform="rotate(45 15 8)"/><path d="M8 16l-5 5M6 18l2 2M4 20l1.5 1.5"/>',
    /* timeline & edit */
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/>',
    paste: '<rect x="7" y="4" width="10" height="17" rx="2"/><path d="M9 4a3 3 0 016 0M9 10h6M9 14h6"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/><path d="M10 11v6M14 11v6"/>',
    duplicate: '<rect x="3" y="3" width="12" height="12" rx="2"/><path d="M11 21h7a2 2 0 002-2v-7"/><path d="M17 9v8h-8"/>',
    edit: '<path d="M4 20l1-4L16.5 4.5a2 2 0 013 3L8 19l-4 1z"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>',
    unlock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 017.5-2"/>',
    eye: '<path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/>',
    'eye-off': '<path d="M2 12s3.5-6.5 10-6.5c2 0 3.7.6 5.1 1.4M22 12s-3.5 6.5-10 6.5c-2 0-3.7-.6-5.1-1.4"/><path d="M4 4l16 16"/>',
    folder: '<path d="M3 7V5a1 1 0 011-1h5l2 2h9a1 1 0 011 1v12a1 1 0 01-1 1H4a1 1 0 01-1-1V7z"/>',
    file: '<path d="M6 2h8l4 4v16H6V2z"/><path d="M14 2v4h4"/>',
    audio: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
    /* model tools */
    wand: '<path d="M6 21L21 6"/><path d="M18 3l.7 1.8L20.5 5.5l-1.8.7L18 8l-.7-1.8-1.8-.7 1.8-.7L18 3z"/><path d="M4.5 3.5l.5 1.3 1.3.5-1.3.5-.5 1.3-.5-1.3L2.7 5.3l1.3-.5.5-1.3z"/>',
    optimize: '<path d="M13 3L4 14h6l-1 7 9-11h-6l1-7z"/>',
    bake: '<path d="M12 22c4 0 7-2.5 7-6.5 0-4.5-4-6.5-4-10.5-3 1-4 3.5-4 5.5 0-1-1-2.5-2.5-3C7 10 5 12 5 15.5 5 19.5 8 22 12 22z"/>',
    retopo: '<circle cx="12" cy="12" r="9"/><path d="M3.5 9h17M3.5 15h17M8 3.5c-3 5-3 12 0 17M16 3.5c3 5 3 12 0 17"/>',
    lod: '<path d="M12 4l9 5-9 5-9-5 9-5z"/><path d="M4.5 13.5L12 17.7l7.5-4.2M4.5 17.5L12 21.7l7.5-4.2" opacity=".6"/>',
    collider: '<path d="M4 8l8-4 8 4v8l-8 4-8-4V8z"/><path d="M4 8l8 4 8-4M12 12v8" stroke-dasharray="2.5 2.2"/>',
    uv: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 12h18M12 3c-4 5 4 7 0 18M12 3c4 5-4 7 0 18"/>',
    physics: '<circle cx="12" cy="12" r="1.8"/><ellipse cx="12" cy="12" rx="9.5" ry="4"/><ellipse cx="12" cy="12" rx="9.5" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9.5" ry="4" transform="rotate(120 12 12)"/>',
    character: '<circle cx="12" cy="7" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>',
    weapon: '<path d="M3.5 20.5L14 10"/><path d="M14 10l6.5-6.5M17 3l4 4-1.5 1.5-3-.5L14 10l-2-2 2.5-2.5-.5-3L15.5 3z"/>',
    prop: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5M12 12L4 7.5M12 12v9"/>',
    env: '<path d="M12 3l5 7h-10l5-7z"/><path d="M12 10v11M8 21h8"/><path d="M19 9l3 4.5h-6l3-4.5z" opacity=".6"/>',
    fx: '<path d="M5 13c2.5 0 4.5-2 4.5-4.5S7.5 4 5 4 0.5 6 0.5 8.5 2.5 13 5 13z" transform="translate(3 3) scale(.9)"/><path d="M17 8l1.2 3L21 12.2 18.2 13.4 17 16.5l-1.2-3.1-2.8-1.2 2.8-1.2L17 8z"/><path d="M8.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2z"/>',
    link: '<path d="M9.5 14.5l5-5"/><path d="M7 12l-2.5 2.5a3.5 3.5 0 005 5L12 17M17 12l2.5-2.5a3.5 3.5 0 00-5-5L12 7"/>',
    group: '<circle cx="8" cy="8" r="3"/><circle cx="16" cy="16" r="3"/><path d="M8 11v4a3 3 0 003 3"/><circle cx="16" cy="8" r="3" opacity=".45"/>',
    /* misc */
    check: '<path d="M5 13l4.5 4.5L19 7"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
    warning: '<path d="M12 3l10 17H2L12 3z"/><path d="M12 10v4M12 17v.5"/>',
    error: '<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    dots: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5A2.5 2.5 0 1112 15v1.5"/><path d="M12 19v.5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.5 4.5l2 2M17.5 17.5l2 2M19.5 4.5l-2 2M6.5 17.5l-2 2"/>',
    bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 00-4 10.5c.8.7 1.3 1.6 1.5 2.5h5c.2-.9.7-1.8 1.5-2.5A6 6 0 0012 3z"/>',
    layers: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 12.5l9 5 9-5M3 17l9 5 9-5"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/>',
    swords: '<path d="M4 4l7 7M20 4l-7 7M4 20l4-4M20 20l-4-4"/><path d="M3 17l4 4M17 3l4 4" opacity=".5"/>',
    hat: '<path d="M4 17h16l-2-6c-1.5-5-10.5-5-12 0l-2 6z"/><path d="M2 17h20"/>',
    ghost: '<path d="M5 21V11a7 7 0 0114 0v10l-2.3-2-2.4 2-2.3-2-2.3 2-2.4-2L5 21z"/><circle cx="9.5" cy="11" r="1"/><circle cx="14.5" cy="11" r="1"/>',
    ninja: '<circle cx="12" cy="12" r="9"/><path d="M3.5 10h17M7 8h10" /><path d="M9 14.5c1 1 2 1.5 3 1.5s2-.5 3-1.5"/>',
    dragon: '<path d="M3 12c3-6 9-9 15-7l-3 3 4 1-3 3 3 2c-4 3-9 3-13-1l-3-1z"/><circle cx="15" cy="9" r=".8"/>',
    flower: '<circle cx="12" cy="12" r="2.5"/><path d="M12 9.5C12 6 10 4 12 3s0 3 0 6.5zM14.5 12C18 12 20 10 21 12s-3 0-6.5 0zM12 14.5c0 3.5 2 5.5 0 6.5s0-3 0-6.5zM9.5 12C6 12 4 14 3 12s3 0 6.5 0z"/>'
  };

  U.icon = function (name, cls) {
    const path = P[name] || P.cube;
    return '<svg class="' + (cls || 'ic') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + path + '</svg>';
  };

  U.hasIcon = function (name) { return !!P[name]; };

  /* Thay thế mọi <i data-ic="name"> trong DOM bằng SVG thật */
  U.hydrateIcons = function (root) {
    U.$$('[data-ic]', root || document).forEach(function (node) {
      const name = node.getAttribute('data-ic');
      node.outerHTML = U.icon(name, node.className || 'ic');
    });
  };

  /* ---------- GLTFLoader + Draco/Meshopt decoders ----------
     File GLB nén KHR_draco_mesh_compression (vd model.glb của user) cần
     DRACOLoader — nếu không GLTFLoader ném 'No DRACOLoader instance provided'.
     Decoder MẶC ĐỊNH là bản JS-only (js/vendor/draco/draco_decoder.js, text
     thuần → đẩy được qua connector). Bản wasm nhanh hơn nhưng file .wasm là
     nhị phân, KHÔNG có trong repo — user upload draco_decoder.wasm qua web UI
     GitHub thì probe HEAD ở dưới thấy file và lần import sau tự dùng wasm.
     Import KHÔNG bao giờ chết chỉ vì thiếu wasm. */
  U.DRACO_DECODER_PATH = 'js/vendor/draco/';
  U._dracoWasmProbe = null;      // Promise<boolean> — có draco_decoder.wasm không
  U._dracoWasmAvailable = false; // true khi probe thấy cả .wasm + wrapper
  U.probeDracoWasm = function () {
    if (U._dracoWasmProbe) return U._dracoWasmProbe;
    U._dracoWasmProbe = Promise.resolve().then(function () {
      if (typeof fetch !== 'function') return false;
      var base = U.DRACO_DECODER_PATH;
      return Promise.all([
        fetch(base + 'draco_decoder.wasm', { method: 'HEAD', cache: 'no-store' }).then(function (r) { return r.ok; }).catch(function () { return false; }),
        fetch(base + 'draco_wasm_wrapper.js', { method: 'HEAD', cache: 'no-store' }).then(function (r) { return r.ok; }).catch(function () { return false; })
      ]).then(function (rs) { return rs[0] && rs[1]; });
    }).then(function (ok) { U._dracoWasmAvailable = !!ok; return U._dracoWasmAvailable; });
    return U._dracoWasmProbe;
  };
  /* Chạy probe ngay khi utils load — import thường xảy ra sau boot nên cờ
     kịp set. Trên file:// fetch bị chặn → catch → false, vẫn dùng JS. */
  if (typeof document !== 'undefined') { try { U.probeDracoWasm(); } catch (e) {} }

  /* Loader GLB chuẩn cho mọi đường import file user gửi: gắn Meshopt
     (kiểu cũ, giữ nguyên) + Draco (mới). Trả loader trần nếu thiếu
     THREE/GLTFLoader/DRACOLoader (vd script chưa load) — caller vẫn phải
     kiểm tra lỗi parse như cũ. */
  U.createGLTFLoader = function () {
    var loader = new THREE.GLTFLoader();
    if (window.MeshoptDecoder && loader.setMeshoptDecoder) {
      loader.setMeshoptDecoder(window.MeshoptDecoder);
    }
    if (typeof THREE.DRACOLoader !== 'undefined' && loader.setDRACOLoader) {
      var draco = new THREE.DRACOLoader();
      draco.setDecoderPath(U.DRACO_DECODER_PATH);
      /* wasm chỉ khi probe thấy đủ file; mặc định JS-only (chậm hơn nhưng
         luôn chạy được, không phụ thuộc file .wasm nhị phân). */
      if (!U._dracoWasmAvailable) draco.setDecoderConfig({ type: 'js' });
      loader.setDRACOLoader(draco);
    }
    return loader;
  };

  /* FIX 8K (2026-12-03, dongnhan.glb): GLB chứa texture >4096px làm
     createImageBitmap reject ("The source image could not be decoded.")
     trên GPU cũ (max texture 4096 — Chrome cũ Win7, nhiều điện thoại),
     GLTFLoader reject cả file nên import chết hoàn toàn dù mesh tốt.
     Thu nhỏ ảnh quá lớn về maxSize TRƯỚC khi parse, rebuild lại GLB
     (cùng thuật toán build-fixed.py: giữ thứ tự bufferView, pad 4).
     Trả Promise<{buffer, downscaled:[{index, from, to}]}>.
     Không có ảnh quá lớn → trả đúng buffer gốc. Lỗi bất cứ đâu → trả
     buffer gốc (fail-open) để import chạy như cũ. Chỉ đụng bufferView
     của ảnh nên không phá Draco/meshopt (geometry không động tới). */
  U.downscaleOversizedGLBImages = function (arrayBuffer, maxSize) {
    maxSize = maxSize || 4096;
    var orig = arrayBuffer;
    function ok(buf, list) { return { buffer: buf, downscaled: list || [] }; }
    function padLen(n) { return (4 - (n % 4)) % 4; }
    return Promise.resolve().then(function () {
      if (!orig || orig.byteLength < 20) return ok(orig);
      var dv = new DataView(orig);
      if (dv.getUint32(0, true) !== 0x46546C67) return ok(orig); /* không phải GLB */
      if (dv.getUint32(16, true) !== 0x4E4F534A) return ok(orig); /* chunk JSON */
      var jsonLen = dv.getUint32(12, true);
      var json;
      try { json = JSON.parse(new TextDecoder().decode(new Uint8Array(orig, 20, jsonLen))); }
      catch (e) { return ok(orig); }
      if (!json.images || !json.bufferViews || !json.buffers || !json.buffers.length) return ok(orig);
      var binStart = 20 + jsonLen + 8;
      var binLen = dv.getUint32(20 + jsonLen, true);
      if (binStart + binLen > orig.byteLength) return ok(orig);
      var jobs = [];
      json.images.forEach(function (img, idx) {
        if (img.bufferView === undefined || img.bufferView === null) return;
        var bv = json.bufferViews[img.bufferView];
        if (!bv) return;
        var bytes;
        try { bytes = new Uint8Array(orig, binStart + (bv.byteOffset || 0), bv.byteLength); }
        catch (e) { return; }
        var dim = U._glbImageDimensions(bytes, img.mimeType);
        if (!dim) return;
        if (Math.max(dim.w, dim.h) <= maxSize) return;
        jobs.push({ index: idx, bvIndex: img.bufferView, bytes: bytes,
          mimeType: img.mimeType || 'image/png', from: dim.w + '×' + dim.h });
      });
      if (!jobs.length) return ok(orig);
      /* Giải mã nối tiếp từng ảnh để đỡ RAM (mỗi ảnh 8K ~200 MB khi giải). */
      var chain = Promise.resolve();
      var results = {}; /* bvIndex -> {bytes, from, to, mimeType, imgIndex} */
      jobs.forEach(function (job) {
        chain = chain.then(function () {
          return U._downscaleImageBytes(job.bytes, job.mimeType, maxSize).then(function (nb) {
            if (nb) results[job.bvIndex] = { bytes: nb.bytes, from: job.from, to: nb.w + '×' + nb.h, mimeType: nb.mimeType, imgIndex: job.index };
          });
        });
      });
      return chain.then(function () {
        var keys = Object.keys(results);
        if (!keys.length) return ok(orig);
        var rebuilt = U._rebuildGLBWithImages(orig, json, jsonLen, binStart, binLen, results, padLen);
        if (!rebuilt) return ok(orig);
        var list = keys.map(function (k) { return { index: results[k].imgIndex, from: results[k].from, to: results[k].to }; });
        list.sort(function (a, b) { return a.index - b.index; });
        return ok(rebuilt, list);
      });
    }).catch(function (e) {
      try { console.warn('[Utils] downscale GLB 8K lỗi, dùng buffer gốc:', e); } catch (e2) {}
      return ok(orig);
    });
  };

  /* Đọc kích thước ảnh từ header, không giải mã: PNG đọc IHDR (w/h
     big-endian ở byte 16-23), JPEG quét marker SOF0/1/2. Trả {w,h} | null. */
  U._glbImageDimensions = function (bytes, mimeType) {
    try {
      if (bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47) {
        var w = (bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19];
        var h = (bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23];
        if (w > 0 && h > 0) return { w: w, h: h };
        return null;
      }
      if (bytes.length >= 4 && bytes[0] === 0xFF && bytes[1] === 0xD8) {
        var off = 2;
        while (off + 9 < bytes.length) {
          if (bytes[off] !== 0xFF) { off++; continue; }
          var marker = bytes[off + 1];
          if (marker === 0xD8 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) { off += 2; continue; }
          var len = (bytes[off + 2] << 8) | bytes[off + 3];
          if (len < 2) break;
          if (marker === 0xC0 || marker === 0xC1 || marker === 0xC2) {
            var hh = (bytes[off + 5] << 8) | bytes[off + 6];
            var ww = (bytes[off + 7] << 8) | bytes[off + 8];
            if (ww > 0 && hh > 0) return { w: ww, h: hh };
            return null;
          }
          off += 2 + len;
        }
      }
    } catch (e) {}
    return null;
  };

  /* Giải mã 1 ảnh rồi vẽ lại ≤maxSize lên canvas, trả bytes mới (PNG giữ
     PNG, JPEG giữ JPEG q0.92, loại khác → PNG). Decode: thử createImageBitmap
     trước (nhanh), reject (vd ảnh 8K trên GPU cũ) thì dùng <img> (giải mã
     CPU, không dính giới hạn texture GPU). Trả null nếu không decode được. */
  U._downscaleImageBytes = function (bytes, mimeType, maxSize) {
    mimeType = mimeType || 'image/png';
    if (typeof document === 'undefined' || typeof Blob === 'undefined') return Promise.resolve(null);
    var blob = new Blob([bytes], { type: mimeType });
    function decodeViaImg(b) {
      return new Promise(function (resolve) {
        var url = URL.createObjectURL(b);
        var img = new Image();
        img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = function () { URL.revokeObjectURL(url); resolve(null); };
        img.src = url;
      });
    }
    function decode() {
      if (typeof createImageBitmap === 'function') {
        return createImageBitmap(blob).catch(function () { return decodeViaImg(blob); });
      }
      return decodeViaImg(blob);
    }
    return decode().then(function (src) {
      if (!src) return null;
      var sw = src.width, sh = src.height;
      if (!sw || !sh) return null;
      var scale = Math.min(1, maxSize / Math.max(sw, sh));
      var tw = Math.max(1, Math.round(sw * scale));
      var th = Math.max(1, Math.round(sh * scale));
      var canvas = document.createElement('canvas');
      canvas.width = tw; canvas.height = th;
      var ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(src, 0, 0, tw, th);
      if (src.close) { try { src.close(); } catch (e) {} }
      var outType = (mimeType === 'image/jpeg') ? 'image/jpeg' : 'image/png';
      return new Promise(function (resolve) {
        if (!canvas.toBlob) { resolve(null); return; }
        canvas.toBlob(function (b2) {
          if (!b2) { resolve(null); return; }
          if (typeof b2.arrayBuffer === 'function') {
            b2.arrayBuffer().then(function (ab) {
              resolve({ bytes: new Uint8Array(ab), w: tw, h: th, mimeType: outType });
            }, function () { resolve(null); });
          } else {
            var fr = new FileReader();
            fr.onload = function () { resolve({ bytes: new Uint8Array(fr.result), w: tw, h: th, mimeType: outType }); };
            fr.onerror = function () { resolve(null); };
            fr.readAsArrayBuffer(b2);
          }
        }, outType, 0.92);
      });
    }).catch(function () { return null; });
  };

  /* Rebuild GLB sau khi thay bytes của 1 số ảnh: giữ thứ tự bufferView,
     pad từng segment về bội 4, cập nhật byteOffset/byteLength + buffer
     byteLength + độ dài chunk JSON/GLB. Trả ArrayBuffer mới | null. */
  U._rebuildGLBWithImages = function (orig, json, jsonLen, binStart, binLen, results, padLen) {
    try {
      var bvs = json.bufferViews;
      var segments = [];
      var newBinLen = 0;
      for (var i = 0; i < bvs.length; i++) {
        var bv = bvs[i];
        var seg;
        if (results[i]) {
          seg = results[i].bytes;
          if (results[i].imgIndex !== undefined && json.images[results[i].imgIndex]) {
            json.images[results[i].imgIndex].mimeType = results[i].mimeType;
          }
        } else {
          seg = new Uint8Array(orig, binStart + (bv.byteOffset || 0), bv.byteLength);
        }
        bv.byteOffset = newBinLen;
        bv.byteLength = seg.length;
        segments.push(seg);
        newBinLen += seg.length + padLen(seg.length);
      }
      var bin = new Uint8Array(newBinLen);
      var off = 0;
      segments.forEach(function (seg) { bin.set(seg, off); off += seg.length + padLen(seg.length); });
      json.buffers[0].byteLength = newBinLen;
      var jsonBytes = new TextEncoder().encode(JSON.stringify(json));
      var jsonPadded = new Uint8Array(jsonBytes.length + padLen(jsonBytes.length));
      jsonPadded.set(jsonBytes, 0);
      jsonPadded.fill(0x20, jsonBytes.length); /* pad JSON bằng space */
      var total = 12 + 8 + jsonPadded.length + 8 + newBinLen;
      var out = new Uint8Array(total);
      var dv = new DataView(out.buffer);
      dv.setUint32(0, 0x46546C67, true);
      dv.setUint32(4, 2, true);
      dv.setUint32(8, total, true);
      dv.setUint32(12, jsonPadded.length, true);
      dv.setUint32(16, 0x4E4F534A, true);
      out.set(jsonPadded, 20);
      var bOff = 20 + jsonPadded.length;
      dv.setUint32(bOff, newBinLen, true);
      dv.setUint32(bOff + 4, 0x004E4942, true);
      out.set(bin, bOff + 8);
      return out.buffer;
    } catch (e) {
      try { console.warn('[Utils] rebuild GLB lỗi:', e); } catch (e2) {}
      return null;
    }
  };

  /* ---------- Toast/format shortcuts đăng ký sau (notifications) ---------- */

  /* Export namespace */
  window.PixiStudio = window.PixiStudio || {};
  window.PixiStudio.Utils = U;
  /* VERSION do js/core/version.js định nghĩa (load trước file này);
     giữ fallback để app vẫn chạy nếu thiếu version.js. */
  window.PixiStudio.VERSION = window.PixiStudio.VERSION || '21.0.0';
})();
