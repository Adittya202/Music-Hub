/* ==========================================================================
   gitStrum club — js/ui.js
   --------------------------------------------------------------------------
   SHARED UI + APP SHELL:
     - helpers (escaping, icons, dates, money, form reading, clipboard)
     - toast notifications and modal pop-ups (+ confirm dialog)
     - video embed helper (direct files / ./videos paths / YouTube / Vimeo / Drive)
     - hash router and header/nav/announcement rendering
     - public landing page, bKash payment modal, login modal
   Student and Admin views live in student.js / admin.js and use UI.* helpers.
   ========================================================================== */
(function (global) {
  'use strict';

  /* ------------------------------------------------------------------ *
   * Helpers
   * ------------------------------------------------------------------ */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  /** Escape any user/admin supplied text before putting it into innerHTML. */
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ESC_MAP[c]); }
  function icon(name, cls) { return `<svg class="ico ${cls || ''}" aria-hidden="true"><use href="#i-${name}"></use></svg>`; }
  function illus(cover) { const id = { acoustic: 'ill-acoustic', electric: 'ill-electric', mic: 'ill-mic' }[cover] || 'ill-acoustic'; return `<svg aria-hidden="true" viewBox="0 0 120 320"><use href="#${id}"></use></svg>`; }

  function fmtDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso);
    return isNaN(d) ? esc(iso) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function fmtDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    return isNaN(d) ? esc(iso) : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
  function money(n) { return '৳' + Number(n || 0).toLocaleString('en-IN'); }
  function initials(name) { return String(name || '?').trim().split(/\s+/).slice(0, 2).map(s => s[0]).join('').toUpperCase() || '?'; }
  function fmtBytes(b) { if (b < 1024) return b + ' B'; if (b < 1048576) return (b / 1024).toFixed(1) + ' KB'; if (b < 1073741824) return (b / 1048576).toFixed(1) + ' MB'; return (b / 1073741824).toFixed(2) + ' GB'; }

  /** "14:05" or "1:02:30" -> seconds (0 if free text). */
  function parseDuration(s) {
    const parts = String(s || '').trim().split(':').map(Number);
    if (!parts.length || parts.some(isNaN)) return 0;
    return parts.reduce((acc, n) => acc * 60 + n, 0);
  }
  function totalDuration(videos) {
    const secs = videos.reduce((a, v) => a + parseDuration(v.duration), 0);
    if (!secs) return '';
    const h = Math.floor(secs / 3600), m = Math.round((secs % 3600) / 60);
    return h ? `${h}h ${m}m` : `${m} min`;
  }

  const STATUS = {
    paid: { label: 'Paid / Active', cls: 'ok' },
    pending: { label: 'Pending Verification', cls: 'warn' },
    expired: { label: 'Expired / Due', cls: 'bad' }
  };
  function statusBadge(status) { const s = STATUS[status] || STATUS.pending; return `<span class="badge badge-${s.cls}">${s.label}</span>`; }

  /** Read a <form> into a plain object. Checkbox groups named "x[]" become arrays. */
  function readForm(form) {
    const out = {};
    Array.from(form.elements).forEach(el => {
      if (!el.name || el.disabled) return;
      if (el.name.endsWith('[]')) {
        const key = el.name.slice(0, -2);
        out[key] = out[key] || [];
        if (el.checked) out[key].push(el.value);
      } else if (el.type === 'checkbox') out[el.name] = el.checked;
      else if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; }
      else if (el.type !== 'file' && el.type !== 'submit' && el.type !== 'button') out[el.name] = el.value.trim();
    });
    return out;
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); }
    catch (e) {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (_) { /* ignore */ } ta.remove();
    }
    toast('Copied to clipboard', 'success', 1800);
  }

  function downloadFile(filename, text, type) {
    const blob = new Blob([text], { type: type || 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** Render the school name as a wordmark: "git" accent + "Strum" + small "club". */
  function brandMarkup(name) {
    const words = String(name || 'gitStrum club').trim().split(/\s+/);
    const tail = words.length > 1 ? words.pop() : '';
    let head = esc(words.join(' '));
    if (/^git/i.test(head)) head = `<span class="wm-accent">${head.slice(0, 3)}</span>${head.slice(3)}`;
    return head + (tail ? `<span class="wm-tail">${esc(tail)}</span>` : '');
  }

  /* ------------------------------------------------------------------ *
   * Toasts
   * ------------------------------------------------------------------ */
  const TOAST_ICON = { info: 'info', success: 'check', error: 'alert', warn: 'bell' };
  function toast(message, type, ms) {
    type = type || 'info';
    const root = $('#toast-root');
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.innerHTML = `${icon(TOAST_ICON[type] || 'info')}<span>${esc(message)}</span><button class="toast-x" type="button" aria-label="Dismiss">${icon('x')}</button>`;
    root.appendChild(el);
    while (root.children.length > 4) root.firstElementChild.remove();
    requestAnimationFrame(() => el.classList.add('show'));
    const close = () => { el.classList.remove('show'); setTimeout(() => el.remove(), 260); };
    el.querySelector('.toast-x').addEventListener('click', close);
    setTimeout(close, ms || 3800);
  }

  /* ------------------------------------------------------------------ *
   * Modals
   * ------------------------------------------------------------------ */
  const modalStack = [];
  let modalSeq = 0;
  /**
   * openModal({ title, kicker, body(html), size:'sm'|'md'|'lg'|'xl', onMount(el, api), onClose })
   * Returns api { el, close(), setBody(html) }.
   */
  function openModal(opts) {
    const id = `modal-${++modalSeq}`;
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `
      <div class="modal modal-${opts.size || 'md'}" role="dialog" aria-modal="true" aria-labelledby="${id}-title" id="${id}">
        <header class="modal-head">
          <div>${opts.kicker ? `<p class="kicker">${esc(opts.kicker)}</p>` : ''}<h2 id="${id}-title">${esc(opts.title || '')}</h2></div>
          <button class="icon-btn modal-close" type="button" aria-label="Close">${icon('x')}</button>
        </header>
        <div class="modal-body">${opts.body || ''}</div>
      </div>`;
    const prevFocus = document.activeElement;
    const api = {
      el: wrap.querySelector('.modal'),
      body: wrap.querySelector('.modal-body'),
      close() {
        if (!wrap.isConnected || wrap.dataset.closing) return;
        wrap.dataset.closing = '1';
        wrap.classList.remove('show');
        const i = modalStack.indexOf(api); if (i >= 0) modalStack.splice(i, 1);
        if (!modalStack.length) document.body.classList.remove('modal-open');
        setTimeout(() => wrap.remove(), 200);
        if (opts.onClose) opts.onClose();
        if (prevFocus && prevFocus.focus && document.contains(prevFocus)) prevFocus.focus();
      },
      setBody(html) { api.body.innerHTML = html; }
    };
    wrap.addEventListener('mousedown', e => { if (e.target === wrap) api.close(); });
    wrap.querySelector('.modal-close').addEventListener('click', () => api.close());
    $('#modal-root').appendChild(wrap);
    document.body.classList.add('modal-open');
    modalStack.push(api);
    requestAnimationFrame(() => wrap.classList.add('show'));
    if (opts.onMount) opts.onMount(api.el, api);
    const first = api.el.querySelector('[autofocus]') || api.el.querySelector('.modal-body input:not([type=hidden]):not([readonly]):not([disabled]), .modal-body select, .modal-body textarea');
    if (first) setTimeout(() => first.focus(), 30);
    return api;
  }
  function closeAllModals() { modalStack.slice().forEach(m => m.close()); }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && modalStack.length) modalStack[modalStack.length - 1].close(); });

  /** Promise-based confirm dialog. */
  function confirmDialog(message, o) {
    o = o || {};
    return new Promise(resolve => {
      let answered = false;
      openModal({
        title: o.title || 'Are you sure?', size: 'sm',
        body: `<p class="muted">${esc(message)}</p>
          <div class="modal-actions"><button class="btn btn-ghost" type="button" data-act="cancel">Cancel</button>
          <button class="btn ${o.danger ? 'btn-danger' : 'btn-primary'}" type="button" data-act="ok">${esc(o.okText || 'Confirm')}</button></div>`,
        onClose: () => { if (!answered) resolve(false); },
        onMount: (el, api) => {
          el.querySelector('[data-act=ok]').addEventListener('click', () => { answered = true; resolve(true); api.close(); });
          el.querySelector('[data-act=cancel]').addEventListener('click', () => api.close());
          setTimeout(() => el.querySelector('[data-act=ok]').focus(), 40);
        }
      });
    });
  }

  /* ------------------------------------------------------------------ *
   * Video embedding (large files: stream by URL, never store the bytes)
   * ------------------------------------------------------------------ */
  /** Classify a lesson URL -> { type, src, label }. Blocks javascript:/data: etc. */
  function classifyUrl(raw) {
    const u = String(raw || '').trim();
    if (!u) return { type: 'none', label: 'No source' };
    let m;
    if ((m = u.match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/i))) {
      return { type: 'youtube', label: 'YouTube', src: `https://www.youtube-nocookie.com/embed/${m[1]}?rel=0&modestbranding=1` };
    }
    if ((m = u.match(/vimeo\.com\/(?:video\/)?(\d+)/i))) return { type: 'vimeo', label: 'Vimeo', src: `https://player.vimeo.com/video/${m[1]}` };
    if ((m = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([\w-]+)/i))) return { type: 'drive', label: 'Google Drive', src: `https://drive.google.com/file/d/${m[1]}/preview` };
    const scheme = (u.match(/^([a-z][a-z0-9+.-]*):/i) || [])[1];
    if (scheme) {
      if (/^https?$/i.test(scheme)) return { type: 'file', label: 'Hosted file / CDN', src: u };
      if (/^blob$/i.test(scheme)) return { type: 'file', label: 'Local preview', src: u };
      return { type: 'invalid', label: 'Unsupported link' };
    }
    return { type: 'file', label: 'Local path', src: u };
  }

  /** HTML for a 16:9 player frame for a lesson URL. */
  function playerHTML(url, title) {
    const c = classifyUrl(url);
    let inner;
    if (c.type === 'file') {
      // preload="metadata": the browser fetches only headers/first bytes and then
      // streams the rest with HTTP range requests — fine for ~1 GB MP4/WebM files.
      inner = `<video class="player-media" controls preload="metadata" playsinline controlslist="nodownload" src="${esc(c.src)}"></video>`;
    } else if (c.type === 'youtube' || c.type === 'vimeo' || c.type === 'drive') {
      inner = `<iframe class="player-media" src="${esc(c.src)}" title="${esc(title || 'Lesson video')}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
    } else {
      inner = `<div class="player-empty">${icon('film')}<p>${c.type === 'invalid' ? 'This video link type is not supported.' : 'No video source set for this lesson yet.'}</p></div>`;
    }
    return `<div class="player-frame">${inner}</div>`;
  }
  /** Attach error handling to a freshly inserted player. */
  function wirePlayer(root) {
    const v = root.querySelector('video');
    if (!v) return;
    v.addEventListener('contextmenu', e => e.preventDefault());
    v.addEventListener('error', () => {
      const frame = v.closest('.player-frame');
      if (!frame) return;
      frame.innerHTML = `<div class="player-empty">${icon('alert')}<p><strong>Couldn't load this video.</strong><br>Check that the file exists at <code>${esc(v.getAttribute('src'))}</code> and that the host allows streaming (HTTP range requests). MP4 (H.264/AAC) or WebM work in all modern browsers.</p></div>`;
    });
  }

  /* ------------------------------------------------------------------ *
   * Router & app chrome
   * ------------------------------------------------------------------ */
  const VIEWS = ['landing', 'student', 'profile', 'admin'];
  let lastPath = null;

  function currentPath() { return location.hash.replace(/^#/, '') || '/'; }
  function navigate(path) { if (currentPath() === path) render(); else location.hash = path; }

  function showView(name) {
    VIEWS.forEach(v => { $(`#view-${v}`).hidden = v !== name; });
  }

  /** Render the current route. `soft` = data refresh (keep scroll position). */
  function render(soft) {
    const path = currentPath();
    const user = Auth.currentUser();
    const routeChanged = path !== lastPath;
    lastPath = path;
    renderChrome(user, path);

    if (path.startsWith('/admin')) {
      if (!user) { if (!soft) { openLoginModal({ next: path }); } showView('landing'); renderLanding(user); return; }
      if (user.role !== 'admin') { toast('The admin panel is for admins only.', 'warn'); navigate('/dashboard'); return; }
      showView('admin'); Admin.render(path, { soft: soft && !routeChanged });
    } else if (path === '/dashboard') {
      if (!user) { if (!soft) openLoginModal({ next: path }); showView('landing'); renderLanding(user); return; }
      if (user.role === 'admin') { navigate('/admin'); return; }
      showView('student'); Student.renderDashboard(user, { soft: soft && !routeChanged });
    } else if (path === '/profile') {
      if (!user) { if (!soft) openLoginModal({ next: path }); showView('landing'); renderLanding(user); return; }
      showView('profile'); Student.renderProfile(user, { soft: soft && !routeChanged });
    } else {
      showView('landing'); renderLanding(user);
    }
    if (routeChanged && !soft) window.scrollTo({ top: 0, behavior: 'auto' });
  }

  /** Header nav, brand wordmark, document title, settings-bound text, announcement. */
  function renderChrome(user, path) {
    const s = Store.getSettings();
    document.title = `${s.schoolName} — Guitar Music School`;
    $$('[data-brand]').forEach(el => { el.innerHTML = brandMarkup(s.schoolName); });
    const bound = {
      schoolName: s.schoolName, tagline: s.tagline, heroTitle: s.heroTitle, heroSubtitle: s.heroSubtitle,
      bkashNumber: s.bkashNumber, courseFee: money(s.courseFee), accessDays: s.accessDays,
      contactPhone: s.contactPhone, contactEmail: s.contactEmail
    };
    $$('[data-setting]').forEach(el => { const k = el.dataset.setting; if (k in bound) el.textContent = bound[k]; });

    const nav = $('#main-nav');
    const is = p => (path === p || (p !== '/' && path.startsWith(p)) ? ' active' : '');
    let html;
    if (!user) {
      html = `
        <a class="nav-link${is('/')}" href="#/">${icon('grid')} Home</a>
        <button class="nav-link" type="button" data-action="scroll" data-target="#courses">${icon('music')} Courses</button>
        <button class="nav-link" type="button" data-action="open-bkash">${icon('wallet')} Enroll with bKash</button>
        <button class="btn btn-primary btn-sm" type="button" data-action="open-login">${icon('user')} Login</button>`;
    } else if (user.role === 'admin') {
      html = `
        <a class="nav-link${is('/')}" href="#/">${icon('grid')} Site</a>
        <a class="nav-link${is('/admin')}" href="#/admin">${icon('sliders')} Admin panel</a>
        <a class="nav-link${is('/profile')}" href="#/profile">${icon('key')} Account</a>
        <button class="nav-link" type="button" data-action="logout">${icon('logout')} Logout</button>
        <span class="nav-user"><span class="avatar">${esc(initials(user.displayName))}</span>${esc(user.displayName)} <span class="badge badge-amber no-dot">admin</span></span>`;
    } else {
      html = `
        <a class="nav-link${is('/')}" href="#/">${icon('grid')} Home</a>
        <a class="nav-link${is('/dashboard')}" href="#/dashboard">${icon('play')} Dashboard</a>
        <a class="nav-link${is('/profile')}" href="#/profile">${icon('user')} Profile</a>
        <button class="nav-link" type="button" data-action="open-bkash">${icon('wallet')} Pay / Renew</button>
        <button class="nav-link" type="button" data-action="logout">${icon('logout')} Logout</button>
        <span class="nav-user"><span class="avatar">${esc(initials(user.displayName))}</span>${esc(user.displayName)}</span>`;
    }
    nav.innerHTML = html;
    renderAnnouncement(s);
  }

  function renderAnnouncement(s) {
    const a = s.announcement || {};
    const el = $('#announcement');
    const dismissKey = 'gitstrum_ann_dismissed';
    const dismissed = sessionStorage.getItem(dismissKey) === a.updatedAt;
    if (!a.enabled || !a.text || dismissed) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.innerHTML = `<div class="container announce-inner"><span class="onair-pill">ON AIR</span><span class="announce-text">${esc(a.text)}</span>
      <button class="toast-x" type="button" data-action="dismiss-announcement" aria-label="Dismiss announcement">${icon('x')}</button></div>`;
  }

  function maybeAnnouncementPopup() {
    const a = Store.getSettings().announcement || {};
    const key = 'gitstrum_ann_popup_seen';
    if (!a.enabled || !a.popup || !a.text || sessionStorage.getItem(key) === a.updatedAt) return;
    sessionStorage.setItem(key, a.updatedAt);
    openModal({
      kicker: 'Announcement', title: Store.getSettings().schoolName, size: 'sm',
      body: `<div class="callout">${icon('bell')}<p>${esc(a.text)}</p></div>
        <div class="modal-actions"><button class="btn btn-ghost" type="button" data-close>Close</button>
        <button class="btn btn-bkash" type="button" data-go>Enroll with bKash</button></div>`,
      onMount: (el, api) => {
        el.querySelector('[data-close]').onclick = () => api.close();
        el.querySelector('[data-go]').onclick = () => { api.close(); openBkashModal(); };
      }
    });
  }

  /* ------------------------------------------------------------------ *
   * Landing page
   * ------------------------------------------------------------------ */
  function renderLanding(user) {
    const cta = $('#hero-cta');
    if (user) {
      const dest = user.role === 'admin' ? '#/admin' : '#/dashboard';
      cta.innerHTML = `<a class="btn btn-primary btn-lg" href="${dest}">${icon('play')} ${user.role === 'admin' ? 'Open admin panel' : 'Go to my dashboard'}</a>
        ${user.role === 'student' ? `<button class="btn btn-bkash btn-lg" type="button" data-action="open-bkash">${icon('wallet')} Pay / renew with bKash</button>` : ''}`;
    } else {
      cta.innerHTML = `<button class="btn btn-bkash btn-lg" type="button" data-action="open-bkash">${icon('wallet')} Enroll with bKash</button>
        <button class="btn btn-lg" type="button" data-action="open-login">${icon('user')} Student / Admin login</button>`;
    }

    const all = Store.listPlaylists();
    const featured = all.filter(p => p.featured);
    const list = featured.length ? featured : all;
    const grid = $('#featured-grid');
    if (!list.length) { grid.innerHTML = `<div class="empty">${icon('music')}<p>Playlists are coming soon.</p></div>`; return; }
    grid.innerHTML = list.map(p => {
      const videos = Store.listVideos(p.id);
      const acc = user ? Auth.playlistAccess(user, p) : { state: 'locked', unlocked: 0, total: videos.length };
      const lockChip = acc.state === 'full' ? `<span class="badge badge-ok lock-chip">${icon('unlock')} Unlocked</span>`
        : acc.state === 'partial' ? `<span class="badge badge-info lock-chip">${acc.unlocked}/${acc.total} unlocked</span>`
        : acc.state === 'awaiting' ? `<span class="badge badge-warn lock-chip">Awaiting payment</span>`
        : `<span class="badge badge-muted lock-chip">${icon('lock')} Locked</span>`;
      const action = user && user.role === 'student' && (acc.state === 'full' || acc.state === 'partial')
        ? `<a class="btn btn-primary" href="#/dashboard" data-open-playlist="${esc(p.id)}">${icon('play')} Continue learning</a>`
        : user && user.role === 'admin'
          ? `<a class="btn" href="#/admin/playlists">${icon('edit')} Manage playlist</a>`
          : `<button class="btn btn-bkash" type="button" data-action="open-bkash" data-playlist="${esc(p.id)}">${icon('wallet')} Enroll via bKash</button>`;
      return `
        <article class="card course-card">
          <div class="course-cover cover-${esc(p.cover)}">${illus(p.cover)}<span class="badge badge-amber no-dot">${esc(p.level)}</span>${lockChip}</div>
          <div class="course-body">
            <h3>${esc(p.title)}</h3>
            <div class="course-meta"><span>${icon('film')} ${videos.length} lesson${videos.length === 1 ? '' : 's'}</span>${totalDuration(videos) ? `<span>${icon('play')} ${totalDuration(videos)}</span>` : ''}</div>
            <p>${esc(p.description)}</p>
            <ul class="lesson-teaser">
              ${videos.slice(0, 4).map(v => `<li>${icon(user && Auth.canAccessVideo(user, v) ? 'play' : 'lock')} ${esc(v.title)}</li>`).join('')}
              ${videos.length > 4 ? `<li class="faint">+ ${videos.length - 4} more</li>` : ''}
            </ul>
            ${action}
          </div>
        </article>`;
    }).join('');
  }

  /* ------------------------------------------------------------------ *
   * Manual bKash payment modal
   * ------------------------------------------------------------------ */
  function openBkashModal(opts) {
    opts = opts || {};
    const s = Store.getSettings();
    const user = Auth.currentUser();
    const student = user && user.role === 'student' ? user : null;
    const pre = new Set(opts.playlists || (student ? [] : []));
    const playlists = Store.listPlaylists();
    const isMerchant = /merchant/i.test(s.bkashAccountType);

    const body = `
      <div class="bkash-card">
        <div class="bk-row">
          <div>
            <div class="bk-label">bKash ${esc(s.bkashAccountType)} number</div>
            <div class="bk-number" id="bk-number">${esc(s.bkashNumber)}</div>
          </div>
          <button class="btn btn-sm" type="button" data-copy-number>${icon('copy')} Copy</button>
        </div>
        <div class="bk-row" style="margin-top:.6rem"><span>Course fee</span><strong style="font-size:1.25rem">${money(s.courseFee)}</strong></div>
      </div>
      <ol class="pay-steps">
        <li><span>Open the bKash app (or dial *247#) and choose <strong>${isMerchant ? 'Payment' : 'Send Money'}</strong>.</span></li>
        <li><span>Enter <strong>${esc(s.bkashNumber)}</strong> and the amount <strong>${money(s.courseFee)}</strong>.</span></li>
        <li><span>Reference: write your <strong>name or phone number</strong>. ${esc(s.paymentNote)}</span></li>
        <li><span>Copy the <strong>Transaction ID (TrxID)</strong> from the confirmation SMS — it looks like <code>9BX7K2LQ1A</code>.</span></li>
        <li><span>Submit the form below. We verify it and send your <strong>Login ID &amp; password</strong>${student ? ' / unlock your lessons' : ''}.</span></li>
      </ol>
      <form id="bkash-form" class="form-grid" novalidate>
        <label class="field"><span>Full name <b class="req">*</b></span><input name="name" type="text" autocomplete="name" required value="${esc(student ? student.name : '')}" ${student ? 'readonly' : ''}></label>
        <label class="field"><span>Mobile number <b class="req">*</b></span><input name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="01XXXXXXXXX" required value="${esc(student ? student.phone : '')}"></label>
        <label class="field"><span>bKash sender number <b class="req">*</b></span><input name="senderNumber" type="tel" inputmode="tel" placeholder="Number you paid from" required></label>
        <label class="field"><span>bKash TrxID <b class="req">*</b></span><input name="trxId" type="text" placeholder="e.g. 9BX7K2LQ1A" autocapitalize="characters" spellcheck="false" required style="text-transform:uppercase;font-family:var(--mono)"></label>
        <label class="field"><span>Amount paid (৳) <b class="req">*</b></span><input name="amount" type="number" min="1" step="1" required value="${esc(s.courseFee)}"></label>
        <label class="field"><span>Email <small class="faint">(optional)</small></span><input name="email" type="email" autocomplete="email" value="${esc(student ? student.email : '')}"></label>
        <div class="field full"><span class="field-label">Playlists you want</span>
          <div class="check-list">${playlists.map(p => `<label class="check-tile"><input type="checkbox" name="requestedPlaylists[]" value="${esc(p.id)}" ${pre.has(p.id) ? 'checked' : ''}> ${esc(p.title)}</label>`).join('') || '<span class="faint">No playlists yet</span>'}</div>
        </div>
        <label class="field full"><span>Message <small class="faint">(optional)</small></span><textarea name="message" rows="2" maxlength="500" placeholder="Preferred batch, questions…"></textarea></label>
        <label class="check full"><input type="checkbox" name="confirm" required> <span>I have sent the money and the TrxID above is correct.</span></label>
        <div class="form-error full" id="bkash-error" hidden></div>
        <div class="full"><button class="btn btn-bkash btn-block btn-lg" type="submit">${icon('upload')} Submit Payment Proof / Request Credentials</button></div>
      </form>`;

    openModal({
      kicker: student ? 'Renew or add lessons' : 'Manual bKash enrollment',
      title: `Pay ${s.schoolName} with bKash`, size: 'lg', body,
      onMount: (el, api) => {
        el.querySelector('[data-copy-number]').addEventListener('click', () => copyText(s.bkashNumber));
        const form = el.querySelector('#bkash-form');
        form.addEventListener('submit', e => {
          e.preventDefault();
          const err = el.querySelector('#bkash-error');
          const data = readForm(form);
          err.hidden = true;
          try {
            if (!data.confirm) throw new Error('Please confirm that you have sent the money.');
            if (!data.requestedPlaylists.length && playlists.length) throw new Error('Choose at least one playlist you want to join.');
            const req = Store.createRequest(Object.assign(data, { userId: student ? student.id : '' }));
            api.setBody(`
              <div class="success-panel">
                <div class="big-ico">${icon('check')}</div>
                <h3>Payment proof received!</h3>
                <p class="muted">Reference <strong>${esc(req.ref)}</strong> · TrxID <code>${esc(req.trxId)}</code> · ${money(req.amount)}</p>
                <p class="muted">${student ? 'Your lessons will unlock as soon as the admin verifies this payment.' : `We'll verify it and send your gitStrum club Login ID &amp; password to <strong>${esc(req.phone)}</strong>${req.email ? ' / ' + esc(req.email) : ''}.`}</p>
                <button class="btn btn-primary" type="button" data-done>Done</button>
              </div>`);
            api.el.querySelector('[data-done]').addEventListener('click', () => api.close());
            toast('Payment proof submitted — we will verify it shortly.', 'success');
          } catch (ex) {
            err.textContent = ex.message; err.hidden = false;
            err.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          }
        });
      }
    });
  }

  /* ------------------------------------------------------------------ *
   * Login modal
   * ------------------------------------------------------------------ */
  function openLoginModal(opts) {
    opts = opts || {};
    if ($('.modal-backdrop:not([data-closing]) #login-form')) return; // already open
    const admin = Store.listUsers('admin')[0];
    const showDemo = admin && admin.loginId === 'admin' && Store.verifyPassword(admin, 'admin123');
    openModal({
      kicker: 'Welcome back', title: `Log in to ${Store.getSettings().schoolName}`, size: 'sm',
      body: `
        <form id="login-form" class="stack" novalidate>
          <label class="field"><span>Login ID</span><input name="loginId" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required autofocus></label>
          <label class="field"><span>Password</span>
            <div class="input-group"><input name="password" type="password" autocomplete="current-password" required>
            <button class="icon-btn" type="button" data-toggle-pw aria-label="Show password">${icon('eye')}</button></div></label>
          <label class="check"><input type="checkbox" name="remember"> <span>Keep me signed in on this device</span></label>
          <div class="form-error" id="login-error" hidden></div>
          <button class="btn btn-primary btn-block" type="submit">${icon('key')} Log in</button>
          <p class="small muted" style="text-align:center;margin:0">New student? <button class="link-btn" type="button" data-to-bkash>Enroll with bKash</button> to get your Login ID.</p>
        </form>
        ${showDemo ? `<details class="demo-hint"><summary>Demo accounts</summary><p class="muted">Admin: <code>admin</code> / <code>admin123</code><br>Student (active): <code>rahim</code> / <code>student123</code><br>Student (pending): <code>nadia</code> / <code>student123</code><br>Student (expired): <code>tanvir</code> / <code>student123</code></p><p class="faint small">This hint disappears once the admin password is changed.</p></details>` : ''}`,
      onMount: (el, api) => {
        const form = el.querySelector('#login-form');
        const pw = form.elements.password;
        el.querySelector('[data-toggle-pw]').addEventListener('click', () => { pw.type = pw.type === 'password' ? 'text' : 'password'; });
        el.querySelector('[data-to-bkash]').addEventListener('click', () => { api.close(); openBkashModal(); });
        form.addEventListener('submit', e => {
          e.preventDefault();
          const d = readForm(form);
          const err = el.querySelector('#login-error');
          const res = Auth.login(d.loginId, pw.value, d.remember);
          if (!res.ok) { err.textContent = res.error; err.hidden = false; pw.select(); return; }
          api.close();
          toast(`Welcome, ${res.user.displayName}!`, 'success');
          const next = opts.next && !(opts.next.startsWith('/admin') && res.user.role !== 'admin') ? opts.next : (res.user.role === 'admin' ? '/admin' : '/dashboard');
          navigate(next);
        });
      }
    });
  }

  function logout() {
    Auth.logout();
    closeAllModals();
    toast('You have been logged out.', 'info');
    navigate('/');
  }

  /* ------------------------------------------------------------------ *
   * Global click actions (data-action="...")
   * ------------------------------------------------------------------ */
  const actions = {
    'open-login': () => openLoginModal(),
    'open-bkash': el => openBkashModal({ playlists: el.dataset.playlist ? [el.dataset.playlist] : [] }),
    'logout': () => logout(),
    'scroll': el => {
      const go = () => { const t = $(el.dataset.target); if (t) t.scrollIntoView({ behavior: 'smooth' }); };
      if (currentPath() !== '/') { navigate('/'); setTimeout(go, 60); } else go();
    },
    'dismiss-announcement': () => {
      sessionStorage.setItem('gitstrum_ann_dismissed', Store.getSettings().announcement.updatedAt);
      $('#announcement').hidden = true;
    }
  };

  function init() {
    document.getElementById('year').textContent = new Date().getFullYear();

    document.addEventListener('click', e => {
      const el = e.target.closest('[data-action]');
      if (el && actions[el.dataset.action]) { e.preventDefault(); actions[el.dataset.action](el); }
      // close mobile menu after choosing something
      if (e.target.closest('#main-nav a, #main-nav button')) { $('#main-nav').classList.remove('open'); $('.nav-toggle').setAttribute('aria-expanded', 'false'); }
      const op = e.target.closest('[data-open-playlist]');
      if (op) Student.focusPlaylist(op.dataset.openPlaylist);
    });
    $('.nav-toggle').addEventListener('click', () => {
      const open = $('#main-nav').classList.toggle('open');
      $('.nav-toggle').setAttribute('aria-expanded', String(open));
    });

    window.addEventListener('hashchange', () => render(false));

    // Re-render whenever data changes (this tab or another tab) so that admin
    // permission changes take effect in the student view immediately.
    Store.on((type, detail) => {
      if (type === 'error') { toast(detail.message, 'error', 7000); return; }
      if (type === 'change') render(true);
    });

    if (!Store.isPersistent()) toast('Browser storage is blocked — changes will not be saved. Use Admin → Backup to export.', 'warn', 8000);
    render(false);
    setTimeout(maybeAnnouncementPopup, 600);
  }

  global.UI = {
    $, $$, esc, icon, illus, fmtDate, fmtDateTime, money, initials, fmtBytes, parseDuration, totalDuration,
    statusBadge, STATUS, readForm, copyText, downloadFile, brandMarkup,
    toast, openModal, closeAllModals, confirm: confirmDialog,
    classifyUrl, playerHTML, wirePlayer,
    navigate, render, currentPath,
    openBkashModal, openLoginModal, logout, init
  };
})(window);
