/* ==========================================================================
   gitStrum club — js/admin.js
   --------------------------------------------------------------------------
   ADMIN PANEL (6 tabs):
     - overview  : key metrics, pending bKash requests, large-video hosting guide
     - playlists : create/edit/delete/reorder playlists & lessons + local preview
     - students  : create/edit/delete students + per-playlist/video permissions
     - requests  : review manual bKash payment proofs & approve/reject
     - settings  : school branding, landing copy, bKash info & announcement
     - backup    : storage meter, JSON export/import & seed reset
   ========================================================================== */
(function (global) {
  'use strict';

  const {
    $, $$, esc, icon, illus, fmtDate, fmtDateTime, money, fmtBytes, totalDuration,
    statusBadge, readForm, copyText, downloadFile, toast, openModal, confirm,
    classifyUrl, playerHTML, wirePlayer, navigate
  } = UI;

  const TABS = [
    { id: 'overview', label: 'Overview', ico: 'grid' },
    { id: 'playlists', label: 'Playlists & Videos', ico: 'film' },
    { id: 'students', label: 'Students', ico: 'users' },
    { id: 'requests', label: 'bKash Requests', ico: 'wallet' },
    { id: 'settings', label: 'Site Settings', ico: 'sliders' },
    { id: 'backup', label: 'Backup & Restore', ico: 'database' }
  ];

  const state = {
    tab: 'overview',
    plQuery: '',
    stuQuery: '',
    stuStatus: 'all',
    reqFilter: 'new'
  };

  function parseTab(path) {
    const seg = String(path || '').replace(/^\/admin\/?/, '').split('/')[0];
    return TABS.some(t => t.id === seg) ? seg : 'overview';
  }

  /* ------------------------------------------------------------------ *
   * Main render + delegated event wiring
   * ------------------------------------------------------------------ */
  function render(path, opts) {
    opts = opts || {};
    const root = $('#view-admin');
    if (!root.dataset.bound) {
      bindAdminEvents(root);
      root.dataset.bound = '1';
    }

    const tab = parseTab(path);
    const sameTab = tab === state.tab;
    state.tab = tab;

    // Avoid wiping unsaved edits while the admin is actively typing in Settings.
    if (opts.soft && sameTab && tab === 'settings') {
      const form = $('#settings-form', root);
      if (form && form.contains(document.activeElement)) {
        renderTabs(tab);
        return;
      }
    }

    // Preserve focus if typing in search inputs during soft re-renders.
    if (opts.soft && sameTab && (tab === 'playlists' || tab === 'students')) {
      const activeId = document.activeElement && document.activeElement.id;
      if (activeId === 'pl-search' && $('#pl-list', root)) {
        renderTabs(tab);
        $('#pl-list', root).innerHTML = playlistsListHTML();
        return;
      }
      if (activeId === 'stu-search' && $('#stu-list', root)) {
        renderTabs(tab);
        $('#stu-list', root).innerHTML = studentsTableHTML();
        return;
      }
    }

    const s = Store.getSettings();
    root.innerHTML = `
      <div class="page container">
        <header class="page-head">
          <div>
            <p class="kicker">Admin panel</p>
            <h1>${esc(s.schoolName)} Studio Control</h1>
            <p class="muted">Manage guitar playlists, video lessons, student permissions, bKash payments and site branding.</p>
          </div>
          <div class="row">
            <button class="btn btn-sm" type="button" data-adm="new-playlist">${icon('plus')} Playlist</button>
            <button class="btn btn-sm" type="button" data-adm="new-student">${icon('plus')} Student</button>
            <button class="btn btn-sm btn-primary" type="button" data-adm="export">${icon('download')} Export JSON</button>
          </div>
        </header>
        <nav class="admin-tabs" id="admin-tabs" aria-label="Admin sections"></nav>
        <div id="admin-panel"></div>
      </div>`;

    renderTabs(tab);
    renderPanel(tab);
  }

  function renderTabs(activeTab) {
    const nav = $('#admin-tabs');
    if (!nav) return;
    const newReqs = Store.listRequests('new').length;
    nav.innerHTML = TABS.map(t => {
      const badge = t.id === 'requests' && newReqs > 0 ? `<span class="count">${newReqs}</span>` : '';
      return `<a class="admin-tab${t.id === activeTab ? ' active' : ''}" href="#/admin/${t.id}">${icon(t.ico)} ${esc(t.label)}${badge}</a>`;
    }).join('');
  }

  function renderPanel(tab) {
    const panel = $('#admin-panel');
    if (!panel) return;
    if (tab === 'overview') panel.innerHTML = overviewHTML();
    else if (tab === 'playlists') panel.innerHTML = playlistsTabHTML();
    else if (tab === 'students') panel.innerHTML = studentsTabHTML();
    else if (tab === 'requests') panel.innerHTML = requestsTabHTML();
    else if (tab === 'settings') panel.innerHTML = settingsTabHTML();
    else if (tab === 'backup') panel.innerHTML = backupTabHTML();
  }

  function bindAdminEvents(root) {
    root.addEventListener('click', async e => {
      const btn = e.target.closest('[data-adm]');
      if (!btn) return;
      const act = btn.dataset.adm;
      const id = btn.dataset.id;

      try {
        if (act === 'new-playlist') openPlaylistModal();
        else if (act === 'edit-playlist') openPlaylistModal(Store.getPlaylist(id));
        else if (act === 'del-playlist') {
          const p = Store.getPlaylist(id);
          if (!p) return;
          const ok = await confirm(`Delete "${p.title}" and all ${p.videoIds.length} lesson(s) inside it?`, { title: 'Delete playlist', danger: true, okText: 'Delete' });
          if (ok) { Store.deletePlaylist(id); toast('Playlist deleted.', 'info'); }
        } else if (act === 'move-pl-up') Store.movePlaylist(id, -1);
        else if (act === 'move-pl-down') Store.movePlaylist(id, 1);

        else if (act === 'new-video') openVideoModal(null, btn.dataset.pl);
        else if (act === 'edit-video') openVideoModal(Store.getVideo(id));
        else if (act === 'preview-video') openPreviewModal(Store.getVideo(id));
        else if (act === 'del-video') {
          const v = Store.getVideo(id);
          if (!v) return;
          const ok = await confirm(`Remove "${v.title}" from this playlist?`, { title: 'Delete lesson', danger: true, okText: 'Delete' });
          if (ok) { Store.deleteVideo(id); toast('Lesson removed.', 'info'); }
        } else if (act === 'move-v-up') Store.moveVideo(id, -1);
        else if (act === 'move-v-down') Store.moveVideo(id, 1);

        else if (act === 'new-student') openStudentModal();
        else if (act === 'edit-student') openStudentModal(Store.getUser(id));
        else if (act === 'perms-student') openPermissionsModal(id);
        else if (act === 'del-student') {
          const u = Store.getUser(id);
          if (!u) return;
          const ok = await confirm(`Delete student "${u.name}" (${u.loginId})? Their login and permission record will be removed.`, { title: 'Delete student', danger: true, okText: 'Delete' });
          if (ok) { Store.deleteUser(id); toast('Student deleted.', 'info'); }
        }

        else if (act === 'req-filter') {
          state.reqFilter = btn.dataset.filter || 'new';
          renderPanel('requests');
        } else if (act === 'approve-req') openApproveModal(id);
        else if (act === 'reject-req') openRejectModal(id);
        else if (act === 'reopen-req') { Store.updateRequest(id, { status: 'new' }); toast('Request moved back to New.', 'info'); }
        else if (act === 'del-req') {
          const ok = await confirm('Delete this payment request record?', { title: 'Delete request', danger: true, okText: 'Delete' });
          if (ok) { Store.deleteRequest(id); toast('Request deleted.', 'info'); }
        } else if (act === 'copy-trx') copyText(btn.dataset.val || '');

        else if (act === 'export') {
          downloadFile(`gitstrum-club-backup-${Store.todayISO()}.json`, Store.exportJSON());
          toast('JSON backup downloaded.', 'success');
        } else if (act === 'import-json') {
          const input = $('#backup-file', root);
          const file = input && input.files && input.files[0];
          if (!file) { toast('Choose a .json backup file first.', 'warn'); return; }
          const ok = await confirm('Restoring a backup replaces all current users, playlists, videos, requests and settings. Continue?', { title: 'Restore from backup', danger: true, okText: 'Restore' });
          if (!ok) return;
          const text = await file.text();
          const summary = Store.importJSON(text);
          toast(`Restored ${summary.users} users, ${summary.playlists} playlists, ${summary.videos} lessons.`, 'success', 4500);
          if (!Auth.currentUser()) navigate('/');
        } else if (act === 'reset-seed') {
          const ok = await confirm('Reset all data back to the original gitStrum club demo dataset? This cannot be undone.', { title: 'Reset to seed data', danger: true, okText: 'Reset everything' });
          if (!ok) return;
          Store.resetToSeed();
          toast('Database reset to seed data.', 'info');
          if (!Auth.currentUser()) navigate('/');
        }
      } catch (err) {
        toast(err.message || 'Action failed.', 'error');
      }
    });

    root.addEventListener('input', e => {
      if (e.target.id === 'pl-search') {
        state.plQuery = e.target.value;
        const list = $('#pl-list', root);
        if (list) list.innerHTML = playlistsListHTML();
      } else if (e.target.id === 'stu-search') {
        state.stuQuery = e.target.value;
        const list = $('#stu-list', root);
        if (list) list.innerHTML = studentsTableHTML();
      }
    });

    root.addEventListener('change', e => {
      if (e.target.id === 'stu-status-filter') {
        state.stuStatus = e.target.value;
        const list = $('#stu-list', root);
        if (list) list.innerHTML = studentsTableHTML();
      }
    });

    root.addEventListener('submit', e => {
      if (e.target.id !== 'settings-form') return;
      e.preventDefault();
      const d = readForm(e.target);
      try {
        Store.updateSettings({
          schoolName: d.schoolName,
          tagline: d.tagline,
          heroTitle: d.heroTitle,
          heroSubtitle: d.heroSubtitle,
          contactPhone: d.contactPhone,
          contactEmail: d.contactEmail,
          bkashNumber: d.bkashNumber,
          bkashAccountType: d.bkashAccountType,
          courseFee: Number(d.courseFee) || 0,
          accessDays: Number(d.accessDays) || 30,
          paymentNote: d.paymentNote,
          announcement: {
            enabled: !!d.annEnabled,
            popup: !!d.annPopup,
            text: d.annText
          }
        });
        toast('Site settings saved.', 'success');
      } catch (err) {
        toast(err.message || 'Could not save settings.', 'error');
      }
    });
  }

  /* ------------------------------------------------------------------ *
   * Tab 1: Overview
   * ------------------------------------------------------------------ */
  function overviewHTML() {
    const students = Store.listUsers('student');
    const activeStudents = students.filter(u => Auth.isPaymentActive(u)).length;
    const playlists = Store.listPlaylists();
    const videos = Store.listVideos();
    const pendingReqs = Store.listRequests('new');

    const reqRows = pendingReqs.slice(0, 5).map(r => `
      <li>
        <div>
          <strong>${esc(r.name)}</strong> <span class="badge badge-amber no-dot">${esc(r.ref)}</span>
          <small class="muted" style="display:block">TrxID <code>${esc(r.trxId)}</code> · ${money(r.amount)} · ${fmtDateTime(r.createdAt)}</small>
        </div>
        <div class="row">
          <button class="btn btn-sm btn-ok" type="button" data-adm="approve-req" data-id="${esc(r.id)}">${icon('check')} Approve</button>
          <button class="btn btn-sm btn-danger" type="button" data-adm="reject-req" data-id="${esc(r.id)}">${icon('x')}</button>
        </div>
      </li>`).join('');

    return `
      <div class="stats">
        <article class="card stat">
          <div class="stat-l">${icon('users')} Students</div>
          <div class="stat-n">${students.length}</div>
          <div class="small muted">${activeStudents} paid &amp; active</div>
        </article>
        <article class="card stat">
          <div class="stat-l">${icon('film')} Playlists &amp; Lessons</div>
          <div class="stat-n">${playlists.length} <span class="muted small" style="font-weight:500">/ ${videos.length} videos</span></div>
          <div class="small muted">${playlists.filter(p => p.featured).length} featured on landing</div>
        </article>
        <article class="card stat">
          <div class="stat-l">${icon('wallet')} Pending bKash</div>
          <div class="stat-n">${pendingReqs.length}</div>
          <div class="small muted">${Store.listRequests('approved').length} approved total</div>
        </article>
        <article class="card stat">
          <div class="stat-l">${icon('database')} Local Storage</div>
          <div class="stat-n">${fmtBytes(Store.byteSize())}</div>
          <div class="small muted">${Store.isPersistent() ? 'Saved locally (metadata only)' : 'Storage blocked'}</div>
        </article>
      </div>

      <div class="grid-2">
        <article class="card">
          <div class="row-between" style="margin-bottom:.8rem">
            <h3 style="margin:0">${icon('wallet')} Pending bKash verification</h3>
            <a class="btn btn-sm" href="#/admin/requests">View all</a>
          </div>
          ${reqRows ? `<ul class="list-plain">${reqRows}</ul>` : `<div class="empty">${icon('check')}<p>All caught up — no pending bKash requests.</p></div>`}
        </article>

        <article class="card guide">
          <h3>${icon('info')} Hosting large (~1 GB) video lessons</h3>
          <p class="muted small">Browser <code>localStorage</code> holds ~5 MB max and is used strictly for accounts, permissions, and lesson metadata.</p>
          <ul>
            <li><strong>Local / relative paths:</strong> Place MP4 (H.264/AAC) or WebM files in a <code>videos/</code> folder and enter <code>./videos/lesson1.mp4</code>.</li>
            <li><strong>Cloud / CDN (recommended for ~1 GB):</strong> Upload to Cloudflare R2, AWS S3, Bunny CDN, or Backblaze B2 and paste the HTTPS link. The player uses <code>preload="metadata"</code> + HTTP range requests for smooth seeking.</li>
            <li><strong>Embeds:</strong> YouTube, Vimeo, and Google Drive links are automatically embedded.</li>
            <li><strong>Quick test:</strong> Use the <em>Local file preview</em> picker inside any lesson editor to preview a ~1 GB file from disk without uploading.</li>
          </ul>
        </article>
      </div>`;
  }

  /* ------------------------------------------------------------------ *
   * Tab 2: Playlists & Videos
   * ------------------------------------------------------------------ */
  function playlistsTabHTML() {
    return `
      <div class="toolbar">
        <div class="search">
          ${icon('search')}
          <input id="pl-search" type="search" placeholder="Search playlists or lessons…" value="${esc(state.plQuery)}">
        </div>
        <div class="spacer"></div>
        <button class="btn btn-primary" type="button" data-adm="new-playlist">${icon('plus')} New playlist</button>
      </div>
      <div id="pl-list">${playlistsListHTML()}</div>`;
  }

  function playlistsListHTML() {
    const q = state.plQuery.trim().toLowerCase();
    const playlists = Store.listPlaylists();
    if (!playlists.length) {
      return `<div class="empty">${icon('music')}<p>No playlists yet. Create your first guitar course above.</p></div>`;
    }

    const cards = playlists.map((p, idx) => {
      const allVideos = Store.listVideos(p.id);
      const plMatch = !q || p.title.toLowerCase().includes(q) || p.description.toLowerCase().includes(q);
      const videos = plMatch ? allVideos : allVideos.filter(v =>
        v.title.toLowerCase().includes(q) || v.description.toLowerCase().includes(q) || v.url.toLowerCase().includes(q)
      );
      if (q && !plMatch && !videos.length) return '';

      const dur = totalDuration(allVideos);
      const rows = videos.map((v, vIdx) => {
        const srcInfo = classifyUrl(v.url);
        return `
          <tr>
            <td data-label="#" style="width:42px">${vIdx + 1}</td>
            <td data-label="Lesson">
              <strong>${esc(v.title)}</strong>
              ${v.description ? `<small>${esc(v.description.slice(0, 90))}${v.description.length > 90 ? '…' : ''}</small>` : ''}
            </td>
            <td data-label="Duration" style="white-space:nowrap">${esc(v.duration || '—')}</td>
            <td data-label="Source">
              <span class="badge badge-muted no-dot">${esc(srcInfo.label)}</span>
              <div class="url-cell" title="${esc(v.url)}">${esc(v.url)}</div>
            </td>
            <td class="actions">
              <button class="icon-btn sm" type="button" title="Move up" data-adm="move-v-up" data-id="${esc(v.id)}" ${vIdx === 0 || q ? 'disabled' : ''}>${icon('up')}</button>
              <button class="icon-btn sm" type="button" title="Move down" data-adm="move-v-down" data-id="${esc(v.id)}" ${vIdx === videos.length - 1 || q ? 'disabled' : ''}>${icon('down')}</button>
              <button class="icon-btn sm" type="button" title="Preview video" data-adm="preview-video" data-id="${esc(v.id)}">${icon('play')}</button>
              <button class="icon-btn sm" type="button" title="Edit lesson" data-adm="edit-video" data-id="${esc(v.id)}">${icon('edit')}</button>
              <button class="icon-btn sm danger" type="button" title="Delete lesson" data-adm="del-video" data-id="${esc(v.id)}">${icon('trash')}</button>
            </td>
          </tr>`;
      }).join('');

      return `
        <article class="card pl-admin">
          <header class="pl-admin-head">
            <span class="mini-cover">${illus(p.cover)}</span>
            <div class="grow">
              <div class="row">
                <h3>${esc(p.title)}</h3>
                <span class="badge badge-amber no-dot">${esc(p.level)}</span>
                ${p.featured ? `<span class="badge badge-ok no-dot">${icon('star')} Featured</span>` : ''}
              </div>
              <p class="small muted" style="margin:0">${allVideos.length} lesson${allVideos.length === 1 ? '' : 's'}${dur ? ` · ${dur}` : ''}${p.description ? ` — ${esc(p.description)}` : ''}</p>
            </div>
            <div class="row">
              <button class="icon-btn sm" type="button" title="Move playlist up" data-adm="move-pl-up" data-id="${esc(p.id)}" ${idx === 0 ? 'disabled' : ''}>${icon('up')}</button>
              <button class="icon-btn sm" type="button" title="Move playlist down" data-adm="move-pl-down" data-id="${esc(p.id)}" ${idx === playlists.length - 1 ? 'disabled' : ''}>${icon('down')}</button>
              <button class="btn btn-sm btn-primary" type="button" data-adm="new-video" data-pl="${esc(p.id)}">${icon('plus')} Add lesson</button>
              <button class="btn btn-sm" type="button" data-adm="edit-playlist" data-id="${esc(p.id)}">${icon('edit')} Edit</button>
              <button class="icon-btn sm danger" type="button" title="Delete playlist" data-adm="del-playlist" data-id="${esc(p.id)}">${icon('trash')}</button>
            </div>
          </header>
          ${videos.length ? `
            <div class="table-wrap">
              <table class="table stack-sm">
                <thead><tr><th>#</th><th>Lesson</th><th>Duration</th><th>Video source</th><th style="text-align:right">Actions</th></tr></thead>
                <tbody>${rows}</tbody>
              </table>
            </div>` : `<div class="empty">${icon('film')}<p>No lessons in this playlist yet.</p></div>`}
        </article>`;
    }).filter(Boolean).join('');

    return cards || `<div class="empty">${icon('search')}<p>No playlists or lessons match "${esc(state.plQuery)}".</p></div>`;
  }

  function openPlaylistModal(pl) {
    const isEdit = !!pl;
    const levels = ['Beginner', 'Beginner – Intermediate', 'Intermediate', 'Advanced', 'All levels'];
    const covers = [
      { id: 'acoustic', label: 'Acoustic Guitar' },
      { id: 'mic', label: 'Studio Condenser Mic' },
      { id: 'electric', label: 'Electric Guitar' }
    ];
    openModal({
      kicker: isEdit ? 'Edit playlist' : 'New playlist',
      title: isEdit ? pl.title : 'Create guitar playlist',
      body: `
        <form id="pl-form" class="form-grid" novalidate>
          <label class="field full"><span>Playlist title <b class="req">*</b></span>
            <input name="title" type="text" required value="${esc(pl ? pl.title : '')}" placeholder="e.g. Acoustic Foundations" autofocus>
          </label>
          <label class="field"><span>Skill level</span>
            <select name="level">${levels.map(l => `<option value="${esc(l)}" ${pl && pl.level === l ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
          </label>
          <label class="field"><span>Studio artwork</span>
            <select name="cover">${covers.map(c => `<option value="${c.id}" ${pl && pl.cover === c.id ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select>
          </label>
          <label class="field full"><span>Description</span>
            <textarea name="description" rows="3" placeholder="What students will learn in this playlist…">${esc(pl ? pl.description : '')}</textarea>
          </label>
          <label class="check full">
            <input type="checkbox" name="featured" ${!pl || pl.featured ? 'checked' : ''}>
            <span>Show as a featured course on the public landing page</span>
          </label>
          <div class="form-error full" id="pl-err" hidden></div>
          <div class="modal-actions full">
            <button class="btn btn-ghost" type="button" data-close>Cancel</button>
            <button class="btn btn-primary" type="submit">${icon('check')} ${isEdit ? 'Save playlist' : 'Create playlist'}</button>
          </div>
        </form>`,
      onMount: (el, api) => {
        el.querySelector('[data-close]').onclick = () => api.close();
        el.querySelector('#pl-form').addEventListener('submit', e => {
          e.preventDefault();
          const d = readForm(e.target);
          const err = $('#pl-err', el);
          err.hidden = true;
          try {
            if (isEdit) Store.updatePlaylist(pl.id, d);
            else Store.createPlaylist(d);
            toast(isEdit ? 'Playlist updated.' : 'Playlist created.', 'success');
            api.close();
          } catch (ex) {
            err.textContent = ex.message;
            err.hidden = false;
          }
        });
      }
    });
  }

  function openVideoModal(video, defaultPlaylistId) {
    const isEdit = !!video;
    const playlists = Store.listPlaylists();
    if (!playlists.length) {
      toast('Create a playlist first before adding a lesson.', 'warn');
      return;
    }
    const targetPl = video ? video.playlistId : (defaultPlaylistId || playlists[0].id);
    let localBlobUrl = null;

    openModal({
      kicker: isEdit ? 'Edit video lesson' : 'Add video lesson',
      title: isEdit ? video.title : 'New guitar lesson',
      size: 'lg',
      onClose: () => {
        if (localBlobUrl) {
          URL.revokeObjectURL(localBlobUrl);
          localBlobUrl = null;
        }
      },
      body: `
        <form id="video-form" class="form-grid" novalidate>
          <label class="field"><span>Playlist <b class="req">*</b></span>
            <select name="playlistId">${playlists.map(p => `<option value="${esc(p.id)}" ${p.id === targetPl ? 'selected' : ''}>${esc(p.title)}</option>`).join('')}</select>
          </label>
          <label class="field"><span>Duration</span>
            <input name="duration" type="text" value="${esc(video ? video.duration : '')}" placeholder="e.g. 14:20">
          </label>
          <label class="field full"><span>Lesson title <b class="req">*</b></span>
            <input name="title" type="text" required value="${esc(video ? video.title : '')}" placeholder="e.g. Smooth chord transitions" autofocus>
          </label>
          <label class="field full"><span>Video URL or path <b class="req">*</b></span>
            <div class="input-group">
              <input name="url" id="v-url-input" type="text" required value="${esc(video ? video.url : '')}" placeholder="./videos/lesson-01.mp4 or https://cdn.example.com/lesson.mp4">
              <button class="btn btn-sm" type="button" id="v-preview-btn">${icon('play')} Preview URL</button>
            </div>
            <small class="hint" id="v-url-hint">Supports local paths (<code>./videos/...</code>), CDN/S3/R2 links (for ~1 GB files), YouTube, Vimeo &amp; Google Drive.</small>
          </label>

          <div class="field full">
            <span class="field-label">Optional local file preview (not saved to localStorage)</span>
            <div class="dropzone">
              <div class="row-between">
                <input type="file" id="v-local-file" accept="video/*">
                <span class="small muted" id="v-local-meta">Test a ~1 GB video file from disk via <code>URL.createObjectURL</code>.</span>
              </div>
              <div class="row" id="v-local-actions" hidden style="margin-top:.55rem">
                <button class="btn btn-sm" type="button" id="v-fill-rel"></button>
              </div>
            </div>
          </div>

          <div class="preview-slot full" id="v-preview-slot"></div>

          <label class="field full"><span>Lesson description</span>
            <textarea name="description" rows="2" placeholder="Short summary shown below the video player…">${esc(video ? video.description : '')}</textarea>
          </label>
          <label class="field full"><span>Practice notes</span>
            <textarea name="notes" rows="2" placeholder="BPM target, chord shapes, tips for students…">${esc(video ? video.notes : '')}</textarea>
          </label>
          <div class="form-error full" id="v-err" hidden></div>
          <div class="modal-actions full">
            <button class="btn btn-ghost" type="button" data-close>Cancel</button>
            <button class="btn btn-primary" type="submit">${icon('check')} ${isEdit ? 'Save lesson' : 'Add lesson'}</button>
          </div>
        </form>`,
      onMount: (el, api) => {
        const urlInput = $('#v-url-input', el);
        const urlHint = $('#v-url-hint', el);
        const previewSlot = $('#v-preview-slot', el);
        const fileInput = $('#v-local-file', el);
        const localMeta = $('#v-local-meta', el);
        const localActions = $('#v-local-actions', el);
        const fillRelBtn = $('#v-fill-rel', el);

        function refreshHint() {
          const info = classifyUrl(urlInput.value);
          urlHint.innerHTML = urlInput.value.trim()
            ? `Detected source: <strong>${esc(info.label)}</strong> · Streams directly via URL without storing video bytes in <code>localStorage</code>.`
            : 'Supports local paths (<code>./videos/...</code>), CDN/S3/R2 links (for ~1 GB files), YouTube, Vimeo &amp; Google Drive.';
        }
        refreshHint();
        urlInput.addEventListener('input', refreshHint);

        $('#v-preview-btn', el).addEventListener('click', () => {
          const val = urlInput.value.trim();
          if (!val) { toast('Enter a video URL or path first.', 'warn'); return; }
          previewSlot.innerHTML = playerHTML(val, $('#video-form', el).elements.title.value || 'Preview');
          wirePlayer(previewSlot);
        });

        fileInput.addEventListener('change', () => {
          const file = fileInput.files && fileInput.files[0];
          if (!file) return;
          if (localBlobUrl) URL.revokeObjectURL(localBlobUrl);
          localBlobUrl = URL.createObjectURL(file);
          localMeta.innerHTML = `Previewing <strong>${esc(file.name)}</strong> (${fmtBytes(file.size)}) — session-only preview.`;
          fillRelBtn.textContent = `Use path ./videos/${file.name}`;
          fillRelBtn.onclick = () => {
            urlInput.value = `./videos/${file.name}`;
            refreshHint();
            toast('Filled relative path — place the file in your videos/ folder.', 'info');
          };
          localActions.hidden = false;
          previewSlot.innerHTML = playerHTML(localBlobUrl, file.name);
          wirePlayer(previewSlot);
        });

        el.querySelector('[data-close]').onclick = () => api.close();
        el.querySelector('#video-form').addEventListener('submit', e => {
          e.preventDefault();
          const d = readForm(e.target);
          const err = $('#v-err', el);
          err.hidden = true;
          try {
            if (isEdit) Store.updateVideo(video.id, d);
            else Store.createVideo(d);
            toast(isEdit ? 'Lesson updated.' : 'Lesson added to playlist.', 'success');
            api.close();
          } catch (ex) {
            err.textContent = ex.message;
            err.hidden = false;
          }
        });
      }
    });
  }

  function openPreviewModal(video) {
    if (!video) return;
    const pl = Store.getPlaylist(video.playlistId);
    openModal({
      kicker: pl ? pl.title : 'Lesson preview',
      title: video.title,
      size: 'lg',
      body: `
        ${playerHTML(video.url, video.title)}
        <div class="row-between muted small" style="margin-top:.8rem">
          <span>Source: <code>${esc(video.url)}</code></span>
          <span>${esc(video.duration || '')}</span>
        </div>
        ${video.description ? `<p class="muted" style="margin-top:.6rem">${esc(video.description)}</p>` : ''}
        <div class="modal-actions"><button class="btn btn-primary" type="button" data-close>Close</button></div>`,
      onMount: (el, api) => {
        wirePlayer(el);
        el.querySelector('[data-close]').onclick = () => api.close();
      }
    });
  }

  /* ------------------------------------------------------------------ *
   * Tab 3: Students & Permissions
   * ------------------------------------------------------------------ */
  function studentsTabHTML() {
    return `
      <div class="toolbar">
        <div class="search">
          ${icon('search')}
          <input id="stu-search" type="search" placeholder="Search name, Login ID, phone, TrxID…" value="${esc(state.stuQuery)}">
        </div>
        <select id="stu-status-filter" aria-label="Filter by payment status">
          <option value="all" ${state.stuStatus === 'all' ? 'selected' : ''}>All statuses</option>
          <option value="paid" ${state.stuStatus === 'paid' ? 'selected' : ''}>Paid / Active</option>
          <option value="pending" ${state.stuStatus === 'pending' ? 'selected' : ''}>Pending Verification</option>
          <option value="expired" ${state.stuStatus === 'expired' ? 'selected' : ''}>Expired / Due</option>
        </select>
        <div class="spacer"></div>
        <button class="btn btn-primary" type="button" data-adm="new-student">${icon('plus')} New student</button>
      </div>
      <div id="stu-list">${studentsTableHTML()}</div>`;
  }

  function studentsTableHTML() {
    const q = state.stuQuery.trim().toLowerCase();
    const filter = state.stuStatus;
    const playlists = Store.listPlaylists();

    const students = Store.listUsers('student').filter(u => {
      const eff = Auth.paymentStatus(u);
      if (filter !== 'all' && eff !== filter) return false;
      if (!q) return true;
      return [u.name, u.displayName, u.loginId, u.phone, u.email, u.payment && u.payment.trxId]
        .some(val => String(val || '').toLowerCase().includes(q));
    });

    if (!students.length) {
      return `<div class="empty">${icon('users')}<p>No matching student accounts.</p></div>`;
    }

    const rows = students.map(u => {
      const eff = Auth.paymentStatus(u);
      const plCount = u.permissions.playlists.length;
      const vidCount = playlists.reduce((acc, p) => acc + Auth.accessibleVideos(u, p).length, 0);
      const grantedVids = playlists.reduce((acc, p) => acc + Store.listVideos(p.id).filter(v => Auth.hasVideoGrant(u, v)).length, 0);
      const accessNote = eff === 'paid'
        ? `${vidCount} lesson${vidCount === 1 ? '' : 's'} active`
        : `${grantedVids} granted (waiting payment)`;

      return `
        <tr>
          <td data-label="Student">
            <strong>${esc(u.name)}</strong>
            <small>ID <code>${esc(u.loginId)}</code>${u.phone ? ` · ${esc(u.phone)}` : ''}</small>
          </td>
          <td data-label="Payment">
            ${statusBadge(eff)}
            <small>${u.payment.trxId ? `TrxID <code>${esc(u.payment.trxId)}</code>` : 'No TrxID'}${u.payment.validUntil ? ` · until ${fmtDate(u.payment.validUntil)}` : ''}</small>
          </td>
          <td data-label="Permissions">
            <strong>${plCount} playlist${plCount === 1 ? '' : 's'}</strong>
            <small>${accessNote}</small>
          </td>
          <td class="actions">
            <button class="btn btn-sm btn-primary" type="button" data-adm="perms-student" data-id="${esc(u.id)}">${icon('shield')} Permissions</button>
            <button class="icon-btn sm" type="button" title="Edit student" data-adm="edit-student" data-id="${esc(u.id)}">${icon('edit')}</button>
            <button class="icon-btn sm danger" type="button" title="Delete student" data-adm="del-student" data-id="${esc(u.id)}">${icon('trash')}</button>
          </td>
        </tr>`;
    }).join('');

    return `
      <div class="table-wrap">
        <table class="table stack-sm">
          <thead><tr><th>Student</th><th>Payment status</th><th>Unlocked access</th><th style="text-align:right">Actions</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  function openStudentModal(user) {
    const isEdit = !!user;
    const s = Store.getSettings();
    const playlists = Store.listPlaylists();
    const pay = user ? user.payment : { status: 'paid', trxId: '', amount: s.courseFee, lastPaymentDate: Store.todayISO(), validUntil: Store.addDays(Store.todayISO(), s.accessDays) };

    openModal({
      kicker: isEdit ? 'Edit student' : 'Create student',
      title: isEdit ? `${user.name} (${user.loginId})` : 'New student account',
      size: 'lg',
      body: `
        <form id="student-form" class="form-grid" novalidate>
          <label class="field"><span>Full name <b class="req">*</b></span>
            <input name="name" id="stu-name" type="text" required value="${esc(user ? user.name : '')}" autofocus>
          </label>
          <label class="field"><span>Display name</span>
            <input name="displayName" type="text" value="${esc(user ? user.displayName : '')}" placeholder="Shown in greeting">
          </label>
          <label class="field"><span>Login ID <b class="req">*</b></span>
            <div class="input-group">
              <input name="loginId" id="stu-login" type="text" required value="${esc(user ? user.loginId : '')}" autocapitalize="none" spellcheck="false">
              ${isEdit ? '' : `<button class="btn btn-sm" type="button" id="stu-suggest">Suggest</button>`}
            </div>
          </label>
          <label class="field"><span>${isEdit ? 'New password <small class="faint">(leave blank to keep)</small>' : 'Password <b class="req">*</b>'}</span>
            <div class="input-group">
              <input name="password" id="stu-pw" type="text" ${isEdit ? '' : 'required'} value="${isEdit ? '' : esc(Store.generatePassword(10))}" autocomplete="off">
              <button class="btn btn-sm" type="button" id="stu-gen-pw">Generate</button>
            </div>
          </label>
          <label class="field"><span>Mobile number</span>
            <input name="phone" type="tel" value="${esc(user ? user.phone : '')}" placeholder="01XXXXXXXXX">
          </label>
          <label class="field"><span>Email</span>
            <input name="email" type="email" value="${esc(user ? user.email : '')}">
          </label>

          <fieldset class="full form-grid">
            <legend>bKash Payment</legend>
            <label class="field"><span>Payment status</span>
              <select name="payStatus">
                <option value="paid" ${pay.status === 'paid' ? 'selected' : ''}>Paid / Active</option>
                <option value="pending" ${pay.status === 'pending' ? 'selected' : ''}>Pending Verification</option>
                <option value="expired" ${pay.status === 'expired' ? 'selected' : ''}>Expired / Due</option>
              </select>
            </label>
            <label class="field"><span>bKash TrxID</span>
              <input name="trxId" type="text" value="${esc(pay.trxId || '')}" style="text-transform:uppercase;font-family:var(--mono)" placeholder="e.g. 9BX7K2LQ1A">
            </label>
            <label class="field"><span>Amount (৳)</span>
              <input name="amount" type="number" min="0" step="1" value="${esc(pay.amount || s.courseFee)}">
            </label>
            <label class="field"><span>Last payment date</span>
              <input name="lastPaymentDate" type="date" value="${esc(pay.lastPaymentDate || '')}">
            </label>
            <label class="field full"><span>Access valid until</span>
              <div class="input-group">
                <input name="validUntil" id="stu-valid" type="date" value="${esc(pay.validUntil || '')}">
                <button class="btn btn-sm" type="button" id="stu-add-days">+${s.accessDays} days</button>
              </div>
            </label>
          </fieldset>

          ${isEdit ? '' : `
            <div class="field full">
              <span class="field-label">Initial unlocked playlists</span>
              <div class="check-list">
                ${playlists.map(p => `<label class="check-tile"><input type="checkbox" name="playlists[]" value="${esc(p.id)}"> ${esc(p.title)}</label>`).join('') || '<span class="faint">No playlists created yet.</span>'}
              </div>
            </div>`}

          <div class="form-error full" id="stu-err" hidden></div>
          <div class="modal-actions full">
            <button class="btn btn-ghost" type="button" data-close>Cancel</button>
            <button class="btn btn-primary" type="submit">${icon('check')} ${isEdit ? 'Save student' : 'Create student'}</button>
          </div>
        </form>`,
      onMount: (el, api) => {
        const nameInput = $('#stu-name', el);
        const loginInput = $('#stu-login', el);
        const pwInput = $('#stu-pw', el);
        const validInput = $('#stu-valid', el);

        const suggestBtn = $('#stu-suggest', el);
        if (suggestBtn) suggestBtn.onclick = () => { loginInput.value = Store.suggestLoginId(nameInput.value); };
        $('#stu-gen-pw', el).onclick = () => { pwInput.value = Store.generatePassword(10); };
        $('#stu-add-days', el).onclick = () => { validInput.value = Store.addDays(Store.todayISO(), s.accessDays); };
        el.querySelector('[data-close]').onclick = () => api.close();

        el.querySelector('#student-form').addEventListener('submit', e => {
          e.preventDefault();
          const d = readForm(e.target);
          const err = $('#stu-err', el);
          err.hidden = true;
          const payment = {
            status: d.payStatus,
            trxId: d.trxId,
            amount: Number(d.amount) || 0,
            lastPaymentDate: d.lastPaymentDate,
            validUntil: d.validUntil
          };
          try {
            if (isEdit) {
              const patch = {
                loginId: d.loginId,
                name: d.name,
                displayName: d.displayName || d.name,
                phone: d.phone,
                email: d.email,
                payment
              };
              if (d.password) patch.password = d.password;
              Store.updateUser(user.id, patch);
              toast('Student account updated.', 'success');
              api.close();
            } else {
              const created = Store.createUser({
                loginId: d.loginId,
                password: d.password,
                name: d.name,
                displayName: d.displayName || d.name,
                phone: d.phone,
                email: d.email,
                payment,
                permissions: { playlists: d.playlists || [], videos: [] }
              });
              toast(`Student "${created.loginId}" created.`, 'success');
              api.setBody(`
                <div class="success-panel">
                  <div class="big-ico">${icon('check')}</div>
                  <h3>Student account created</h3>
                  <p class="muted">Share these login details with <strong>${esc(created.name)}</strong>:</p>
                  <dl class="cred-box" style="text-align:left;margin:1rem 0">
                    <dt>Login ID</dt><dd>${esc(created.loginId)}</dd>
                    <dt>Password</dt><dd>${esc(d.password)}</dd>
                    <dt>Status</dt><dd>${esc(created.payment.status)}</dd>
                  </dl>
                  <div class="modal-actions">
                    <button class="btn" type="button" id="copy-new-cred">${icon('copy')} Copy credentials</button>
                    <button class="btn btn-primary" type="button" data-done>Done</button>
                  </div>
                </div>`);
              $('#copy-new-cred', api.el).onclick = () => copyText(`${s.schoolName} login\nLogin ID: ${created.loginId}\nPassword: ${d.password}`);
              api.el.querySelector('[data-done]').onclick = () => api.close();
            }
          } catch (ex) {
            err.textContent = ex.message;
            err.hidden = false;
          }
        });
      }
    });
  }

  function openPermissionsModal(userId) {
    const initial = Store.getUser(userId);
    if (!initial) return;

    const modal = openModal({
      kicker: 'Video & playlist access',
      title: `Permissions — ${initial.name}`,
      size: 'lg',
      body: '<div id="perm-body"></div>',
      onMount: (el, api) => {
        function draw() {
          const u = Store.getUser(userId);
          if (!u) { api.close(); return; }
          const eff = Auth.paymentStatus(u);
          const playlists = Store.listPlaylists();
          const s = Store.getSettings();

          const payAlert = eff !== 'paid' ? `
            <div class="callout warn" style="margin-bottom:1rem">
              ${icon('alert')}
              <div class="grow">
                <p><strong>Payment is currently ${eff === 'expired' ? 'Expired / Due' : 'Pending Verification'}.</strong> Toggles below are saved, but the student cannot play videos until payment is Paid / Active.</p>
                <button class="btn btn-sm btn-ok" type="button" id="perm-mark-paid" style="margin-top:.5rem">${icon('check')} Mark Paid / Active (+${s.accessDays} days)</button>
              </div>
            </div>` : '';

          const blocks = playlists.map(p => {
            const hasPl = Auth.hasPlaylistGrant(u, p.id);
            const videos = Store.listVideos(p.id);
            return `
              <div class="perm-pl${hasPl ? ' on' : ''}">
                <div class="perm-row">
                  <span class="mini-cover">${illus(p.cover)}</span>
                  <div class="grow">
                    <strong>${esc(p.title)}</strong>
                    <small>${esc(p.level)} · ${videos.length} lesson${videos.length === 1 ? '' : 's'}</small>
                  </div>
                  <label class="switch" title="Grant entire playlist">
                    <input type="checkbox" data-perm-pl="${esc(p.id)}" ${hasPl ? 'checked' : ''}>
                    <span class="slider"></span>
                  </label>
                </div>
                ${videos.length ? `
                  <ul class="perm-videos">
                    ${videos.map(v => {
                      const hasV = Auth.hasVideoGrant(u, v);
                      return `
                        <li>
                          <span class="grow">${esc(v.title)} ${v.duration ? `<span class="faint small">(${esc(v.duration)})</span>` : ''}</span>
                          ${hasPl ? `<span class="via">via playlist</span>` : ''}
                          <label class="switch sm" title="${hasPl ? 'Included by playlist access' : 'Grant individual lesson'}">
                            <input type="checkbox" data-perm-v="${esc(v.id)}" ${hasV ? 'checked' : ''} ${hasPl ? 'disabled' : ''}>
                            <span class="slider"></span>
                          </label>
                        </li>`;
                    }).join('')}
                  </ul>` : ''}
              </div>`;
          }).join('');

          $('#perm-body', el).innerHTML = `
            <div class="row-between" style="margin-bottom:.9rem">
              <div class="row">Login ID <code>${esc(u.loginId)}</code> ${statusBadge(eff)}</div>
              <div class="row">
                <button class="btn btn-sm" type="button" id="perm-all-on">Grant all playlists</button>
                <button class="btn btn-sm btn-ghost" type="button" id="perm-all-off">Revoke all</button>
              </div>
            </div>
            ${payAlert}
            ${blocks || `<div class="empty">${icon('music')}<p>No playlists created yet.</p></div>`}
            <div class="modal-actions"><button class="btn btn-primary" type="button" data-close>Done</button></div>`;

          el.querySelector('[data-close]').onclick = () => api.close();
          const markBtn = $('#perm-mark-paid', el);
          if (markBtn) {
            markBtn.onclick = () => {
              Store.updateUser(u.id, {
                payment: {
                  status: 'paid',
                  lastPaymentDate: u.payment.lastPaymentDate || Store.todayISO(),
                  validUntil: Store.addDays(Store.todayISO(), s.accessDays)
                }
              });
              toast('Payment marked Paid / Active.', 'success', 2000);
              draw();
            };
          }
          $('#perm-all-on', el).onclick = () => { Store.setAllAccess(u.id, true); toast('Granted all playlists.', 'success', 1800); draw(); };
          $('#perm-all-off', el).onclick = () => { Store.setAllAccess(u.id, false); toast('Revoked all permissions.', 'info', 1800); draw(); };
        }

        el.addEventListener('change', e => {
          const plId = e.target.dataset.permPl;
          const vId = e.target.dataset.permV;
          if (plId) {
            Store.setPlaylistAccess(userId, plId, e.target.checked);
            toast(e.target.checked ? 'Playlist unlocked for student.' : 'Playlist locked for student.', 'info', 1600);
            draw();
          } else if (vId) {
            Store.setVideoAccess(userId, vId, e.target.checked);
            toast(e.target.checked ? 'Lesson unlocked for student.' : 'Lesson locked for student.', 'info', 1600);
            draw();
          }
        });

        draw();
      }
    });
    return modal;
  }

  /* ------------------------------------------------------------------ *
   * Tab 4: Manual bKash Payment Requests
   * ------------------------------------------------------------------ */
  function requestsTabHTML() {
    const counts = {
      new: Store.listRequests('new').length,
      approved: Store.listRequests('approved').length,
      rejected: Store.listRequests('rejected').length,
      all: Store.listRequests('all').length
    };
    const filters = [
      { id: 'new', label: 'New' },
      { id: 'approved', label: 'Approved' },
      { id: 'rejected', label: 'Rejected' },
      { id: 'all', label: 'All' }
    ];
    const items = Store.listRequests(state.reqFilter);

    const cards = items.map(r => {
      const badgeCls = r.status === 'approved' ? 'ok' : r.status === 'rejected' ? 'bad' : 'warn';
      const badgeLbl = r.status === 'approved' ? 'Approved' : r.status === 'rejected' ? 'Rejected' : 'New';
      const dupes = Store.trxUsage(r.trxId, r.id);
      const plTitles = r.requestedPlaylists.map(pid => {
        const p = Store.getPlaylist(pid);
        return p ? p.title : pid;
      });
      const linked = r.userId ? Store.getUser(r.userId) : null;

      return `
        <article class="card req-card">
          <header>
            <div>
              <h3>${esc(r.name)}</h3>
              <span class="small muted">${esc(r.ref)} · ${fmtDateTime(r.createdAt)}</span>
            </div>
            <span class="badge badge-${badgeCls}">${badgeLbl}</span>
          </header>

          ${dupes.length ? `<div class="callout warn" style="margin-top:.7rem">${icon('alert')}<p>This TrxID also appears on ${dupes.length} other record(s). Double-check before approving.</p></div>` : ''}

          <dl class="kv">
            <dt>Mobile</dt><dd>${esc(r.phone)}</dd>
            <dt>Sender bKash</dt><dd>${esc(r.senderNumber)}</dd>
            <dt>TrxID</dt>
            <dd class="row">
              <code class="mono">${esc(r.trxId)}</code>
              <button class="icon-btn sm" type="button" title="Copy TrxID" data-adm="copy-trx" data-val="${esc(r.trxId)}">${icon('copy')}</button>
            </dd>
            <dt>Amount</dt><dd>${money(r.amount)}</dd>
            <dt>Playlists</dt><dd>${plTitles.length ? esc(plTitles.join(', ')) : '—'}</dd>
            ${r.email ? `<dt>Email</dt><dd>${esc(r.email)}</dd>` : ''}
            ${r.message ? `<dt>Message</dt><dd>${esc(r.message)}</dd>` : ''}
            ${linked ? `<dt>Student</dt><dd><code>${esc(linked.loginId)}</code> (${esc(linked.name)})</dd>` : ''}
            ${r.adminNote ? `<dt>Admin note</dt><dd>${esc(r.adminNote)}</dd>` : ''}
          </dl>

          <div class="row-between">
            <div class="row">
              ${r.status === 'new' ? `
                <button class="btn btn-sm btn-ok" type="button" data-adm="approve-req" data-id="${esc(r.id)}">${icon('check')} Approve &amp; Grant Access</button>
                <button class="btn btn-sm btn-danger" type="button" data-adm="reject-req" data-id="${esc(r.id)}">${icon('x')} Reject</button>
              ` : `
                <button class="btn btn-sm" type="button" data-adm="reopen-req" data-id="${esc(r.id)}">Reopen</button>
              `}
            </div>
            <button class="icon-btn sm danger" type="button" title="Delete request" data-adm="del-req" data-id="${esc(r.id)}">${icon('trash')}</button>
          </div>
        </article>`;
    }).join('');

    return `
      <div class="chips">
        ${filters.map(f => `<button class="chip${state.reqFilter === f.id ? ' active' : ''}" type="button" data-adm="req-filter" data-filter="${f.id}">${f.label} <span class="count" style="${f.id === 'new' && counts.new ? '' : 'background:var(--surface-3);color:var(--text)'}">${counts[f.id]}</span></button>`).join('')}
      </div>
      ${items.length ? `<div class="req-list">${cards}</div>` : `<div class="empty">${icon('wallet')}<p>No ${state.reqFilter === 'all' ? '' : state.reqFilter + ' '}bKash payment requests.</p></div>`}`;
  }

  function openApproveModal(reqId) {
    const r = Store.getRequest(reqId);
    if (!r) return;
    const s = Store.getSettings();
    const students = Store.listUsers('student');
    const matched = r.userId ? Store.getUser(r.userId) : students.find(u => Store.cleanPhone(u.phone) === Store.cleanPhone(r.phone));
    const defaultMode = matched ? 'existing' : 'new';
    const playlists = Store.listPlaylists();
    const pre = new Set(r.requestedPlaylists);

    openModal({
      kicker: `Verify ${r.ref}`,
      title: `Approve bKash payment — ${r.name}`,
      size: 'lg',
      body: `
        <div class="callout ok" style="margin-bottom:1rem">
          ${icon('wallet')}
          <p>TrxID <code class="mono">${esc(r.trxId)}</code> · <strong>${money(r.amount)}</strong> from <strong>${esc(r.senderNumber)}</strong></p>
        </div>
        <form id="approve-form" class="form-grid" novalidate>
          <div class="field full">
            <span class="field-label">Account action</span>
            <div class="row">
              <label class="check-tile"><input type="radio" name="mode" value="new" ${defaultMode === 'new' ? 'checked' : ''}> Create new student account</label>
              <label class="check-tile"><input type="radio" name="mode" value="existing" ${defaultMode === 'existing' ? 'checked' : ''} ${students.length ? '' : 'disabled'}> Update existing student</label>
            </div>
          </div>

          <div id="mode-new" class="full form-grid" ${defaultMode === 'new' ? '' : 'hidden'}>
            <label class="field"><span>New Login ID <b class="req">*</b></span>
              <input name="loginId" type="text" value="${esc(Store.suggestLoginId(r.name))}">
            </label>
            <label class="field"><span>Generated password <b class="req">*</b></span>
              <div class="input-group">
                <input name="password" id="app-pw" type="text" value="${esc(Store.generatePassword(10))}">
                <button class="btn btn-sm" type="button" id="app-gen">Regenerate</button>
              </div>
            </label>
          </div>

          <div id="mode-existing" class="full form-grid" ${defaultMode === 'existing' ? '' : 'hidden'}>
            <label class="field full"><span>Select student</span>
              <select name="userId">
                ${students.map(u => `<option value="${esc(u.id)}" ${matched && matched.id === u.id ? 'selected' : ''}>${esc(u.name)} (${esc(u.loginId)})</option>`).join('')}
              </select>
            </label>
            <label class="check full"><input type="checkbox" name="resetPassword"> <span>Also generate a new password for this student</span></label>
          </div>

          <label class="field"><span>Access valid until</span>
            <input name="validUntil" type="date" value="${esc(Store.addDays(Store.todayISO(), s.accessDays))}">
          </label>
          <label class="field"><span>Admin note <small class="faint">(optional)</small></span>
            <input name="note" type="text" placeholder="e.g. Verified in bKash app">
          </label>

          <div class="field full">
            <span class="field-label">Playlists to unlock</span>
            <div class="check-list">
              ${playlists.map(p => `<label class="check-tile"><input type="checkbox" name="playlists[]" value="${esc(p.id)}" ${pre.has(p.id) ? 'checked' : ''}> ${esc(p.title)}</label>`).join('')}
            </div>
          </div>

          <div class="form-error full" id="app-err" hidden></div>
          <div class="modal-actions full">
            <button class="btn btn-ghost" type="button" data-close>Cancel</button>
            <button class="btn btn-ok" type="submit">${icon('check')} Approve &amp; Unlock Playlists</button>
          </div>
        </form>`,
      onMount: (el, api) => {
        const form = $('#approve-form', el);
        const newBox = $('#mode-new', el);
        const exBox = $('#mode-existing', el);

        $$('input[name="mode"]', form).forEach(radio => {
          radio.addEventListener('change', () => {
            const isNew = radio.value === 'new' && radio.checked;
            newBox.hidden = !isNew;
            exBox.hidden = isNew;
          });
        });

        $('#app-gen', el).onclick = () => { $('#app-pw', el).value = Store.generatePassword(10); };
        el.querySelector('[data-close]').onclick = () => api.close();

        form.addEventListener('submit', e => {
          e.preventDefault();
          const d = readForm(form);
          const err = $('#app-err', el);
          err.hidden = true;
          try {
            const res = Store.approveRequest(reqId, {
              mode: d.mode,
              loginId: d.loginId,
              password: d.password,
              userId: d.userId,
              resetPassword: !!d.resetPassword,
              validUntil: d.validUntil,
              playlists: d.playlists || [],
              note: d.note
            });
            const unlockedNames = (d.playlists || []).map(pid => {
              const p = Store.getPlaylist(pid);
              return p ? p.title : pid;
            }).join(', ') || 'No new playlists';

            const smsText = res.password
              ? `Welcome to ${s.schoolName}! Your bKash payment (${r.trxId}) is verified.\nLogin ID: ${res.user.loginId}\nPassword: ${res.password}\nUnlocked: ${unlockedNames}`
              : `${s.schoolName}: Your bKash payment (${r.trxId}) is verified! Log in with "${res.user.loginId}" to watch: ${unlockedNames}`;

            toast(`Approved ${r.ref} for ${res.user.loginId}.`, 'success');
            api.setBody(`
              <div class="success-panel">
                <div class="big-ico">${icon('check')}</div>
                <h3>Payment verified &amp; access unlocked</h3>
                <p class="muted">Send these details to <strong>${esc(r.name)}</strong> (${esc(r.phone)}):</p>
                <dl class="cred-box" style="text-align:left;margin:1rem 0">
                  <dt>Login ID</dt><dd>${esc(res.user.loginId)}</dd>
                  ${res.password ? `<dt>Password</dt><dd>${esc(res.password)}</dd>` : `<dt>Password</dt><dd>(kept existing password)</dd>`}
                  <dt>Valid until</dt><dd>${fmtDate(res.user.payment.validUntil)}</dd>
                  <dt>Playlists</dt><dd>${esc(unlockedNames)}</dd>
                </dl>
                <div class="modal-actions">
                  <button class="btn" type="button" id="copy-sms">${icon('copy')} Copy SMS / WhatsApp message</button>
                  <button class="btn btn-primary" type="button" data-done>Done</button>
                </div>
              </div>`);
            $('#copy-sms', api.el).onclick = () => copyText(smsText);
            api.el.querySelector('[data-done]').onclick = () => api.close();
          } catch (ex) {
            err.textContent = ex.message;
            err.hidden = false;
          }
        });
      }
    });
  }

  function openRejectModal(reqId) {
    const r = Store.getRequest(reqId);
    if (!r) return;
    openModal({
      kicker: `Reject ${r.ref}`,
      title: `Reject request from ${r.name}`,
      size: 'sm',
      body: `
        <form id="reject-form" class="stack" novalidate>
          <p class="muted small">TrxID <code>${esc(r.trxId)}</code> · ${money(r.amount)}</p>
          <label class="field"><span>Reason / admin note <small class="faint">(optional)</small></span>
            <textarea name="adminNote" rows="2" placeholder="e.g. TrxID not found in bKash statement" autofocus></textarea>
          </label>
          <div class="modal-actions">
            <button class="btn btn-ghost" type="button" data-close>Cancel</button>
            <button class="btn btn-danger" type="submit">${icon('x')} Reject request</button>
          </div>
        </form>`,
      onMount: (el, api) => {
        el.querySelector('[data-close]').onclick = () => api.close();
        $('#reject-form', el).addEventListener('submit', e => {
          e.preventDefault();
          const d = readForm(e.target);
          Store.updateRequest(reqId, { status: 'rejected', adminNote: d.adminNote });
          toast('Payment request marked rejected.', 'info');
          api.close();
        });
      }
    });
  }

  /* ------------------------------------------------------------------ *
   * Tab 5: Site Settings
   * ------------------------------------------------------------------ */
  function settingsTabHTML() {
    const s = Store.getSettings();
    const a = s.announcement || {};
    return `
      <form id="settings-form" class="settings-grid" novalidate>
        <fieldset class="card form-grid">
          <legend>School branding &amp; landing copy</legend>
          <label class="field"><span>School name</span><input name="schoolName" type="text" required value="${esc(s.schoolName)}"></label>
          <label class="field"><span>Tagline</span><input name="tagline" type="text" value="${esc(s.tagline)}"></label>
          <label class="field full"><span>Hero headline</span><input name="heroTitle" type="text" value="${esc(s.heroTitle)}"></label>
          <label class="field full"><span>Hero subtitle</span><textarea name="heroSubtitle" rows="2">${esc(s.heroSubtitle)}</textarea></label>
          <label class="field"><span>Contact phone</span><input name="contactPhone" type="tel" value="${esc(s.contactPhone)}"></label>
          <label class="field"><span>Contact email</span><input name="contactEmail" type="email" value="${esc(s.contactEmail)}"></label>
        </fieldset>

        <fieldset class="card form-grid">
          <legend>Manual bKash enrollment</legend>
          <label class="field"><span>bKash number</span><input name="bkashNumber" type="text" value="${esc(s.bkashNumber)}"></label>
          <label class="field"><span>Account type</span>
            <select name="bkashAccountType">
              <option value="Personal" ${s.bkashAccountType === 'Personal' ? 'selected' : ''}>Personal (Send Money)</option>
              <option value="Merchant" ${s.bkashAccountType === 'Merchant' ? 'selected' : ''}>Merchant (Payment)</option>
              <option value="Agent" ${s.bkashAccountType === 'Agent' ? 'selected' : ''}>Agent</option>
            </select>
          </label>
          <label class="field"><span>Default course fee (৳)</span><input name="courseFee" type="number" min="0" step="1" value="${esc(s.courseFee)}"></label>
          <label class="field"><span>Access duration (days)</span><input name="accessDays" type="number" min="1" step="1" value="${esc(s.accessDays)}"></label>
          <label class="field full"><span>Payment instructions note</span><input name="paymentNote" type="text" value="${esc(s.paymentNote)}"></label>
        </fieldset>

        <fieldset class="card form-grid">
          <legend>Announcement banner &amp; pop-up</legend>
          <label class="check full"><input type="checkbox" name="annEnabled" ${a.enabled ? 'checked' : ''}> <span>Show announcement banner at the top of the site</span></label>
          <label class="check full"><input type="checkbox" name="annPopup" ${a.popup ? 'checked' : ''}> <span>Also display this announcement once as a pop-up modal on visit</span></label>
          <label class="field full"><span>Announcement text</span><textarea name="annText" rows="2">${esc(a.text || '')}</textarea></label>
        </fieldset>

        <div class="form-actions">
          <button class="btn btn-primary btn-lg" type="submit">${icon('check')} Save site settings</button>
        </div>
      </form>`;
  }

  /* ------------------------------------------------------------------ *
   * Tab 6: Backup & Restore
   * ------------------------------------------------------------------ */
  function backupTabHTML() {
    const bytes = Store.byteSize();
    const maxBytes = 5 * 1024 * 1024;
    const pct = Math.min(100, Math.max(1, Math.round((bytes / maxBytes) * 100)));

    return `
      <div class="grid-2">
        <article class="card stack">
          <h3>${icon('download')} Export &amp; storage</h3>
          <p class="muted small">All accounts, playlists, video URLs, permissions, bKash requests and site settings are saved in your browser's <code>localStorage</code>.</p>
          <div>
            <div class="row-between small"><span>Used: <strong>${fmtBytes(bytes)}</strong></span><span class="muted">~5 MB browser limit (${pct}%)</span></div>
            <div class="meter"><span style="width:${pct}%"></span></div>
          </div>
          <dl class="kv">
            <dt>Accounts</dt><dd>${Store.listUsers().length} (${Store.listUsers('student').length} students)</dd>
            <dt>Playlists</dt><dd>${Store.listPlaylists().length}</dd>
            <dt>Lessons</dt><dd>${Store.listVideos().length} (stored as URLs/paths)</dd>
            <dt>bKash requests</dt><dd>${Store.listRequests('all').length}</dd>
          </dl>
          <button class="btn btn-primary" type="button" data-adm="export">${icon('download')} Download JSON backup</button>
        </article>

        <article class="card stack">
          <h3>${icon('upload')} Restore or reset</h3>
          <p class="muted small">Import a previously exported <code>gitstrum-club-backup-*.json</code> file to restore all school data on this or another browser.</p>
          <div class="dropzone stack">
            <input type="file" id="backup-file" accept=".json,application/json">
            <button class="btn" type="button" data-adm="import-json">${icon('upload')} Restore from JSON file</button>
          </div>
          <hr>
          <div>
            <h4 style="color:#ffb4b4;margin-bottom:.3rem">Reset to demo seed data</h4>
            <p class="small muted">Restores the default gitStrum club playlists, sample videos, and demo accounts.</p>
            <button class="btn btn-danger btn-sm" type="button" data-adm="reset-seed">${icon('alert')} Reset to seed data</button>
          </div>
        </article>
      </div>`;
  }

  global.Admin = { render };
})(window);
