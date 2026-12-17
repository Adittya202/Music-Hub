/* ==========================================================================
   gitStrum club — js/student.js
   --------------------------------------------------------------------------
   STUDENT PORTAL:
     - Dashboard (#/dashboard) : Payment Status, Enrolled Course names, and
       Student Details (name, Login ID, phone, email). No videos here.
     - Courses (#/courses)     : Displays the 2 courses (gitStrum101 &
       gitStrum220) side by side. Clicking a locked course prompts the user
       to pay via bKash to unlock; clicking an unlocked course opens its
       playlist (#/courses/pl_101 or #/courses/pl_220).
     - Course Playlist         : Same clean card + table layout as Admin's
       portal; clicking any permitted video plays it from IndexedDB.
     - Profile (#/profile)     : Edit display name, phone, email & password.
   ========================================================================== */
(function (global) {
  'use strict';

  const { $, esc, icon, illus, fmtDate, fmtDateTime, fmtBytes, money, statusBadge, readForm, toast, openModal, navigate } = UI;

  const state = {
    userId: null,
    courseId: null,
    currentVideoId: null,
    renderedKey: null
  };

  function studentTabsHTML(active) {
    return `
      <nav class="admin-tabs" aria-label="Student portal">
        <a class="admin-tab${active === 'dashboard' ? ' active' : ''}" href="#/dashboard">${icon('wallet')} Dashboard</a>
        <a class="admin-tab${active === 'courses' ? ' active' : ''}" href="#/courses">${icon('film')} Courses</a>
        <a class="admin-tab${active === 'profile' ? ' active' : ''}" href="#/profile">${icon('user')} Profile</a>
      </nav>`;
  }

  function clearActivePlayer() {
    const slot = $('#course-player-slot');
    if (slot) UI.revokePlayerBlob(slot);
    state.currentVideoId = null;
    state.renderedKey = null;
  }

  /* ------------------------------------------------------------------ *
   * 1. Student Dashboard (NO videos — details, payment & enrolled courses)
   * ------------------------------------------------------------------ */
  function renderDashboard(user) {
    clearActivePlayer();
    const root = $('#view-student');
    const status = Auth.paymentStatus(user);
    const p = user.payment || {};
    const pendingReq = Store.listRequests('new').find(r => r.userId === user.id);
    const courses = Store.listPlaylists();

    const payCallout = {
      paid: `<div class="callout ok">${icon('check')}<p>Your payment is verified with <strong>lifetime access</strong> to your enrolled courses.</p></div>`,
      pending: `<div class="callout warn">${icon('bell')}<p>Your payment is pending verification. Courses unlock for lifetime once approved.</p></div>`
    }[status];

    const courseRows = courses.map(c => {
      const soon = UI.isComingSoon(c);
      const a = Auth.playlistAccess(user, c);
      const badge = soon
        ? `<span class="badge badge-amber no-dot">Coming Soon</span>`
        : {
          full: `<span class="badge badge-ok">${icon('unlock')} Unlocked</span>`,
          partial: `<span class="badge badge-info">${a.unlocked}/${a.total} videos</span>`,
          awaiting: `<span class="badge badge-warn">Pending payment</span>`,
          locked: `<span class="badge badge-muted">${icon('lock')} Locked</span>`
        }[a.state];
      return `
        <li>
          <div><strong>${esc(c.title)}</strong><small>${esc(c.level)}</small></div>
          ${badge}
        </li>`;
    }).join('');

    const unlockedNames = courses
      .filter(c => {
        if (UI.isComingSoon(c)) return false;
        const st = Auth.playlistAccess(user, c).state;
        return st === 'full' || st === 'partial';
      })
      .map(c => c.title);

    root.innerHTML = `
      <div class="page container">
        <header class="page-head">
          <div>
            <p class="kicker">Student portal</p>
            <h1>Welcome, ${esc(user.displayName)}</h1>
            <p class="muted">Login ID <code>${esc(user.loginId)}</code> · ${statusBadge(status)}</p>
          </div>
        </header>

        <div class="dash-grid-3">
          <article class="card" id="dash-details">
            <h3>${icon('user')} Student details</h3>
            <dl class="kv">
              <dt>Full name</dt><dd>${esc(user.name)}</dd>
              <dt>Display name</dt><dd>${esc(user.displayName)}</dd>
              <dt>Login ID</dt><dd class="mono">${esc(user.loginId)}</dd>
              <dt>Phone</dt><dd>${esc(user.phone || '—')}</dd>
              <dt>Email</dt><dd>${esc(user.email || '—')}</dd>
              <dt>Joined</dt><dd>${fmtDate(user.createdAt)}</dd>
            </dl>
            <a class="btn btn-sm" href="#/profile">${icon('edit')} Edit profile</a>
          </article>

          <article class="card" id="dash-payment" aria-live="polite">
            <h3>${icon('wallet')} Payment status</h3>
            <div class="status-big">${statusBadge(status)}</div>
            <dl class="kv">
              <dt>Payment ID / TrxID</dt><dd class="mono">${esc(p.trxId || '—')}</dd>
              <dt>Last payment</dt><dd>${fmtDate(p.lastPaymentDate)}</dd>
              <dt>Amount</dt><dd>${esc(Store.formatUserPaymentAmount(user))}</dd>
            </dl>
            ${payCallout}
            ${pendingReq ? `<p class="small muted" style="margin-top:.8rem">${icon('info')} Proof <code>${esc(pendingReq.trxId)}</code> submitted ${fmtDateTime(pendingReq.createdAt)} — awaiting verification.</p>` : ''}
            ${status !== 'paid' ? `<div class="row" style="margin-top:1rem"><button class="btn btn-bkash" type="button" data-action="open-bkash">${icon('wallet')} Submit payment proof (bKash / TapTap)</button></div>` : ''}
          </article>

          <article class="card" id="dash-courses">
            <h3>${icon('music')} Enrolled courses</h3>
            <p class="muted small" style="margin:0">${unlockedNames.length ? `Active access: <strong>${esc(unlockedNames.join(', '))}</strong>` : 'No active unlocked courses yet.'}</p>
            <ul class="course-status">${courseRows}</ul>
          </article>
        </div>

        <article class="card discord-banner" id="dash-discord" style="margin-top:1.25rem">
          <div class="discord-copy">
            <span class="discord-badge" aria-hidden="true">
              <svg class="social-ico" viewBox="0 0 24 24"><path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"/></svg>
            </span>
            <div>
              <p class="kicker" style="margin-bottom:.25rem">Enrolled Students Community</p>
              <h3 style="margin:0 0 .25rem">gitStrum club Discord Server</h3>
              <p class="muted small" style="margin:0">Join Our Discord server to attend the weekly classes and for the weekly assignments.</p>
            </div>
          </div>
          <a class="btn btn-discord" href="https://discord.gg/h8hNxN6em" target="_blank" rel="noopener noreferrer">
            <svg class="social-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"/></svg>
            Join Discord Server
          </a>
        </article>
      </div>`;
  }

  /* ------------------------------------------------------------------ *
   * 2. Student Courses Portal (#/courses & #/courses/:courseId)
   * ------------------------------------------------------------------ */
  function openPayToUnlockModal(course, user) {
    const s = Store.getSettings();
    const status = Auth.paymentStatus(user);
    const hasGrant = Auth.hasPlaylistGrant(user, course.id);
    const msg = hasGrant && status === 'pending'
      ? `Your bKash payment for ${course.title} is still pending verification. Submit payment proof or wait for admin approval to unlock.`
      : `${course.title} is currently locked for your account. Pay the course fee (${money(s.courseFee)}) via bKash and submit your TrxID to unlock lifetime access to ${course.title}.`;

    openModal({
      kicker: 'Course locked',
      title: `Unlock ${course.title}`,
      size: 'sm',
      body: `
        <div class="callout warn" style="margin-bottom:1rem">
          ${icon('lock')}
          <p>${esc(msg)}</p>
        </div>
        <div class="modal-actions">
          <button class="btn btn-ghost" type="button" data-close>Close</button>
          <button class="btn btn-bkash" type="button" data-pay-unlock>${icon('wallet')} Pay with bKash to unlock</button>
        </div>`,
      onMount: (el, api) => {
        el.querySelector('[data-close]').onclick = () => api.close();
        el.querySelector('[data-pay-unlock]').onclick = () => {
          api.close();
          UI.openBkashModal({ playlists: [course.id] });
        };
      }
    });
  }

  function bindCoursesEvents(root) {
    root.addEventListener('click', e => {
      const user = Auth.currentUser();
      if (!user) return;

      // Clicking one of the 2 side-by-side course cards
      const card = e.target.closest('[data-course-card]');
      if (card) {
        const cid = card.dataset.courseCard;
        const course = Store.getPlaylist(cid);
        if (!course) return;
        const a = Auth.playlistAccess(user, course);
        if (a.state === 'full' || a.state === 'partial') {
          navigate(`/courses/${cid}`);
        } else {
          openPayToUnlockModal(course, user);
        }
        return;
      }

      // Clicking Watch on a permitted video inside a course playlist
      const playBtn = e.target.closest('[data-watch-video]');
      if (playBtn) {
        const vid = playBtn.dataset.watchVideo;
        const v = Store.getVideo(vid);
        if (!v || !Auth.canAccessVideo(user, v)) {
          const course = v ? Store.getPlaylist(v.playlistId) : null;
          if (course) openPayToUnlockModal(course, user);
          else toast('Pay via bKash to unlock this video.', 'warn');
          return;
        }
        state.currentVideoId = vid;
        renderCoursePlayer(user, Store.getPlaylist(v.playlistId), true);
        renderCourseTableRows(user, Store.getPlaylist(v.playlistId));
        return;
      }

      // Clicking a locked video button inside a partially unlocked course
      const lockBtn = e.target.closest('[data-locked-video]');
      if (lockBtn) {
        const course = Store.getPlaylist(lockBtn.dataset.lockedVideo);
        if (course) openPayToUnlockModal(course, user);
        return;
      }

      // Player controls (prev / complete / next / close)
      const act = e.target.closest('[data-cplay]');
      if (!act) return;
      const course = state.courseId ? Store.getPlaylist(state.courseId) : null;
      if (!course) return;
      const playable = Auth.accessibleVideos(user, course);
      const idx = playable.findIndex(v => v.id === state.currentVideoId);

      if (act.dataset.cplay === 'close') {
        clearActivePlayer();
        const wrap = $('#course-player-card');
        if (wrap) wrap.hidden = true;
        renderCourseTableRows(user, course);
      } else if (act.dataset.cplay === 'complete' && state.currentVideoId) {
        const done = Store.toggleProgress(user.id, state.currentVideoId);
        toast(done ? 'Video marked complete!' : 'Marked as not complete.', done ? 'success' : 'info', 2000);
      } else if (act.dataset.cplay === 'prev' && idx > 0) {
        state.currentVideoId = playable[idx - 1].id;
        renderCoursePlayer(user, course, true);
        renderCourseTableRows(user, course);
      } else if (act.dataset.cplay === 'next' && idx >= 0 && idx < playable.length - 1) {
        state.currentVideoId = playable[idx + 1].id;
        renderCoursePlayer(user, course, true);
        renderCourseTableRows(user, course);
      }
    });
  }

  function renderCourses(user, path) {
    const root = $('#view-courses');
    if (!root.dataset.bound) {
      bindCoursesEvents(root);
      root.dataset.bound = '1';
    }

    if (state.userId !== user.id) {
      clearActivePlayer();
      state.userId = user.id;
      state.courseId = null;
    }

    const seg = String(path || '').replace(/^\/courses\/?/, '').split('/')[0];
    const selectedCourse = seg ? Store.getPlaylist(seg) : null;

    if (!selectedCourse) {
      clearActivePlayer();
      state.courseId = null;
      navigate('/');
      return;
    }

    if (state.courseId !== selectedCourse.id) {
      clearActivePlayer();
      state.courseId = selectedCourse.id;
    }

    renderCoursePlaylist(root, user, selectedCourse);
  }

  /** Two courses displayed side by side (gitStrum101 & gitStrum220). */
  function renderCourseChooser(root, user) {
    const courses = Store.listPlaylists();
    const cards = courses.map(p => {
      const videos = Store.listVideos(p.id);
      const a = Auth.playlistAccess(user, p);
      const unlocked = a.state === 'full' || a.state === 'partial';

      const chip = a.state === 'full'
        ? `<span class="badge badge-ok lock-chip">${icon('unlock')} Unlocked</span>`
        : a.state === 'partial'
          ? `<span class="badge badge-info lock-chip">${a.unlocked}/${a.total} unlocked</span>`
          : a.state === 'awaiting'
            ? `<span class="badge badge-warn lock-chip">${icon('lock')} Pending payment</span>`
            : `<span class="badge badge-muted lock-chip">${icon('lock')} Locked</span>`;

      const cta = unlocked
        ? `<span class="btn btn-primary">${icon('play')} Open playlist</span>`
        : `<span class="btn btn-bkash">${icon('lock')} Pay to unlock</span>`;

      return `
        <article class="card course-card course-card-click${unlocked ? '' : ' is-locked-card'}" data-course-card="${esc(p.id)}" role="button" tabindex="0">
          <div class="course-cover cover-${esc(p.cover)}">${illus(p.cover)}<span class="badge badge-amber no-dot">${esc(p.level)}</span>${chip}</div>
          <div class="course-body">
            <h3>${esc(p.title)}</h3>
            <div class="course-meta"><span>${icon('film')} ${videos.length} video${videos.length === 1 ? '' : 's'}</span></div>
            <p>${esc(p.description)}</p>
            ${cta}
          </div>
        </article>`;
    }).join('');

    root.innerHTML = `
      <div class="page container">
        <header class="page-head">
          <div>
            <p class="kicker">My courses</p>
            <h1>gitStrum101 &amp; gitStrum220</h1>
            <p class="muted">Click an unlocked course to open its video playlist. Locked courses require bKash payment to unlock.</p>
          </div>
        </header>

        ${studentTabsHTML('courses')}

        <div class="card-grid card-grid-2" id="student-course-grid">${cards}</div>
      </div>`;

    // Keyboard accessibility (Enter / Space) on the 2 course cards
    root.querySelectorAll('[data-course-card]').forEach(el => {
      el.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); }
      });
    });
  }

  /** Unlocked course playlist view — displayed in the same clean style as Admin's portal. */
  function renderCoursePlaylist(root, user, course) {
    const a = Auth.playlistAccess(user, course);
    const hasAccess = a.state === 'full' || a.state === 'partial';

    if (!hasAccess) {
      clearActivePlayer();
      const s = Store.getSettings();
      root.innerHTML = `
        <div class="page container">
          <header class="page-head">
            <div>
              <p class="kicker">Course locked</p>
              <h1>${esc(course.title)}</h1>
            </div>
            <a class="btn btn-sm" href="#/">← Back to Home</a>
          </header>
          <article class="card">
            <div class="empty">
              ${icon('lock')}
              <h3>${esc(course.title)} is locked</h3>
              <p class="muted">Pay the course fee (${money(s.courseFee)}) via bKash and get admin verification to unlock this course's playlist.</p>
              <div class="row" style="justify-content:center;margin-top:1rem">
                <a class="btn" href="#/">← Back to Home</a>
                <button class="btn btn-bkash" type="button" data-action="open-bkash" data-playlist="${esc(course.id)}">${icon('wallet')} Pay with bKash to unlock</button>
              </div>
            </div>
          </article>
        </div>`;
      return;
    }

    // Keep existing DOM shell if already viewing this same course so playback isn't interrupted
    const sameShell = root.dataset.activeCourse === course.id && $('#course-playlist-tbody', root);
    if (!sameShell) {
      root.dataset.activeCourse = course.id;
      const videos = Store.listVideos(course.id);
      root.innerHTML = `
        <div class="page container">
          <header class="page-head">
            <div>
              <p class="kicker">Course playlist</p>
              <h1>${esc(course.title)}</h1>
              <p class="muted">${esc(course.description)}</p>
            </div>
            <a class="btn btn-sm" href="#/">← Back to Home</a>
          </header>

          <article class="card studio-player" id="course-player-card" style="margin-bottom:1.25rem" hidden>
            <div id="course-player-slot"></div>
            <div class="player-meta" id="course-player-meta"></div>
          </article>

          <article class="card pl-admin">
            <header class="pl-admin-head">
              <span class="mini-cover">${illus(course.cover)}</span>
              <div class="grow">
                <div class="row">
                  <h3>${esc(course.title)}</h3>
                  <span class="badge badge-amber no-dot">${esc(course.level)}</span>
                  <span class="badge badge-ok">${icon('unlock')} Unlocked</span>
                </div>
                <p class="small muted" style="margin:0" id="course-video-count">${videos.length} video${videos.length === 1 ? '' : 's'} — click any video below to watch</p>
              </div>
            </header>
            <div id="course-playlist-body"></div>
          </article>
        </div>`;
    }

    renderCourseTableRows(user, course);
    renderCoursePlayer(user, course, false);
  }

  function renderCourseTableRows(user, course) {
    const body = $('#course-playlist-body');
    const countEl = $('#course-video-count');
    if (!body) return;
    const videos = Store.listVideos(course.id);
    if (countEl) {
      countEl.textContent = `${videos.length} video${videos.length === 1 ? '' : 's'} — click any video below to watch`;
    }

    if (!videos.length) {
      body.innerHTML = `<div class="empty">${icon('film')}<p>No videos have been uploaded to <strong>${esc(course.title)}</strong> yet. Check back soon!</p></div>`;
      return;
    }

    const rows = videos.map((v, idx) => {
      const canPlay = Auth.canAccessVideo(user, v);
      const isPlaying = v.id === state.currentVideoId;
      const done = !!user.progress[v.id];
      return `
        <tr class="${isPlaying ? 'playlist-row-active' : ''}">
          <td data-label="#" style="width:42px">${idx + 1}</td>
          <td data-label="Video title">
            <strong>${esc(v.title)}</strong>
            ${v.fileSize ? `<small>${fmtBytes(v.fileSize)}</small>` : ''}
          </td>
          <td data-label="Status">
            ${!canPlay
              ? `<span class="badge badge-muted">${icon('lock')} Locked</span>`
              : isPlaying
                ? `<span class="badge badge-amber">Now playing</span>`
                : done
                  ? `<span class="badge badge-ok">Completed</span>`
                  : `<span class="badge badge-info">Ready</span>`}
          </td>
          <td class="actions">
            ${canPlay
              ? `<button class="btn btn-sm ${isPlaying ? 'btn-ok' : 'btn-primary'}" type="button" data-watch-video="${esc(v.id)}">${icon('play')} ${isPlaying ? 'Playing' : 'Watch'}</button>`
              : `<button class="btn btn-sm btn-bkash" type="button" data-locked-video="${esc(course.id)}">${icon('lock')} Pay to unlock</button>`}
          </td>
        </tr>`;
    }).join('');

    body.innerHTML = `
      <div class="table-wrap">
        <table class="table stack-sm">
          <thead><tr><th>#</th><th>Video title</th><th>Status</th><th style="text-align:right">Watch</th></tr></thead>
          <tbody id="course-playlist-tbody">${rows}</tbody>
        </table>
      </div>`;
  }

  function renderCoursePlayer(user, course, scroll) {
    const card = $('#course-player-card');
    const slot = $('#course-player-slot');
    const meta = $('#course-player-meta');
    if (!card || !slot || !meta) return;

    if (!state.currentVideoId) {
      card.hidden = true;
      return;
    }

    const v = Store.getVideo(state.currentVideoId);
    if (!v || v.playlistId !== course.id || !Auth.canAccessVideo(user, v)) {
      toast('Your access to this video was updated by the admin.', 'warn');
      clearActivePlayer();
      card.hidden = true;
      return;
    }

    card.hidden = false;
    const key = `${v.id}|${v.videoUrl}`;
    if (state.renderedKey !== key) {
      state.renderedKey = key;
      UI.mountVideoPlayer(slot, v.videoUrl, v.title);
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
        <button class="btn btn-sm btn-ghost" type="button" data-cplay="close">${icon('x')} Close player</button>
      </div>
      <div class="row" style="margin-top:1rem">
        <button class="btn btn-sm" type="button" data-cplay="prev" ${idx <= 0 ? 'disabled' : ''}>${icon('up')} Previous</button>
        <button class="btn btn-sm ${done ? 'btn-ok' : ''}" type="button" data-cplay="complete">${icon('check')} ${done ? 'Completed' : 'Mark complete'}</button>
        <button class="btn btn-sm btn-primary" type="button" data-cplay="next" ${idx < 0 || idx >= playable.length - 1 ? 'disabled' : ''}>${icon('next')} Next video</button>
      </div>`;

    if (scroll) {
      card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  /* ------------------------------------------------------------------ *
   * 3. Profile (students and admin)
   * ------------------------------------------------------------------ */
  function renderProfile(user, opts) {
    clearActivePlayer();
    const root = $('#view-profile');
    if (opts && opts.soft && root.querySelector('#profile-form') && root.dataset.user === user.id) return;
    root.dataset.user = user.id;
    const isAdmin = user.role === 'admin';
    const status = Auth.paymentStatus(user);
    root.innerHTML = `
      <div class="page container narrow">
        <div class="profile-head">
          <span class="avatar avatar-lg">${esc(UI.initials(user.displayName))}</span>
          <div>
            <p class="kicker">${isAdmin ? 'Admin account' : 'My profile'}</p>
            <h1>${esc(user.displayName)}</h1>
            <div class="row small muted">Login ID <code>${esc(user.loginId)}</code> ${isAdmin ? '<span class="badge badge-amber no-dot">admin</span>' : statusBadge(status)}</div>
          </div>
        </div>
        <div class="grid-2">
          <article class="card">
            <h3>${icon('user')} Account details</h3>
            <form id="profile-form" class="stack" novalidate>
              <label class="field"><span>Full name</span><input name="name" type="text" value="${esc(user.name)}" ${isAdmin ? '' : 'readonly'}>
                ${isAdmin ? '' : '<small class="hint">Set by the admin. Contact us to change it.</small>'}</label>
              <label class="field"><span>Login ID</span><input type="text" value="${esc(user.loginId)}" readonly><small class="hint">Your Login ID can only be changed by the admin.</small></label>
              <label class="field"><span>Display name</span><input name="displayName" type="text" maxlength="40" value="${esc(user.displayName)}" required></label>
              <label class="field"><span>Mobile number</span><input name="phone" type="tel" value="${esc(user.phone)}" placeholder="01XXXXXXXXX"></label>
              <label class="field"><span>Email</span><input name="email" type="email" value="${esc(user.email)}"></label>
              <div class="form-actions"><button class="btn btn-primary" type="submit">${icon('check')} Save profile</button></div>
            </form>
          </article>
          <article class="card">
            <h3>${icon('key')} Change password</h3>
            <form id="password-form" class="stack" novalidate>
              <label class="field"><span>Current password</span><input name="current" type="password" autocomplete="current-password" required></label>
              <label class="field"><span>New password</span><input name="next" type="password" autocomplete="new-password" minlength="6" required><small class="hint">At least 6 characters.</small></label>
              <label class="field"><span>Confirm new password</span><input name="confirm" type="password" autocomplete="new-password" required></label>
              <div class="form-error" id="pw-error" hidden></div>
              <div class="form-actions"><button class="btn btn-primary" type="submit">${icon('key')} Update password</button></div>
            </form>
            ${isAdmin ? '' : `<hr><dl class="kv"><dt>Payment</dt><dd>${statusBadge(status)}</dd><dt>TrxID</dt><dd class="mono">${esc(user.payment.trxId || '—')}</dd></dl>
              <a class="btn btn-sm" href="#/dashboard">${icon('wallet')} Back to dashboard</a>`}
          </article>
        </div>
      </div>`;

    root.querySelector('#profile-form').addEventListener('submit', async e => {
      e.preventDefault();
      const btn = e.target.querySelector('button[type="submit"]');
      const d = readForm(e.target);
      if (!d.displayName) { toast('Display name cannot be empty.', 'error'); return; }
      if (d.phone && !Store.isValidIntlPhone(d.phone)) { toast('Please enter a valid mobile number (include country code for international numbers).', 'error'); return; }
      if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) { toast('Please enter a valid email address.', 'error'); return; }
      const patch = { displayName: d.displayName, phone: d.phone, email: d.email };
      if (isAdmin) patch.name = d.name;
      const orig = btn.innerHTML;
      btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> Saving…`;
      try {
        root.dataset.user = '';
        await Store.updateUser(user.id, patch);
        toast('Profile saved.', 'success');
      } catch (ex) {
        btn.disabled = false; btn.innerHTML = orig;
        toast(ex.message || 'Could not save profile.', 'error');
      }
    });
    root.querySelector('#password-form').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target, err = root.querySelector('#pw-error'), btn = f.querySelector('button[type="submit"]');
      const cur = f.elements.current.value, nx = f.elements.next.value, cf = f.elements.confirm.value;
      err.hidden = true;
      const fail = m => { err.textContent = m; err.hidden = false; };
      if (!Store.verifyPassword(Store.getUser(user.id), cur)) return fail('Current password is incorrect.');
      if (nx.length < 6) return fail('New password must be at least 6 characters.');
      if (nx !== cf) return fail('New passwords do not match.');
      if (nx === cur) return fail('New password must be different from the current one.');
      const orig = btn.innerHTML;
      btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> Updating…`;
      try {
        await Store.updateUser(user.id, { password: nx });
        f.reset();
        toast('Password updated.', 'success');
      } catch (ex) {
        fail(ex.message || 'Could not update password.');
      } finally {
        btn.disabled = false; btn.innerHTML = orig;
      }
    });
  }

  function focusPlaylist(id) { navigate(`/courses/${id}`); }

  global.Student = { renderDashboard, renderCourses, renderProfile, openPayToUnlockModal, focusPlaylist, _state: state };
})(window);
