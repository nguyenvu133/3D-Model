/* ============================================================
 * ui/notifications.js — Toast notifications + loading overlay
 * ============================================================ */
(function () {
  'use strict';

  const bus = PixiStudio.bus;
  const U = PixiStudio.Utils;

  const ICONS = { success: 'check', warning: 'warning', error: 'error', info: 'info' };
  let loadingState = null;

  const Notifications = {};

  Notifications.show = function (opts) {
    const root = document.getElementById('toast-root');
    if (!root) return;
    const type = opts.type || 'info';
    const toast = U.el('div', { class: 'toast ' + type });
    toast.appendChild(U.el('span', { class: 't-ic', html: U.icon(ICONS[type] || 'info') }));
    const msg = U.el('div', { class: 't-msg' });
    if (opts.title) msg.appendChild(U.el('b', { text: opts.title }));
    if (opts.message) msg.appendChild(U.el('span', { text: opts.message }));
    if (opts.progress !== undefined) {
      const p = U.el('div', { class: 'progress' }, [U.el('i')]);
      p.firstChild.style.width = U.clamp(opts.progress, 0, 100) + '%';
      msg.appendChild(p);
    }
    /* FIX2: nút hành động trong toast (vd IK chưa có rig → "Mở tab
       Quick Rig"). Không có actions thì toast như cũ. */
    if (opts.actions && opts.actions.length) {
      const row = U.el('div', { class: 't-actions' });
      opts.actions.forEach(function (a) {
        row.appendChild(U.el('button', {
          class: 't-action', text: a.label || 'Mở',
          onclick: function () { try { if (a.onClick) a.onClick(); } catch (e) {} dismiss(); }
        }));
      });
      msg.appendChild(row);
    }
    toast.appendChild(msg);
    toast.appendChild(U.el('button', {
      class: 't-close', html: U.icon('x', 'ic-sm'),
      onclick: function () { dismiss(); }
    }));

    function dismiss() {
      toast.classList.add('out');
      setTimeout(function () { toast.remove(); }, 260);
    }

    root.appendChild(toast);
    const duration = opts.duration || (opts.sticky ? 0 : 4200);
    if (duration > 0) setTimeout(dismiss, duration);

    /* giới hạn 6 toast */
    while (root.children.length > 6) root.removeChild(root.firstChild);
  };

  /* ---------- Loading overlay ---------- */
  /* [B5 2026-12-02] ETA: showLoading ghi startedAt + chay interval 1s
     cap nhat 'Da Xs · con ~Ys' (ETA = elapsed*(100-p)/p); duong sync
     chi goi showLoading 1 lan nen interval la cach duy nhat de thoi
     gian chay tiep tuc tick. Interval luon duoc xoa o hideLoading /
     showLoading ke tiep. */
  var loadingTimer = null;
  function fmtDur(s) {
    s = Math.max(0, Math.round(s));
    return s < 60 ? s + 's' : Math.floor(s / 60) + 'm' + String(s % 60).padStart(2, '0') + 's';
  }
  function renderEta() {
    var etaEl = document.getElementById('task-loading-eta');
    if (!etaEl || !loadingState || !loadingState.startedAt) return;
    var elapsed = (Date.now() - loadingState.startedAt) / 1000;
    var p = (typeof loadingState.progress === 'number') ? loadingState.progress : 0;
    /* [N3 2026-12-02] Chi uoc tinh khi du du lieu (p>=10, da >=10s):
       luc moi chay (5%, elapsed ~0s) ngoai suy tuyen tinh ra 'con ~0s'
       hoac phong dai toi ~5 phut vi % dung yen trong giai doan
       downscale texture cham. Truoc nguong thi chi hien thoi gian da chay. */
    if (p >= 10 && elapsed >= 10) {
      var remain = elapsed * (100 - p) / p;
      etaEl.textContent = remain < 2 ? 'Đã ' + fmtDur(elapsed) + ' · sắp xong'
        : 'Đã ' + fmtDur(elapsed) + ' · còn ~' + fmtDur(remain);
    } else {
      etaEl.textContent = 'Đã ' + fmtDur(elapsed);
    }
  }
  Notifications.showLoading = function (message, progress, indeterminate) {
    const el = document.getElementById('task-loading');
    if (!el) return;
    if (loadingTimer) { clearInterval(loadingTimer); loadingTimer = null; }
    loadingState = { message: message, progress: progress, startedAt: Date.now() };
    el.classList.add('active');
    const title = document.getElementById('task-loading-title');
    if (title) title.textContent = message || 'Loading…';
    const pct = document.getElementById('task-loading-pct');
    const bar = document.getElementById('task-loading-bar');
    if (pct) pct.textContent = progress !== undefined ? Math.round(U.clamp(progress, 0, 100)) + '%' : '…';
    if (bar) bar.style.width = (indeterminate ? 70 : U.clamp(progress || 0, 0, 100)) + '%';
    renderEta();
    loadingTimer = setInterval(renderEta, 1000);
  };

  Notifications.updateLoading = function (progress, message) {
    if (!loadingState) return Notifications.showLoading(message, progress);
    const pct = document.getElementById('task-loading-pct');
    const bar = document.getElementById('task-loading-bar');
    const title = document.getElementById('task-loading-title');
    if (message && title) title.textContent = message;
    if (pct) pct.textContent = Math.round(U.clamp(progress, 0, 100)) + '%';
    if (bar) bar.style.width = U.clamp(progress, 0, 100) + '%';
    loadingState.progress = progress;
    renderEta();
  };

  Notifications.hideLoading = function () {
    const el = document.getElementById('task-loading');
    if (el) el.classList.remove('active');
    if (loadingTimer) { clearInterval(loadingTimer); loadingTimer = null; }
    loadingState = null;
  };

  /* ---------- BOOT overlay helpers ---------- */
  Notifications.bootProgress = function (pct, message) {
    const bar = document.getElementById('boot-bar-fill');
    const status = document.getElementById('boot-status');
    if (bar) bar.style.width = U.clamp(pct, 0, 100) + '%';
    if (status && message) status.textContent = message;
  };

  Notifications.hideBoot = function () {
    const overlay = document.getElementById('boot-overlay');
    if (overlay) {
      overlay.classList.add('hide');
      setTimeout(function () { overlay.remove(); }, 600);
    }
  };

  /* Listen global notify event */
  bus.on('notify', function (data) { Notifications.show(data); });

  window.PixiStudio.Notifications = Notifications;
})();
