/* ==========================================================================
   gitStrum club — js/student.js
   --------------------------------------------------------------------------
   STUDENT VIEWS:
     - Dashboard: payment status card, course/playlist status, and the
       "studio" (video player + playlist library showing ONLY permitted
       lessons; locked lessons are shown without their URL + a reason).
     - Profile: view name & Login ID, edit display name/phone/email,
       change password. (Also used by the admin for their own account.)
   Re-renders are "soft": the <video> element is only rebuilt when the
   selected lesson changes, so playback is not interrupted by unrelated
   data changes — but it IS removed instantly if access is revoked.
   ========================================================================== */
(function (global) {
  'use strict';
  const { $, esc, icon, illus, fmtDate, fmtDateTime, money, statusBadge, readForm, toast } = UI;

  const state = {
    userId: null,
    currentVideoId: null,
    renderedKey: null,      // id|url of the video currently mounted in the player
    showLocked: true,
    openPlaylists: new Set(),
    focusPlaylistId: null
  };

  /* ------------------------------------------------------------------ *
   * Dashboard
   * ------------------------------------------------------------------ */
  function shellHTML() {
    return `
      <div class="page container">
        <header class="page-head">
          <div>
            <p class="kicker">Student dashboard</p>
            <h1 id="dash-greeting"></h1>
            <p class="muted" id="dash-sub"></p>
          </div>
          <svg class="head-art" viewBox="0 0 120 320" aria-hidden="true"><use href="#ill-mic"></use></svg>
        </header>
        <div class="dash-cards">
          <article class="card" id="dash-payment" aria-live="polite"></article>
          <article class="card" id="dash-courses"></article>
        </div>
        <section class="studio" id="studio" aria-label="Lesson player">
          <article class="card studio-player">
            <div id="player-slot"></div>
            <div class="player-meta" id="player-meta"></div>
          </article>
          <aside class="card studio-list" aria-label="My playlists">
            <div class="studio-list-head">
              <h3>${icon('music')} My playlists</h3>
              <label class="check small" title="Show lessons that are locked for you"><input type="checkbox" id="toggle-locked" checked> <span>Show locked</span></label>
            </div>
            <div id="library"></div>
          </aside>
        </section>
      </div>`;
  }

  function bindDashboard(root) {
    root.addEventListener('click', e => {
      const user = Auth.currentUser();
      if (!user) return;
      const play = e.target.closest('[data-play]');
      if (play) {
        selectVideo(play.dataset.play, user, true);
        return;
      }
      const tog = e.target.closest('[data-toggle-pl]');
      if (tog) {
        const id = tog.dataset.togglePl;
        if (state.openPlaylists.has(id)) state.openPlaylists.delete(id); else state.openPlaylists.add(id);
        renderLibrary(user);
        return;
      }
      const act = e.target.closest('[data-dash]');
      if (!act) return;
      if (act.dataset.dash === 'complete' && state.currentVideoId) {
        const done = Store.toggleProgress(user.id, state.currentVideoId);
        toast(done ? 'Lesson marked complete. Nice work!' : 'Marked as not complete.', done ? 'success' : 'info', 2200);
      } else if (act.dataset.dash === 'next') {
        const next = neighbour(user, 1);
        if (next) selectVideo(next.id, user, true);
      } else if (act.dataset.dash === 'prev') {
        const prev = neighbour(user, -1);
        if (prev) selectVideo(prev.id, user, true);
      }
    });
    root.addEventListener('change', e => {
      if (e.target.id === 'toggle-locked') {
        state.showLocked = e.target.checked;
        const user = Auth.currentUser(); if (user) renderLibrary(user);
      }
    });
  }

  /** All lessons this student can play, in playlist order. */
  function playableList(user) {
    return Store.listPlaylists().flatMap(p => Auth.accessibleVideos(user, p));
  }
  function neighbour(user, dir) {
    const list = playableList(user);
    const i = list.findIndex(v => v.id === state.currentVideoId);
    return i < 0 ? null : list[i + dir] || null;
  }

  function selectVideo(id, user, scroll) {
    const v = Store.getVideo(id);
    if (!v || !Auth.canAccessVideo(user, v)) { toast(Auth.lockReason(user, v) || 'This lesson is locked.', 'warn'); return; }
    state.currentVideoId = id;
    state.openPlaylists.add(v.playlistId);
    renderPlayer(user);
    renderLibrary(user);
    if (scroll) {
      const slot = $('#player-slot');
      if (slot && (slot.getBoundingClientRect().top < 0 || window.innerWidth < 1000)) slot.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function renderDashboard(user) {
    const root = $('#view-student');
    if (state.userId !== user.id) {
      // new student logged in on this tab -> reset per-student UI state
      Object.assign(state, { userId: user.id, currentVideoId: null, renderedKey: null, showLocked: true, openPlaylists: new Set() });
      root.innerHTML = '';
    }
    if (!root.querySelector('#studio')) {
      root.innerHTML = shellHTML();
      if (!root.dataset.bound) { bindDashboard(root); root.dataset.bound = '1'; }
    }
    const status = Auth.paymentStatus(user);
    $('#dash-greeting').textContent = `Hey ${user.displayName}, ready to strum?`;
    $('#dash-sub').innerHTML = `Login ID <code>${esc(user.loginId)}</code> · ${statusBadge(status)}`;
    renderPaymentCard(user, status);
    renderCourseCard(user);
    renderPlayer(user);
    renderLibrary(user);
  }

  function renderPaymentCard(user, status) {
    const p = user.payment;
    const pendingReq = Store.listRequests('new').find(r => r.userId === user.id);
    const msg = {
      paid: `<div class="callout ok">${icon('check')}<p>Your access is active${p.validUntil ? ` until <strong>${fmtDate(p.validUntil)}</strong>` : ''}. Enjoy your lessons!</p></div>`,
      pending: `<div class="callout warn">${icon('bell')}<p>We're verifying your bKash payment. Your lessons unlock automatically once the admin approves it.</p></div>`,
      expired: `<div class="callout bad">${icon('alert')}<p>Your access period has ended. Renew with bKash to keep watching your playlists.</p></div>`
    }[status];
    $('#dash-payment').innerHTML = `
      <h3>${icon('wallet')} Payment status</h3>
      <div class="status-big">${statusBadge(status)}</div>
      <dl class="kv">
        <dt>bKash TrxID</dt><dd class="mono">${esc(p.trxId || '—')}</dd>
        <dt>Last payment</dt><dd>${fmtDate(p.lastPaymentDate)}</dd>
        <dt>Amount</dt><dd>${p.amount ? money(p.amount) : '—'}</dd>
        <dt>Access valid until</dt><dd>${fmtDate(p.validUntil)}</dd>
      </dl>
      ${msg}
      ${pendingReq ? `<p class="small muted" style="margin-top:.8rem">${icon('info')} Proof <code>${esc(pendingReq.trxId)}</code> submitted ${fmtDateTime(pendingReq.createdAt)} — awaiting verification.</p>` : ''}
      <div class="row" style="margin-top:1rem">
        <button class="btn ${status === 'paid' ? '' : 'btn-bkash'}" type="button" data-action="open-bkash">${icon('wallet')} ${status === 'paid' ? 'Pay for more lessons' : status === 'expired' ? 'Renew via bKash' : 'Submit bKash payment proof'}</button>
      </div>`;
  }

  function renderCourseCard(user) {
    const playlists = Store.listPlaylists();
    const items = playlists.map(p => {
      const a = Auth.playlistAccess(user, p);
      const done = Store.listVideos(p.id).filter(v => user.progress[v.id] && Auth.canAccessVideo(user, v)).length;
      const badge = {
        full: `<span class="badge badge-ok">${icon('unlock')} Unlocked</span>`,
        partial: `<span class="badge badge-info">${a.unlocked} of ${a.total} lessons</span>`,
        awaiting: `<span class="badge badge-warn">Pending payment</span>`,
        locked: `<span class="badge badge-muted">${icon('lock')} Locked</span>`
      }[a.state];
      const pct = a.total ? Math.round((a.unlocked / a.total) * 100) : (a.state === 'full' ? 100 : 0);
      return `<li>
          <div><strong>${esc(p.title)}</strong><small>${esc(p.level)} · ${a.total} video${a.total === 1 ? '' : 's'}${a.unlocked ? ` · ${done} completed` : ''}</small></div>
          ${badge}
          <div class="progress" title="${a.unlocked} of ${a.total} videos unlocked"><span style="width:${pct}%"></span></div>
        </li>`;
    }).join('');
    const unlocked = playableList(user).length;
    $('#dash-courses').innerHTML = `
      <h3>${icon('music')} Enrolled courses</h3>
      <p class="muted small" style="margin:0">${unlocked} video${unlocked === 1 ? '' : 's'} unlocked for you. Courses not in your plan stay locked until the admin grants them.</p>
      <ul class="course-status">${items}</ul>`;
  }

  /** Mount/refresh the video player. Rebuilds only when the lesson or uploaded file changes. */
  function renderPlayer(user) {
    const slot = $('#player-slot'), meta = $('#player-meta');
    const list = playableList(user);
    let v = state.currentVideoId ? Store.getVideo(state.currentVideoId) : null;

    if (v && !Auth.canAccessVideo(user, v)) {
      // Access was revoked (or payment expired) while this lesson was open.
      toast('Your access to this video was updated by the admin.', 'warn');
      v = null; state.currentVideoId = null;
    }
    if (!v && state.focusPlaylistId) {
      v = list.find(x => x.playlistId === state.focusPlaylistId) || null;
      state.openPlaylists.add(state.focusPlaylistId);
      state.focusPlaylistId = null;
    }
    if (!v) v = list.find(x => !user.progress[x.id]) || list[0] || null;

    if (!v) {
      state.currentVideoId = null;
      const status = Auth.paymentStatus(user);
      const hasUnlockedCourse = Store.listPlaylists().some(p => Auth.canAccessPlaylist(user, p));
      const emptyKey = `empty:${status}:${hasUnlockedCourse}`;
      if (state.renderedKey !== emptyKey) {
        UI.revokePlayerBlob(slot);
        state.renderedKey = emptyKey;
      }
      const text = status === 'pending' ? 'Your bKash payment is pending verification. Your courses will unlock automatically once approved.'
        : status === 'expired' ? 'Your access has expired. Renew via bKash and your courses will be back instantly.'
        : hasUnlockedCourse ? 'Your course is unlocked! Videos will appear here as soon as the instructor uploads them.'
        : 'No courses are unlocked for your account yet. The admin will grant access shortly.';
      slot.innerHTML = `<div class="player-frame"><div class="player-empty ${hasUnlockedCourse ? '' : 'locked'}">${icon(hasUnlockedCourse ? 'film' : 'lock')}<p><strong>${hasUnlockedCourse ? 'Waiting for videos' : 'Nothing to play yet'}</strong><br>${esc(text)}</p>
        ${status !== 'paid' ? `<button class="btn btn-bkash btn-sm" type="button" data-action="open-bkash">${icon('wallet')} Pay with bKash</button>` : ''}</div></div>`;
      meta.innerHTML = `<p class="muted small" style="margin:0">${icon('info')} Your courses (gitStrum101 &amp; gitStrum220) are listed on the right.</p>`;
      return;
    }

    state.currentVideoId = v.id;
    state.openPlaylists.add(v.playlistId);
    const key = `${v.id}|${v.fileId}`;
    if (state.renderedKey !== key) {
      state.renderedKey = key;
      UI.mountBlobPlayer(slot, v.fileId, v.title);
    }
    const pl = Store.getPlaylist(v.playlistId);
    const done = !!user.progress[v.id];
    const idx = list.findIndex(x => x.id === v.id);
    meta.innerHTML = `
      <p class="kicker">${esc(pl ? pl.title : '')} · Video ${(pl ? pl.videoIds.indexOf(v.id) : 0) + 1}</p>
      <h2>${esc(v.title)}</h2>
      ${done ? `<div class="row small muted" style="margin-bottom:.8rem"><span class="badge badge-ok">Completed</span></div>` : ''}
      <div class="row" style="margin-top:1rem">
        <button class="btn btn-sm" type="button" data-dash="prev" ${idx <= 0 ? 'disabled' : ''}>${icon('up')} Previous</button>
        <button class="btn btn-sm ${done ? 'btn-ok' : ''}" type="button" data-dash="complete">${icon('check')} ${done ? 'Completed' : 'Mark complete'}</button>
        <button class="btn btn-sm btn-primary" type="button" data-dash="next" ${idx >= list.length - 1 ? 'disabled' : ''}>${icon('next')} Next video</button>
      </div>`;
  }

  /** Library sidebar: permitted videos are clickable; locked ones show a reason and never mount a blob. */
  function renderLibrary(user) {
    const lib = $('#library');
    const toggle = $('#toggle-locked'); if (toggle) toggle.checked = state.showLocked;
    const html = Store.listPlaylists().map(p => {
      const videos = Store.listVideos(p.id);
      const a = Auth.playlistAccess(user, p);
      const anyAccess = a.unlocked > 0 || a.state === 'full';
      if (!anyAccess && !state.showLocked) return '';
      const open = state.openPlaylists.has(p.id) || (anyAccess && state.openPlaylists.size === 0);
      const rows = videos.map(v => {
        if (Auth.canAccessVideo(user, v)) {
          const active = v.id === state.currentVideoId, done = !!user.progress[v.id];
          return `<li><button class="lib-v${active ? ' active' : ''}${done ? ' done' : ''}" type="button" data-play="${esc(v.id)}" aria-current="${active}">
            ${icon(done ? 'check' : 'play')}<span>${esc(v.title)}</span></button></li>`;
        }
        if (!state.showLocked) return '';
        return `<li><div class="lib-v locked" title="${esc(Auth.lockReason(user, v))}">${icon('lock')}<span>${esc(v.title)}</span><small>Locked</small></div></li>`;
      }).join('');
      const reason = !anyAccess && videos.length ? Auth.lockReason(user, videos[0]) : '';
      const sub = a.state === 'full' ? `${a.total} video${a.total === 1 ? '' : 's'} · unlocked` : a.state === 'partial' ? `${a.unlocked}/${a.total} videos unlocked` : a.state === 'awaiting' ? 'Pending payment' : 'Locked';
      return `
        <div class="lib-pl${open ? ' open' : ''}${anyAccess ? '' : ' is-locked'}" data-pl="${esc(p.id)}">
          <button class="lib-pl-head" type="button" data-toggle-pl="${esc(p.id)}" aria-expanded="${open}">
            <span class="mini-cover">${illus(p.cover)}</span>
            <span class="grow">${esc(p.title)}<small>${sub}</small></span>
            ${anyAccess ? '' : icon('lock')}
            ${icon('down', 'chev')}
          </button>
          ${reason ? `<p class="lock-msg">${icon('info')} ${esc(reason)}</p>` : ''}
          <ol class="lib-videos">${rows || '<li class="faint small" style="padding:.4rem .6rem">No videos uploaded yet.</li>'}</ol>
        </div>`;
    }).join('');
    lib.innerHTML = html || `<div class="empty">${icon('lock')}<p>No unlocked courses yet.</p></div>`;
  }

  /* ------------------------------------------------------------------ *
   * Profile (students and admin)
   * ------------------------------------------------------------------ */
  function renderProfile(user, opts) {
    const root = $('#view-profile');
    // Avoid wiping half-typed input on background data refreshes.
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
            ${isAdmin ? '' : `<hr><dl class="kv"><dt>Payment</dt><dd>${statusBadge(status)}</dd><dt>TrxID</dt><dd class="mono">${esc(user.payment.trxId || '—')}</dd><dt>Valid until</dt><dd>${fmtDate(user.payment.validUntil)}</dd></dl>
              <a class="btn btn-sm" href="#/dashboard">${icon('play')} Back to dashboard</a>`}
          </article>
        </div>
      </div>`;

    root.querySelector('#profile-form').addEventListener('submit', e => {
      e.preventDefault();
      const d = readForm(e.target);
      if (!d.displayName) { toast('Display name cannot be empty.', 'error'); return; }
      if (d.phone && !Store.isValidBDPhone(d.phone)) { toast('Please enter a valid Bangladeshi mobile number.', 'error'); return; }
      if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) { toast('Please enter a valid email address.', 'error'); return; }
      const patch = { displayName: d.displayName, phone: d.phone, email: d.email };
      if (isAdmin) patch.name = d.name;
      try {
        root.dataset.user = ''; // allow the change event to re-render with new values
        Store.updateUser(user.id, patch);
        toast('Profile saved.', 'success');
      } catch (ex) { toast(ex.message, 'error'); }
    });
    root.querySelector('#password-form').addEventListener('submit', e => {
      e.preventDefault();
      const f = e.target, err = root.querySelector('#pw-error');
      const cur = f.elements.current.value, nx = f.elements.next.value, cf = f.elements.confirm.value;
      err.hidden = true;
      const fail = m => { err.textContent = m; err.hidden = false; };
      if (!Store.verifyPassword(Store.getUser(user.id), cur)) return fail('Current password is incorrect.');
      if (nx.length < 6) return fail('New password must be at least 6 characters.');
      if (nx !== cf) return fail('New passwords do not match.');
      if (nx === cur) return fail('New password must be different from the current one.');
      try { Store.updateUser(user.id, { password: nx }); f.reset(); toast('Password updated.', 'success'); }
      catch (ex) { fail(ex.message); }
    });
  }

  /** Called from landing "Continue learning" buttons. */
  function focusPlaylist(id) { state.focusPlaylistId = id; state.currentVideoId = null; state.openPlaylists.add(id); }

  global.Student = { renderDashboard, renderProfile, focusPlaylist, _state: state };
})(window);
