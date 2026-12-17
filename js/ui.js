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
    paid: { label: 'Paid / Lifetime Access', cls: 'ok' },
    pending: { label: 'Pending Verification', cls: 'warn' }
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
   * Local video player (reads uploaded Blob from IndexedDB via VideoDB)
   * ------------------------------------------------------------------ */
  const activeBlobs = new WeakMap();
  let mountSeq = 0;

  function revokePlayerBlob(container) {
    if (!container) return;
    const prev = activeBlobs.get(container);
    if (prev) {
      URL.revokeObjectURL(prev);
      activeBlobs.delete(container);
    }
  }

  function youtubeThumb(url) {
    const id = Store.extractYouTubeId(url);
    return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : '';
  }

  function playerHTML(src, title, opts) {
    opts = opts || {};
    if (!src) {
      return `<div class="player-frame"><div class="player-empty">${icon('film')}<p>No video uploaded for this lesson yet.</p></div></div>`;
    }
    const ytId = Store.extractYouTubeId(src);
    if (ytId) {
      const qs = opts.autoplay ? 'autoplay=1&rel=0&modestbranding=1' : 'rel=0&modestbranding=1';
      return `<div class="player-frame"><iframe class="player-media" src="https://www.youtube-nocookie.com/embed/${ytId}?${qs}" title="${esc(title || 'Lesson video')}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
    }
    return `<div class="player-frame"><video class="player-media" controls ${opts.autoplay ? 'autoplay ' : ''}preload="metadata" playsinline controlslist="nodownload" src="${esc(src)}" title="${esc(title || 'Lesson video')}"></video></div>`;
  }

  function wirePlayer(root) {
    const v = root.querySelector('video');
    if (!v) return;
    v.addEventListener('contextmenu', e => e.preventDefault());
    v.addEventListener('error', () => {
      const frame = v.closest('.player-frame');
      if (!frame) return;
      frame.innerHTML = `<div class="player-empty">${icon('alert')}<p><strong>Couldn't play this video.</strong><br>Make sure it is a browser-supported format (MP4 H.264/AAC or WebM) and re-upload if needed.</p></div>`;
    });
  }

  /** Mount a video URL (YouTube unlisted, Supabase Storage, or local preview blob) into `container`. */
  function mountVideoPlayer(container, url, title, opts) {
    if (!container) return;
    revokePlayerBlob(container);
    container.innerHTML = playerHTML(url, title, opts);
    wirePlayer(container);
  }

  function videoThumbHTML(v, canPlay) {
    if (!canPlay) {
      return `<button class="vid-thumb is-locked" type="button" data-hp="locked" aria-label="Pay to unlock"><span class="vid-thumb-play"><span>${icon('lock')}</span></span></button>`;
    }
    const thumb = youtubeThumb(v.videoUrl);
    return `<button class="vid-thumb" type="button" data-hp="watch" data-id="${esc(v.id)}" aria-label="Play ${esc(v.title)}">
      ${thumb ? `<img src="${esc(thumb)}" alt="${esc(v.title)}" loading="lazy">` : icon('film')}
      <span class="vid-thumb-play"><span>${icon('play')}</span></span>
    </button>`;
  }

  function renderSyncBanner(st) {
    const el = $('#sync-banner');
    if (!el) return;
    if (st.loading && !st.ready) {
      el.hidden = false;
      el.innerHTML = `<div class="sync-bar"><span class="row"><span class="spinner"></span> Connecting to Supabase…</span></div>`;
    } else if (st.error) {
      el.hidden = false;
      el.innerHTML = `<div class="sync-bar err"><span>${icon('alert')} ${esc(st.error)}</span><button class="btn btn-sm" type="button" data-action="retry-sync">Retry</button></div>`;
    } else {
      el.hidden = true;
      el.innerHTML = '';
    }
  }

  /* ------------------------------------------------------------------ *
   * Router & app chrome
   * ------------------------------------------------------------------ */
  const VIEWS = ['landing', 'student', 'courses', 'profile', 'admin'];
  let lastPath = null;

  function currentPath() { return location.hash.replace(/^#/, '') || '/'; }
  function navigate(path) { if (currentPath() === path) render(); else location.hash = path; }

  function showView(name) {
    VIEWS.forEach(v => { $(`#view-${v}`).hidden = v !== name; });
  }

  /** Render the current route. `soft` = data refresh (keep scroll position). */
  function render(soft) {
    const path = currentPath();
    const st = Store.getStatus();
    const user = Auth.currentUser();
    const routeChanged = path !== lastPath;
    lastPath = path;
    renderChrome(user, path);
    renderSyncBanner(st);

    if (path.startsWith('/admin')) {
      clearHomePlayer();
      if (!user) {
        if (st.loading && !st.ready) { showView('admin'); $('#view-admin').innerHTML = `<div class="page container"><div class="loading-state"><span class="spinner"></span> Loading admin panel…</div></div>`; return; }
        if (!soft) openLoginModal({ next: path });
        showView('landing'); renderLanding(user); return;
      }
      if (user.role !== 'admin') { toast('The admin panel is for admins only.', 'warn'); navigate('/dashboard'); return; }
      showView('admin'); Admin.render(path, { soft: soft && !routeChanged });
    } else if (path === '/dashboard') {
      clearHomePlayer();
      if (!user) {
        if (st.loading && !st.ready) { showView('student'); $('#view-student').innerHTML = `<div class="page container"><div class="loading-state"><span class="spinner"></span> Loading dashboard…</div></div>`; return; }
        if (!soft) openLoginModal({ next: path });
        showView('landing'); renderLanding(user); return;
      }
      if (user.role === 'admin') { navigate('/admin'); return; }
      showView('student'); Student.renderDashboard(user, { soft: soft && !routeChanged });
    } else if (path === '/courses' || path.startsWith('/courses/')) {
      const seg = path.replace(/^\/courses\/?/, '').split('/')[0];
      if (seg && Store.getPlaylist(seg)) homeState.courseId = seg;
      navigate('/');
      return;
    } else if (path === '/profile') {
      clearHomePlayer();
      if (!user) {
        if (st.loading && !st.ready) { showView('profile'); $('#view-profile').innerHTML = `<div class="page container"><div class="loading-state"><span class="spinner"></span> Loading profile…</div></div>`; return; }
        if (!soft) openLoginModal({ next: path });
        showView('landing'); renderLanding(user); return;
      }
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
      bkashNumber: s.bkashNumber, courseFee: money(s.courseFee),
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
        <button class="nav-link" type="button" data-action="open-bkash">${icon('wallet')} Enroll</button>
        <button class="btn btn-primary btn-sm" type="button" data-action="open-login">${icon('user')} Login</button>`;
    } else if (user.role === 'admin') {
      html = `
        <a class="nav-link${is('/')}" href="#/">${icon('grid')} Home</a>
        <a class="nav-link${is('/admin')}" href="#/admin">${icon('sliders')} Admin panel</a>
        <a class="nav-link${is('/profile')}" href="#/profile">${icon('key')} Account</a>
        <button class="nav-link" type="button" data-action="logout">${icon('logout')} Logout</button>
        <span class="nav-user"><span class="avatar">${esc(initials(user.displayName))}</span>${esc(user.displayName)} <span class="badge badge-amber no-dot">admin</span></span>`;
    } else {
      html = `
        <a class="nav-link${is('/')}" href="#/">${icon('grid')} Home</a>
        <a class="nav-link${is('/dashboard')}" href="#/dashboard">${icon('wallet')} Dashboard</a>
        <a class="nav-link${is('/profile')}" href="#/profile">${icon('user')} Profile</a>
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
   * Home page + inline playlist viewer (no page navigation needed)
   * ------------------------------------------------------------------ */
  const homeState = {
    userId: null,
    courseId: null,
    currentVideoId: null,
    renderedKey: null,
    dragIdx: -1
  };

  function clearHomePlayer() {
    const slot = $('#home-player-slot');
    if (slot) revokePlayerBlob(slot);
    homeState.currentVideoId = null;
    homeState.renderedKey = null;
  }

  function bindHomePlaylist(panel) {
    panel.addEventListener('click', async e => {
      const user = Auth.currentUser();
      if (!user) return;
      const course = homeState.courseId ? Store.getPlaylist(homeState.courseId) : null;
      if (!course) return;

      const btn = e.target.closest('[data-hp]');
      if (!btn) return;
      const act = btn.dataset.hp;
      const id = btn.dataset.id;

      try {
        if (act === 'close-panel') {
          clearHomePlayer();
          homeState.courseId = null;
          renderLanding(user);
        } else if (act === 'upload' && user.role === 'admin') {
          Admin.openVideoModal(null, course.id);
        } else if (act === 'edit' && user.role === 'admin') {
          Admin.openVideoModal(Store.getVideo(id));
        } else if (act === 'delete' && user.role === 'admin') {
          const v = Store.getVideo(id);
          if (!v) return;
          const ok = await confirmDialog(`Delete "${v.title}" and remove its uploaded video file?`, { title: 'Delete video', danger: true, okText: 'Delete' });
          if (ok) {
            if (homeState.currentVideoId === id) clearHomePlayer();
            await Store.deleteVideo(id);
            toast('Video deleted.', 'info');
          }
        } else if (act === 'move-up' && user.role === 'admin') {
          await Store.moveVideo(id, -1);
        } else if (act === 'move-down' && user.role === 'admin') {
          await Store.moveVideo(id, 1);
        } else if (act === 'watch') {
          const v = Store.getVideo(id);
          if (!v || !Auth.canAccessVideo(user, v)) {
            Student.openPayToUnlockModal(course, user);
            return;
          }
          homeState.currentVideoId = id;
          renderHomePlaylist(user, true);
        } else if (act === 'locked') {
          Student.openPayToUnlockModal(course, user);
        } else if (act === 'close-player') {
          clearHomePlayer();
          renderHomePlaylist(user, false);
        } else if (act === 'complete' && homeState.currentVideoId) {
          const done = await Store.toggleProgress(user.id, homeState.currentVideoId);
          toast(done ? 'Video marked complete!' : 'Marked as not complete.', done ? 'success' : 'info', 2000);
        } else if (act === 'prev' || act === 'next') {
          const list = Auth.accessibleVideos(user, course);
          const i = list.findIndex(x => x.id === homeState.currentVideoId);
          const target = list[i + (act === 'next' ? 1 : -1)];
          if (target) {
            homeState.currentVideoId = target.id;
            renderHomePlaylist(user, true);
          }
        }
      } catch (err) {
        toast(err.message || 'Could not complete action.', 'error');
      }
    });

    // Drag-and-drop sequence reordering for admin inside the Home playlist
    panel.addEventListener('dragstart', e => {
      const row = e.target.closest('tr[data-drag-idx]');
      if (!row || !Auth.isAdmin()) return;
      homeState.dragIdx = Number(row.dataset.dragIdx);
      row.classList.add('dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(homeState.dragIdx));
      }
    });
    panel.addEventListener('dragover', e => {
      const row = e.target.closest('tr[data-drag-idx]');
      if (!row || homeState.dragIdx < 0 || !Auth.isAdmin()) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      $$('tr.drag-over', panel).forEach(r => { if (r !== row) r.classList.remove('drag-over'); });
      row.classList.add('drag-over');
    });
    panel.addEventListener('dragleave', e => {
      const row = e.target.closest('tr[data-drag-idx]');
      if (row) row.classList.remove('drag-over');
    });
    panel.addEventListener('drop', async e => {
      const row = e.target.closest('tr[data-drag-idx]');
      if (!row || homeState.dragIdx < 0 || !Auth.isAdmin()) return;
      e.preventDefault();
      const from = homeState.dragIdx;
      const to = Number(row.dataset.dragIdx);
      homeState.dragIdx = -1;
      $$('tr.drag-over, tr.dragging', panel).forEach(r => r.classList.remove('drag-over', 'dragging'));
      if (homeState.courseId && from !== to) {
        try {
          await Store.reorderVideo(homeState.courseId, from, to);
          toast('Video order saved.', 'success', 1600);
        } catch (err) {
          toast(err.message || 'Could not reorder videos.', 'error');
        }
      }
    });
    panel.addEventListener('dragend', () => {
      homeState.dragIdx = -1;
      $$('tr.drag-over, tr.dragging', panel).forEach(r => r.classList.remove('drag-over', 'dragging'));
    });
  }

  /* Courses currently being prepared — shown as "Coming Soon" to visitors & students
     (Admin can still click them on Home to upload & organize videos ahead of launch). */
  const COMING_SOON_IDS = new Set(['pl_220']);
  function isComingSoon(course) { return !!course && COMING_SOON_IDS.has(course.id); }

  function renderLanding(user) {
    const uid = user ? user.id : null;
    if (homeState.userId !== uid) {
      clearHomePlayer();
      homeState.userId = uid;
      homeState.courseId = null;
    }

    const cta = $('#hero-cta');
    if (user) {
      cta.hidden = true;
      cta.innerHTML = '';
    } else {
      cta.hidden = false;
      cta.innerHTML = `<button class="btn btn-bkash btn-lg" type="button" data-action="open-bkash">${icon('wallet')} Enroll (bKash / TapTap)</button>
        <button class="btn btn-lg" type="button" data-action="open-login">${icon('user')} Student / Admin login</button>`;
    }

    const list = Store.listPlaylists();
    const grid = $('#featured-grid');
    if (!list.length) {
      const st = Store.getStatus();
      grid.innerHTML = st.loading
        ? `<div class="loading-state" style="grid-column:1/-1"><span class="spinner"></span> Loading courses…</div>`
        : `<div class="empty" style="grid-column:1/-1">${icon('music')}<p>${st.error ? esc(st.error) : 'No courses found yet. Run schema.sql in Supabase SQL Editor.'}</p></div>`;
      renderHomePlaylist(user, false);
      return;
    }
    const isAdmin = user && user.role === 'admin';
    const isStudent = user && user.role === 'student';

    grid.innerHTML = list.map(p => {
      const videos = Store.listVideos(p.id);
      const soon = isComingSoon(p);
      const acc = user ? Auth.playlistAccess(user, p) : { state: 'locked', unlocked: 0, total: videos.length };
      const unlocked = isAdmin || (!soon && (acc.state === 'full' || acc.state === 'partial'));
      const selected = homeState.courseId === p.id;
      const lockChip = isAdmin
        ? `<span class="badge badge-amber no-dot lock-chip">${soon ? 'Coming Soon · Manage' : 'Manage'}</span>`
        : soon
          ? `<span class="badge badge-amber no-dot lock-chip">Coming Soon</span>`
          : acc.state === 'full' ? `<span class="badge badge-ok lock-chip">${icon('unlock')} Unlocked</span>`
            : acc.state === 'partial' ? `<span class="badge badge-info lock-chip">${acc.unlocked}/${acc.total} unlocked</span>`
              : acc.state === 'awaiting' ? `<span class="badge badge-warn lock-chip">${icon('lock')} Pending payment</span>`
                : `<span class="badge badge-muted lock-chip">${icon('lock')} Locked</span>`;

      const action = isAdmin
        ? `<span class="btn ${selected ? 'btn-ok' : 'btn-primary'}">${icon('film')} ${selected ? 'Viewing playlist' : 'Open playlist & upload'}</span>`
        : soon
          ? `<button class="btn" type="button" disabled>${icon('bell')} Coming Soon</button>`
          : isStudent && unlocked
            ? `<span class="btn ${selected ? 'btn-ok' : 'btn-primary'}">${icon('play')} ${selected ? 'Viewing playlist' : 'Open playlist'}</span>`
            : isStudent
              ? `<span class="btn btn-bkash">${icon('lock')} Pay to unlock</span>`
              : `<button class="btn btn-bkash" type="button" data-action="open-bkash" data-playlist="${esc(p.id)}">${icon('wallet')} Enroll (bKash / TapTap)</button>`;

      const clickable = isAdmin || (isStudent && !soon);
      return `
        <article class="card course-card${soon && !isAdmin ? ' is-locked-card' : ''}${clickable ? ` course-card-click${unlocked ? '' : ' is-locked-card'}${selected ? ' is-selected-card' : ''}` : ''}" ${clickable ? `data-home-course="${esc(p.id)}" role="button" tabindex="0"` : ''}>
          <div class="course-cover cover-${esc(p.cover)}">${illus(p.cover)}<span class="badge badge-amber no-dot">${esc(p.level)}</span>${lockChip}</div>
          <div class="course-body">
            <h3>${esc(p.title)}</h3>
            <div class="course-meta">${soon && !isAdmin ? `<span>${icon('bell')} Coming Soon</span>` : `<span>${icon('film')} ${videos.length} video${videos.length === 1 ? '' : 's'}</span>`}</div>
            <p>${esc(p.description)}</p>
            ${action}
          </div>
        </article>`;
    }).join('');

    renderHomePlaylist(user, false);
  }

  function renderHomePlaylist(user, scrollPlayer) {
    const panel = $('#home-playlist-panel');
    if (!panel) return;
    if (!panel.dataset.bound) {
      bindHomePlaylist(panel);
      panel.dataset.bound = '1';
    }

    if (!user || !homeState.courseId) {
      clearHomePlayer();
      panel.hidden = true;
      panel.innerHTML = '';
      return;
    }

    const course = Store.getPlaylist(homeState.courseId);
    if (!course) {
      clearHomePlayer();
      homeState.courseId = null;
      panel.hidden = true;
      panel.innerHTML = '';
      return;
    }

    const isAdmin = user.role === 'admin';
    if (!isAdmin && isComingSoon(course)) {
      clearHomePlayer();
      homeState.courseId = null;
      panel.hidden = true;
      panel.innerHTML = '';
      toast(`${course.title} is coming soon!`, 'info');
      return;
    }
    const acc = Auth.playlistAccess(user, course);
    if (!isAdmin && acc.state !== 'full' && acc.state !== 'partial') {
      clearHomePlayer();
      homeState.courseId = null;
      panel.hidden = true;
      panel.innerHTML = '';
      toast('Your access to this course was updated.', 'warn');
      return;
    }

    panel.hidden = false;
    const sameShell = panel.dataset.course === course.id && panel.dataset.role === user.role && $('#home-pl-body', panel);
    if (!sameShell) {
      panel.dataset.course = course.id;
      panel.dataset.role = user.role;
      panel.innerHTML = `
        <article class="card studio-player" id="home-player-card" style="margin-bottom:1.25rem" hidden>
          <div id="home-player-slot"></div>
          <div class="player-meta" id="home-player-meta"></div>
        </article>
        <article class="card pl-admin">
          <header class="pl-admin-head">
            <span class="mini-cover">${illus(course.cover)}</span>
            <div class="grow">
              <div class="row">
                <h3>${esc(course.title)} Playlist</h3>
                <span class="badge badge-amber no-dot">${esc(course.level)}</span>
              </div>
              <p class="small muted" style="margin:0" id="home-pl-sub"></p>
            </div>
            <div class="row">
              ${isAdmin ? `<button class="btn btn-sm btn-primary" type="button" data-hp="upload">${icon('plus')} Add video</button>` : ''}
              <button class="icon-btn sm" type="button" title="Close playlist" data-hp="close-panel">${icon('x')}</button>
            </div>
          </header>
          <div id="home-pl-body"></div>
        </article>`;
    }

    const videos = Store.listVideos(course.id);
    const sub = $('#home-pl-sub', panel);
    if (sub) {
      sub.textContent = isAdmin
        ? `${videos.length} video${videos.length === 1 ? '' : 's'} — drag rows to reorder sequence or upload new videos.`
        : `${videos.length} video${videos.length === 1 ? '' : 's'} — click any video to watch.`;
    }

    const body = $('#home-pl-body', panel);
    if (!videos.length) {
      body.innerHTML = isAdmin
        ? `<div class="empty">${icon('upload')}<p>No videos in <strong>${esc(course.title)}</strong> yet. Click <strong>Upload video</strong> above to add one from your computer.</p></div>`
        : `<div class="empty">${icon('film')}<p>No videos have been uploaded to <strong>${esc(course.title)}</strong> yet.</p></div>`;
    } else if (isAdmin) {
      const rows = videos.map((v, idx) => {
        const isPlaying = v.id === homeState.currentVideoId;
        const isYT = !!Store.extractYouTubeId(v.videoUrl);
        return `
          <tr draggable="true" data-drag-idx="${idx}" class="${isPlaying ? 'playlist-row-active' : ''}">
            <td data-label="Order" style="width:68px">
              <span class="drag-handle" title="Drag to reorder"><span class="drag-dots">⋮⋮</span> ${idx + 1}</span>
            </td>
            <td data-label="Video">
              <div class="vid-cell">
                ${videoThumbHTML(v, true)}
                <div>
                  <button class="vid-title-btn" type="button" data-hp="watch" data-id="${esc(v.id)}">${esc(v.title)}</button>
                  <small>${isYT ? 'YouTube (Unlisted)' : `${esc(v.fileName || 'Uploaded video')} · ${fmtBytes(v.fileSize || 0)}`}</small>
                </div>
              </div>
            </td>
            <td class="actions">
              <button class="icon-btn sm" type="button" title="Move up" data-hp="move-up" data-id="${esc(v.id)}" ${idx === 0 ? 'disabled' : ''}>${icon('up')}</button>
              <button class="icon-btn sm" type="button" title="Move down" data-hp="move-down" data-id="${esc(v.id)}" ${idx === videos.length - 1 ? 'disabled' : ''}>${icon('down')}</button>
              <button class="btn btn-sm ${isPlaying ? 'btn-ok' : 'btn-primary'}" type="button" data-hp="watch" data-id="${esc(v.id)}">${icon('play')} ${isPlaying ? 'Playing' : 'Play'}</button>
              <button class="icon-btn sm" type="button" title="Edit video" data-hp="edit" data-id="${esc(v.id)}">${icon('edit')}</button>
              <button class="icon-btn sm danger" type="button" title="Delete video" data-hp="delete" data-id="${esc(v.id)}">${icon('trash')}</button>
            </td>
          </tr>`;
      }).join('');
      body.innerHTML = `
        <div class="table-wrap">
          <table class="table stack-sm">
            <thead><tr><th>#</th><th>Video</th><th style="text-align:right">Actions</th></tr></thead>
            <tbody id="home-pl-tbody">${rows}</tbody>
          </table>
        </div>`;
    } else {
      const rows = videos.map((v, idx) => {
        const canPlay = Auth.canAccessVideo(user, v);
        const isPlaying = v.id === homeState.currentVideoId;
        const done = !!user.progress[v.id];
        return `
          <tr class="${isPlaying ? 'playlist-row-active' : ''}">
            <td data-label="#" style="width:42px">${idx + 1}</td>
            <td data-label="Video">
              <div class="vid-cell">
                ${videoThumbHTML(v, canPlay)}
                <div>
                  ${canPlay
            ? `<button class="vid-title-btn" type="button" data-hp="watch" data-id="${esc(v.id)}">${esc(v.title)}</button>`
            : `<strong>${esc(v.title)}</strong>`}
                </div>
              </div>
            </td>
            <td data-label="Status">
              ${!canPlay ? `<span class="badge badge-muted">${icon('lock')} Locked</span>`
            : isPlaying ? `<span class="badge badge-amber">Now playing</span>`
              : done ? `<span class="badge badge-ok">Completed</span>`
                : `<span class="badge badge-info">Ready</span>`}
            </td>
            <td class="actions">
              ${canPlay
            ? `<button class="btn btn-sm ${isPlaying ? 'btn-ok' : 'btn-primary'}" type="button" data-hp="watch" data-id="${esc(v.id)}">${icon('play')} ${isPlaying ? 'Playing' : 'Watch'}</button>`
            : `<button class="btn btn-sm btn-bkash" type="button" data-hp="locked">${icon('lock')} Pay to unlock</button>`}
            </td>
          </tr>`;
      }).join('');
      body.innerHTML = `
        <div class="table-wrap">
          <table class="table stack-sm">
            <thead><tr><th>#</th><th>Video</th><th>Status</th><th style="text-align:right">Watch</th></tr></thead>
            <tbody id="home-pl-tbody">${rows}</tbody>
          </table>
        </div>`;
    }

    // Update inline player card
    const card = $('#home-player-card', panel);
    const slot = $('#home-player-slot', panel);
    const meta = $('#home-player-meta', panel);
    if (!homeState.currentVideoId) {
      card.hidden = true;
      return;
    }
    const v = Store.getVideo(homeState.currentVideoId);
    if (!v || v.playlistId !== course.id || !Auth.canAccessVideo(user, v)) {
      clearHomePlayer();
      card.hidden = true;
      return;
    }
    card.hidden = false;
    const key = `${v.id}|${v.videoUrl}`;
    if (homeState.renderedKey !== key) {
      homeState.renderedKey = key;
      mountVideoPlayer(slot, v.videoUrl, v.title, { autoplay: true });
    }
    const playable = Auth.accessibleVideos(user, course);
    const idx = playable.findIndex(x => x.id === v.id);
    const done = !!user.progress[v.id];
    meta.innerHTML = `
      <div class="row-between">
        <div>
          <p class="kicker" style="margin-bottom:.2rem">${esc(course.title)} · Video ${course.videoIds.indexOf(v.id) + 1}</p>
          <h2 style="margin:0">${esc(v.title)}</h2>
        </div>
        <button class="btn btn-sm btn-ghost" type="button" data-hp="close-player">${icon('x')} Close player</button>
      </div>
      <div class="row" style="margin-top:1rem">
        <button class="btn btn-sm" type="button" data-hp="prev" ${idx <= 0 ? 'disabled' : ''}>${icon('up')} Previous</button>
        ${isAdmin ? '' : `<button class="btn btn-sm ${done ? 'btn-ok' : ''}" type="button" data-hp="complete">${icon('check')} ${done ? 'Completed' : 'Mark complete'}</button>`}
        <button class="btn btn-sm btn-primary" type="button" data-hp="next" ${idx < 0 || idx >= playable.length - 1 ? 'disabled' : ''}>${icon('next')} Next video</button>
      </div>`;
    if (scrollPlayer) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /* ------------------------------------------------------------------ *
   * Manual Payment Modal (bKash for Bangladesh + TapTap Send for Intl)
   * ------------------------------------------------------------------ */
  function openBkashModal(opts) {
    opts = opts || {};
    const s = Store.getSettings();
    const user = Auth.currentUser();
    const student = user && user.role === 'student' ? user : null;
    const pre = new Set((opts.playlists || []).filter(id => !COMING_SOON_IDS.has(id)));
    const playlists = Store.listPlaylists();
    const available = playlists.filter(p => !isComingSoon(p));
    if (!pre.size && available.length === 1) pre.add(available[0].id);
    const isMerchant = /merchant/i.test(s.bkashAccountType);
    const tt = s.taptap || {};
    const taptapEnabled = tt.enabled !== false;
    const taptapFee = Number(tt.feeUsd || Store.TAPTAP_FEE_USD).toFixed(2);
    const taptapName = tt.recipientName || 'Adittya Dey';
    const taptapDelivery = tt.deliveryMethod || 'Mobile Wallet → bKash';
    const taptapNote = tt.note || 'For International Students Only';
    const rawIntlNum = tt.number || ('+880 ' + Store.cleanPhone(s.bkashNumber).replace(/^0/, ''));
    const intlBkashCopy = rawIntlNum.replace(/\s+/g, '');
    const intlBkashDisplay = rawIntlNum;
    const initialMethod = (taptapEnabled && opts.method === 'taptap') ? 'taptap' : 'bkash';

    const body = `
      ${taptapEnabled ? `
      <div class="pay-method-tabs" role="tablist" aria-label="Payment method">
        <button class="pay-method-tab${initialMethod === 'bkash' ? ' active' : ''}" type="button" role="tab" aria-selected="${initialMethod === 'bkash'}" data-pay-tab="bkash">
          <span class="pm-title">${icon('wallet')} bKash</span>
          <span class="pm-sub">Bangladesh · ${money(s.courseFee)}</span>
        </button>
        <button class="pay-method-tab${initialMethod === 'taptap' ? ' active' : ''}" type="button" role="tab" aria-selected="${initialMethod === 'taptap'}" data-pay-tab="taptap">
          <span class="pm-title">${icon('wallet')} TapTap Send</span>
          <span class="pm-sub">${esc(taptapNote)} · $${taptapFee}</span>
        </button>
      </div>` : ''}

      <div id="pay-panel-bkash" ${initialMethod === 'bkash' ? '' : 'hidden'}>
        <div class="bkash-card">
          <div class="bk-row">
            <div>
              <div class="bk-label">bKash ${esc(s.bkashAccountType)} number</div>
              <div class="bk-number" id="bk-number">${esc(s.bkashNumber)}</div>
            </div>
            <button class="btn btn-sm" type="button" data-copy-number>${icon('copy')} Copy</button>
          </div>
          <div class="bk-row" style="margin-top:.6rem"><span>Enrollment fee</span><strong style="font-size:1.25rem">${money(s.courseFee)}</strong></div>
        </div>
        <ol class="pay-steps">
          <li><span>Open the bKash app (or dial *247#) and choose <strong>${isMerchant ? 'Payment' : 'Send Money'}</strong>.</span></li>
          <li><span>Enter <strong>${esc(s.bkashNumber)}</strong> and the amount <strong>${money(s.courseFee)}</strong>.</span></li>
          <li><span>Reference: write your <strong>name or phone number</strong>. ${esc(s.paymentNote)}</span></li>
          <li><span>Copy the <strong>Transaction ID (TrxID)</strong> from the confirmation SMS — it looks like <code>9BX7K2LQ1A</code>.</span></li>
          <li><span>Submit the form below. We verify it and send your <strong>Login ID &amp; password</strong>${student ? ' / unlock your lessons' : ''}.</span></li>
        </ol>
      </div>

      <div id="pay-panel-taptap" ${initialMethod === 'taptap' ? '' : 'hidden'}>
        <div class="bkash-card taptap-card">
          <div class="taptap-intl-pill">${esc(taptapNote)}</div>
          <div class="bk-row">
            <div>
              <div class="bk-label">Recipient bKash number (Bangladesh)</div>
              <div class="bk-number">${esc(intlBkashDisplay)}</div>
            </div>
            <button class="btn btn-sm" type="button" data-copy-intl-number>${icon('copy')} Copy number</button>
          </div>
          <div class="bk-row" style="margin-top:.65rem;padding-top:.65rem;border-top:1px solid rgba(255,255,255,.2)">
            <div><span style="opacity:.85;font-size:.82rem">Recipient name</span><br><strong style="font-size:1.05rem">${esc(taptapName)}</strong></div>
            <button class="btn btn-sm" type="button" data-copy-name>${icon('copy')} Copy name</button>
          </div>
          <div class="bk-row" style="margin-top:.55rem">
            <span>Delivery method</span>
            <strong>${esc(taptapDelivery)}</strong>
          </div>
          <div class="bk-row" style="margin-top:.45rem"><span>International enrollment fee</span><strong style="font-size:1.25rem">$${taptapFee} USD</strong></div>
        </div>
        <ol class="pay-steps taptap-steps">
          <li><span><strong>${esc(taptapNote)}:</strong> Open the <strong>TapTap Send</strong> app and choose <strong>Bangladesh</strong> as the destination.</span></li>
          <li><span>For <strong>Delivery method</strong>, choose <strong>${esc(taptapDelivery)}</strong>.</span></li>
          <li><span>Enter recipient name <strong>${esc(taptapName)}</strong> and bKash number <strong>${esc(intlBkashDisplay)}</strong>, then send <strong>$${taptapFee}</strong>.</span></li>
          <li><span>Copy the <strong>Transfer ID / Reference</strong> from your TapTap Send confirmation receipt.</span></li>
          <li><span>Submit the form below. We verify your transfer and send your <strong>Login ID &amp; password</strong>${student ? ' / unlock your lessons' : ''}.</span></li>
        </ol>
      </div>

      <form id="bkash-form" class="form-grid" novalidate>
        <input type="hidden" name="paymentMethod" id="pay-method-input" value="${initialMethod}">
        <label class="field"><span>Full name <b class="req">*</b></span><input name="name" type="text" autocomplete="name" required value="${esc(student ? student.name : '')}" ${student ? 'readonly' : ''}></label>
        <label class="field"><span id="lbl-phone">Mobile number <b class="req">*</b></span><input name="phone" id="inp-phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="01XXXXXXXXX" required value="${esc(student ? student.phone : '')}"></label>
        <label class="field"><span id="lbl-sender">bKash sender number <b class="req">*</b></span><input name="senderNumber" id="inp-sender" type="tel" inputmode="tel" placeholder="Number you paid from" required></label>
        <label class="field"><span id="lbl-trx">bKash TrxID <b class="req">*</b></span><input name="trxId" id="inp-trx" type="text" placeholder="e.g. 9BX7K2LQ1A" autocapitalize="characters" spellcheck="false" required style="text-transform:uppercase;font-family:var(--mono)"></label>
        <label class="field"><span id="lbl-amount">Amount paid (৳) <b class="req">*</b></span><input name="amount" id="inp-amount" type="number" min="1" step="1" required value="${esc(s.courseFee)}"></label>
        <label class="field"><span>Email <small class="faint">(optional)</small></span><input name="email" type="email" autocomplete="email" value="${esc(student ? student.email : '')}"></label>
        <div class="field full"><span class="field-label">Courses you want</span>
          <div class="check-list">${playlists.map(p => isComingSoon(p)
            ? `<label class="check-tile" style="opacity:.6;cursor:not-allowed"><input type="checkbox" disabled> ${esc(p.title)} <span class="badge badge-amber no-dot" style="margin-left:auto">Coming Soon</span></label>`
            : `<label class="check-tile"><input type="checkbox" name="requestedPlaylists[]" value="${esc(p.id)}" ${pre.has(p.id) ? 'checked' : ''}> ${esc(p.title)}</label>`
          ).join('')}</div>
        </div>
        <label class="field full"><span>Message <small class="faint">(optional)</small></span><textarea name="message" rows="2" maxlength="500" placeholder="Preferred batch, questions…"></textarea></label>
        <label class="check full"><input type="checkbox" name="confirm" required> <span id="lbl-confirm">I have sent the money and the TrxID above is correct.</span></label>
        <div class="form-error full" id="bkash-error" hidden></div>
        <div class="full"><button class="btn btn-bkash btn-block btn-lg" id="pay-submit-btn" type="submit">${icon('upload')} Submit Payment Proof / Request Credentials</button></div>
      </form>`;

    openModal({
      kicker: student ? 'Unlock another course' : 'Course enrollment · bKash or TapTap Send',
      title: `Enroll in ${s.schoolName}`, size: 'lg', body,
      onMount: (el, api) => {
        $$('[data-copy-number]', el).forEach(btn => {
          btn.addEventListener('click', () => copyText(s.bkashNumber));
        });
        $$('[data-copy-intl-number]', el).forEach(btn => {
          btn.addEventListener('click', () => copyText(intlBkashCopy));
        });
        $$('[data-copy-name]', el).forEach(btn => {
          btn.addEventListener('click', () => copyText(taptapName));
        });
        const form = el.querySelector('#bkash-form');
        const submitBtn = el.querySelector('#pay-submit-btn');
        const methodInput = el.querySelector('#pay-method-input');
        const panelBkash = el.querySelector('#pay-panel-bkash');
        const panelTaptap = el.querySelector('#pay-panel-taptap');
        const lblPhone = el.querySelector('#lbl-phone');
        const inpPhone = el.querySelector('#inp-phone');
        const lblSender = el.querySelector('#lbl-sender');
        const inpSender = el.querySelector('#inp-sender');
        const lblTrx = el.querySelector('#lbl-trx');
        const inpTrx = el.querySelector('#inp-trx');
        const lblAmount = el.querySelector('#lbl-amount');
        const inpAmount = el.querySelector('#inp-amount');
        const lblConfirm = el.querySelector('#lbl-confirm');
        const err = el.querySelector('#bkash-error');

        function applyMethod(m) {
          const isTT = m === 'taptap';
          methodInput.value = isTT ? 'taptap' : 'bkash';
          panelBkash.hidden = isTT;
          panelTaptap.hidden = !isTT;
          $$('[data-pay-tab]', el).forEach(tab => {
            const on = tab.dataset.payTab === (isTT ? 'taptap' : 'bkash');
            tab.classList.toggle('active', on);
            tab.setAttribute('aria-selected', on ? 'true' : 'false');
          });
          lblPhone.innerHTML = isTT ? 'Phone / WhatsApp (with country code) <b class="req">*</b>' : 'Mobile number <b class="req">*</b>';
          inpPhone.placeholder = isTT ? 'e.g. +1 415 555 0199' : '01XXXXXXXXX';
          lblSender.innerHTML = isTT ? 'TapTap Send account (name or phone) <b class="req">*</b>' : 'bKash sender number <b class="req">*</b>';
          inpSender.type = isTT ? 'text' : 'tel';
          inpSender.placeholder = isTT ? 'Name or phone used on TapTap Send' : 'Number you paid from';
          lblTrx.innerHTML = isTT ? 'TapTap Transfer ID / Reference <b class="req">*</b>' : 'bKash TrxID <b class="req">*</b>';
          inpTrx.placeholder = isTT ? 'e.g. TT8492014' : 'e.g. 9BX7K2LQ1A';
          lblAmount.innerHTML = isTT ? 'Amount sent ($ USD) <b class="req">*</b>' : 'Amount paid (৳) <b class="req">*</b>';
          inpAmount.min = isTT ? '0.01' : '1';
          inpAmount.step = isTT ? '0.01' : '1';
          inpAmount.value = isTT ? taptapFee : String(s.courseFee);
          lblConfirm.textContent = isTT
            ? `I have sent $${taptapFee} via TapTap Send to the bKash number above and the reference ID is correct.`
            : 'I have sent the money and the TrxID above is correct.';
          submitBtn.classList.toggle('btn-bkash', !isTT);
          submitBtn.classList.toggle('btn-taptap', isTT);
          err.hidden = true;
        }

        $$('[data-pay-tab]', el).forEach(tab => {
          tab.addEventListener('click', () => applyMethod(tab.dataset.payTab));
        });
        applyMethod(initialMethod);

        form.addEventListener('submit', async e => {
          e.preventDefault();
          const data = readForm(form);
          err.hidden = true;
          const origHTML = submitBtn.innerHTML;
          try {
            if (!data.confirm) throw new Error('Please confirm that you have sent the money.');
            if (!data.requestedPlaylists.length && available.length) throw new Error('Choose a course to enroll in.');
            submitBtn.disabled = true;
            submitBtn.innerHTML = `<span class="spinner"></span> Submitting to Supabase…`;
            const req = await Store.createRequest(Object.assign(data, { userId: student ? student.id : '' }));
            const methodLabel = Store.isTapTapRequest(req) ? 'TapTap Send (International)' : 'bKash';
            api.setBody(`
              <div class="success-panel">
                <div class="big-ico">${icon('check')}</div>
                <h3>Payment proof received!</h3>
                <p class="muted">Reference <strong>${esc(req.ref)}</strong> · ${methodLabel} · ID <code>${esc(req.trxId)}</code> · <strong>${esc(Store.formatRequestAmount(req))}</strong></p>
                <p class="muted">${student ? 'Your lessons will unlock as soon as the admin verifies this payment.' : `We'll verify it and send your gitStrum club Login ID &amp; password to <strong>${esc(req.phone)}</strong>${req.email ? ' / ' + esc(req.email) : ''}.`}</p>
                <button class="btn btn-primary" type="button" data-done>Done</button>
              </div>`);
            api.el.querySelector('[data-done]').addEventListener('click', () => api.close());
            toast('Payment proof submitted — synced for admin review.', 'success');
          } catch (ex) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = origHTML;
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
          <label class="check"><input type="checkbox" name="remember" checked> <span>Keep me signed in on this device</span></label>
          <div class="form-error" id="login-error" hidden></div>
          <button class="btn btn-primary btn-block" type="submit">${icon('key')} Log in</button>
          <p class="small muted" style="text-align:center;margin:0">New student? <button class="link-btn" type="button" data-to-bkash>Enroll with bKash or TapTap</button> to get your Login ID.</p>
        </form>
        ${showDemo ? `<details class="demo-hint"><summary>Demo accounts</summary><p class="muted">Admin: <code>admin</code> / <code>admin123</code><br>Student (active): <code>rahim</code> / <code>student123</code><br>Student (pending): <code>nadia</code> / <code>student123</code></p><p class="faint small">This hint disappears once the admin password is changed.</p></details>` : ''}`,
      onMount: (el, api) => {
        const form = el.querySelector('#login-form');
        const pw = form.elements.password;
        const submitBtn = form.querySelector('button[type="submit"]');
        el.querySelector('[data-toggle-pw]').addEventListener('click', () => { pw.type = pw.type === 'password' ? 'text' : 'password'; });
        el.querySelector('[data-to-bkash]').addEventListener('click', () => { api.close(); openBkashModal(); });
        form.addEventListener('submit', async e => {
          e.preventDefault();
          const d = readForm(form);
          const err = el.querySelector('#login-error');
          err.hidden = true;
          const origHTML = submitBtn.innerHTML;
          submitBtn.disabled = true;
          submitBtn.innerHTML = `<span class="spinner"></span> Signing in…`;
          const res = await Auth.login(d.loginId, pw.value, d.remember);
          if (!res.ok) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = origHTML;
            err.textContent = res.error; err.hidden = false; pw.select(); return;
          }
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
    clearHomePlayer();
    const stu = $('#view-student'); if (stu) stu.innerHTML = '';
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
    },
    'retry-sync': () => { Store.sync({ reason: 'retry' }); }
  };

  async function init() {
    document.getElementById('year').textContent = new Date().getFullYear();

    document.addEventListener('click', e => {
      const el = e.target.closest('[data-action]');
      if (el && actions[el.dataset.action]) { e.preventDefault(); actions[el.dataset.action](el); }
      // close mobile menu after choosing something
      if (e.target.closest('#main-nav a, #main-nav button')) { $('#main-nav').classList.remove('open'); $('.nav-toggle').setAttribute('aria-expanded', 'false'); }
      const hc = e.target.closest('[data-home-course]');
      if (hc) {
        const user = Auth.currentUser();
        const course = Store.getPlaylist(hc.dataset.homeCourse);
        if (!user || !course) return;
        if (user.role === 'admin') {
          if (homeState.courseId !== course.id) clearHomePlayer();
          homeState.courseId = course.id;
          renderLanding(user);
          const panel = $('#home-playlist-panel');
          if (panel && !panel.hidden) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        } else if (user.role === 'student') {
          if (isComingSoon(course)) { toast(`${course.title} is coming soon!`, 'info'); return; }
          const a = Auth.playlistAccess(user, course);
          if (a.state === 'full' || a.state === 'partial') {
            if (homeState.courseId !== course.id) clearHomePlayer();
            homeState.courseId = course.id;
            renderLanding(user);
            const panel = $('#home-playlist-panel');
            if (panel && !panel.hidden) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          } else {
            Student.openPayToUnlockModal(course, user);
          }
        }
        return;
      }
      const op = e.target.closest('[data-open-playlist]');
      if (op) Student.focusPlaylist(op.dataset.openPlaylist);
    });
    document.addEventListener('keydown', e => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-home-course]')) {
        e.preventDefault();
        e.target.click();
      }
    });
    $('.nav-toggle').addEventListener('click', () => {
      const open = $('#main-nav').classList.toggle('open');
      $('.nav-toggle').setAttribute('aria-expanded', String(open));
    });

    window.addEventListener('hashchange', () => render(false));

    // Re-render live whenever Supabase data changes (local mutation, Realtime, or tab focus)
    Store.on((type, detail) => {
      if (type === 'status') { renderSyncBanner(detail); return; }
      if (type === 'error') { toast(detail.message, 'error', 7000); return; }
      if (type === 'change') render(true);
    });

    render(false);
    await Store.init();
    setTimeout(maybeAnnouncementPopup, 600);
  }

  global.UI = {
    $, $$, esc, icon, illus, fmtDate, fmtDateTime, money, initials, fmtBytes, parseDuration, totalDuration,
    statusBadge, STATUS, readForm, copyText, downloadFile, brandMarkup,
    toast, openModal, closeAllModals, confirm: confirmDialog,
    playerHTML, wirePlayer, mountVideoPlayer, revokePlayerBlob, youtubeThumb, isComingSoon,
    navigate, render, currentPath,
    openBkashModal, openLoginModal, logout, init
  };
})(window);
