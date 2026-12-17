/* ==========================================================================
   gitStrum club — js/admin.js
   --------------------------------------------------------------------------
   SIMPLE SINGLE-PAGE ADMIN PANEL (Supabase-backed):
     - Header actions : Sync now, Site Settings (modal), Export JSON
     - Section 1      : bKash Payment Requests (live synced, approve / reject)
     - Section 2      : Enrolled Students & Courses (name, enrolled courses,
                        payment status, Access toggle, Edit, Add, Delete)
     - Exports Admin.openVideoModal for uploading/editing videos directly
       inside the gitStrum101 & gitStrum220 playlists on the Home page.
   ========================================================================== */
(function (global) {
  'use strict';

  const {
    $, $$, esc, icon, illus, fmtDateTime, money, fmtBytes,
    statusBadge, readForm, copyText, downloadFile, toast, openModal, confirm,
    playerHTML, wirePlayer
  } = UI;

  const state = {
    reqFilter: 'new'
  };

  /* ------------------------------------------------------------------ *
   * Single Overview Page
   * ------------------------------------------------------------------ */
  function render() {
    const root = $('#view-admin');
    if (!root.dataset.bound) {
      bindAdminEvents(root);
      root.dataset.bound = '1';
    }

    const s = Store.getSettings();
    const st = Store.getStatus();
    const newReqs = Store.listRequests('new');
    const allReqs = Store.listRequests('all');
    const visibleReqs = state.reqFilter === 'new' ? newReqs : allReqs;
    const students = Store.listUsers('student');

    const reqRows = visibleReqs.map(r => {
      const badgeCls = r.status === 'approved' ? 'ok' : r.status === 'rejected' ? 'bad' : 'warn';
      const badgeLbl = r.status === 'approved' ? 'Approved' : r.status === 'rejected' ? 'Rejected' : 'Pending';
      const isTapTap = Store.isTapTapRequest(r);
      const courses = r.requestedPlaylists.map(pid => {
        const p = Store.getPlaylist(pid);
        return p ? p.title : pid;
      }).join(', ') || '—';

      return `
        <tr>
          <td data-label="Applicant">
            <strong>${esc(r.name)}</strong>
            <small>${esc(r.phone)} · ${esc(r.ref)} · ${fmtDateTime(r.createdAt)}</small>
          </td>
          <td data-label="Course"><strong>${esc(courses)}</strong></td>
          <td data-label="Payment Proof">
            <span class="row">
              ${isTapTap ? `<span class="badge badge-info no-dot">TapTap · Intl</span>` : `<span class="badge badge-muted no-dot">bKash</span>`}
              <code class="mono">${esc(r.trxId)}</code>
              <button class="icon-btn sm" type="button" title="Copy ID" data-adm="copy-trx" data-val="${esc(r.trxId)}">${icon('copy')}</button>
            </span>
            <small>${esc(Store.formatRequestAmount(r))} from ${esc(Store.cleanSenderLabel(r))}</small>
          </td>
          <td data-label="Status"><span class="badge badge-${badgeCls}">${badgeLbl}</span></td>
          <td class="actions">
            ${r.status === 'new' ? `
              <button class="btn btn-sm btn-ok" type="button" data-adm="approve-req" data-id="${esc(r.id)}">${icon('check')} Approve</button>
              <button class="btn btn-sm btn-danger" type="button" title="Reject request" data-adm="reject-req" data-id="${esc(r.id)}">${icon('x')}</button>
            ` : `
              <button class="icon-btn sm danger" type="button" title="Delete request" data-adm="del-req" data-id="${esc(r.id)}">${icon('trash')}</button>
            `}
          </td>
        </tr>`;
    }).join('');

    const stuRows = students.map(u => {
      const eff = Auth.paymentStatus(u);
      const enrolled = u.permissions.playlists.map(pid => {
        const p = Store.getPlaylist(pid);
        return p ? p.title : pid;
      });
      return `
        <tr>
          <td data-label="Student">
            <strong>${esc(u.name)}</strong>
            <small>ID <code>${esc(u.loginId)}</code>${u.phone ? ` · ${esc(u.phone)}` : ''}</small>
          </td>
          <td data-label="Enrolled Courses">
            ${enrolled.length
          ? enrolled.map(c => `<span class="badge badge-amber no-dot">${esc(c)}</span>`).join(' ')
          : '<span class="muted small">None</span>'}
          </td>
          <td data-label="Payment">
            ${statusBadge(eff)}
            ${u.payment.trxId ? `<small class="mono">${esc(u.payment.trxId)}</small>` : ''}
          </td>
          <td class="actions">
            <button class="btn btn-sm btn-primary" type="button" data-adm="perms-student" data-id="${esc(u.id)}">${icon('shield')} Access</button>
            <button class="icon-btn sm" type="button" title="Edit student" data-adm="edit-student" data-id="${esc(u.id)}">${icon('edit')}</button>
            <button class="icon-btn sm danger" type="button" title="Delete student" data-adm="del-student" data-id="${esc(u.id)}">${icon('trash')}</button>
          </td>
        </tr>`;
    }).join('');

    root.innerHTML = `
      <div class="page container">
        <header class="page-head">
          <div>
            <p class="kicker">Admin panel ${st.realtime ? '· <span style="color:var(--ok)">Live sync</span>' : ''}</p>
            <h1>${esc(s.schoolName)} Overview</h1>
            <p class="muted">Review bKash requests, manage enrolled students &amp; courses, or open <strong>Home</strong> to upload and arrange course videos.</p>
          </div>
          <div class="row">
            <button class="btn btn-sm" type="button" data-adm="refresh" ${st.syncing ? 'disabled' : ''}>${st.syncing ? '<span class="spinner"></span> Syncing…' : `${icon('down')} Refresh`}</button>
            <button class="btn btn-sm" type="button" data-adm="site-settings">${icon('sliders')} Site settings</button>
            <button class="btn btn-sm btn-primary" type="button" data-adm="export">${icon('download')} Export JSON</button>
          </div>
        </header>

        <div class="stack" style="display:grid;gap:1.25rem">
          <!-- Payment Requests (bKash & TapTap Send) -->
          <article class="card">
            <div class="row-between" style="margin-bottom:.9rem">
              <h3 style="margin:0">${icon('wallet')} Payment Requests (bKash &amp; TapTap) ${newReqs.length ? `<span class="count">${newReqs.length}</span>` : ''}</h3>
              <div class="row">
                <button class="chip${state.reqFilter === 'new' ? ' active' : ''}" type="button" data-adm="req-filter" data-filter="new">Pending (${newReqs.length})</button>
                <button class="chip${state.reqFilter === 'all' ? ' active' : ''}" type="button" data-adm="req-filter" data-filter="all">All (${allReqs.length})</button>
              </div>
            </div>
            ${st.loading && !st.ready ? `<div class="loading-state"><span class="spinner"></span> Loading requests from Supabase…</div>`
        : visibleReqs.length ? `
                <div class="table-wrap">
                  <table class="table stack-sm">
                    <thead><tr><th>Applicant</th><th>Course</th><th>Payment Proof</th><th>Status</th><th style="text-align:right">Actions</th></tr></thead>
                    <tbody>${reqRows}</tbody>
                  </table>
                </div>`
          : `<div class="empty">${icon('check')}<p>No ${state.reqFilter === 'new' ? 'pending ' : ''}payment requests.</p></div>`}
          </article>

          <!-- Enrolled Students & Courses -->
          <article class="card">
            <div class="row-between" style="margin-bottom:.9rem">
              <h3 style="margin:0">${icon('users')} Enrolled Students (${students.length})</h3>
              <button class="btn btn-sm btn-primary" type="button" data-adm="new-student">${icon('plus')} Add student</button>
            </div>
            ${st.loading && !st.ready ? `<div class="loading-state"><span class="spinner"></span> Loading students from Supabase…</div>`
        : students.length ? `
                <div class="table-wrap">
                  <table class="table stack-sm">
                    <thead><tr><th>Student</th><th>Enrolled courses</th><th>Payment status</th><th style="text-align:right">Actions</th></tr></thead>
                    <tbody>${stuRows}</tbody>
                  </table>
                </div>`
          : `<div class="empty">${icon('users')}<p>No students enrolled yet.</p></div>`}
          </article>
        </div>
      </div>`;
  }

  function bindAdminEvents(root) {
    root.addEventListener('click', async e => {
      const btn = e.target.closest('[data-adm]');
      if (!btn) return;
      const act = btn.dataset.adm;
      const id = btn.dataset.id;

      try {
        if (act === 'refresh') {
          const ok = await Store.sync({ reason: 'manual' });
          if (ok) toast('Synced latest data from Supabase.', 'success', 1800);
        } else if (act === 'site-settings') openSiteSettingsModal();
        else if (act === 'export') {
          downloadFile(`gitstrum-club-backup-${Store.todayISO()}.json`, Store.exportJSON());
          toast('JSON backup downloaded.', 'success');
        } else if (act === 'req-filter') {
          state.reqFilter = btn.dataset.filter || 'new';
          render();
        } else if (act === 'approve-req') openApproveModal(id);
        else if (act === 'reject-req') openRejectModal(id);
        else if (act === 'del-req') {
          const ok = await confirm('Delete this payment request record?', { title: 'Delete request', danger: true, okText: 'Delete' });
          if (ok) { await Store.deleteRequest(id); toast('Request deleted.', 'info'); }
        } else if (act === 'copy-trx') copyText(btn.dataset.val || '');

        else if (act === 'new-student') openStudentModal();
        else if (act === 'edit-student') openStudentModal(Store.getUser(id));
        else if (act === 'perms-student') openPermissionsModal(id);
        else if (act === 'del-student') {
          const u = Store.getUser(id);
          if (!u) return;
          const ok = await confirm(`Delete student "${u.name}" (${u.loginId})?`, { title: 'Delete student', danger: true, okText: 'Delete' });
          if (ok) { await Store.deleteUser(id); toast('Student deleted.', 'info'); }
        }
      } catch (err) {
        toast(err.message || 'Action failed.', 'error');
      }
    });
  }

  /* ------------------------------------------------------------------ *
   * Add / Edit Video Modal (used directly inside Home course playlists)
   * Supports: Upload from computer OR Unlisted YouTube URL (with thumbnail)
   * ------------------------------------------------------------------ */
  function openVideoModal(video, defaultPlaylistId) {
    const isEdit = !!video;
    const courses = Store.listPlaylists();
    if (!courses.length) { toast('Courses are not loaded yet.', 'warn'); return; }
    const targetPl = video ? video.playlistId : (defaultPlaylistId || courses[0].id);
    const initialIsYT = !!(video && Store.extractYouTubeId(video.videoUrl));
    const defaultSource = initialIsYT ? 'youtube' : 'file';
    let previewBlobUrl = null;

    openModal({
      kicker: isEdit ? 'Edit video' : 'Add course video',
      title: isEdit ? video.title : 'Add video to playlist',
      size: 'md',
      onClose: () => {
        const ps = $('#v-preview-slot');
        if (ps) ps.innerHTML = '';
        if (previewBlobUrl) {
          const toRevoke = previewBlobUrl;
          previewBlobUrl = null;
          setTimeout(() => URL.revokeObjectURL(toRevoke), 500);
        }
      },
      body: `
        <form id="video-form" class="stack" novalidate>
          <label class="field"><span>Course <b class="req">*</b></span>
            <select name="playlistId">${courses.map(p => `<option value="${esc(p.id)}" ${p.id === targetPl ? 'selected' : ''}>${esc(p.title)}</option>`).join('')}</select>
          </label>
          <label class="field"><span>Video title <b class="req">*</b></span>
            <input name="title" type="text" required value="${esc(video ? video.title : '')}" placeholder="e.g. Lesson 1 — Open Chords" autofocus>
          </label>

          <div class="field">
            <span class="field-label">Video source <b class="req">*</b></span>
            <div class="row">
              <label class="check-tile"><input type="radio" name="sourceType" value="file" ${defaultSource === 'file' ? 'checked' : ''}> ${icon('upload')} Upload from computer</label>
              <label class="check-tile"><input type="radio" name="sourceType" value="youtube" ${defaultSource === 'youtube' ? 'checked' : ''}> ${icon('play')} YouTube unlisted URL</label>
            </div>
          </div>

          <div class="field" id="src-file-box" ${defaultSource === 'file' ? '' : 'hidden'}>
            <span class="field-label">${isEdit && !initialIsYT ? 'Replace video file <small class="faint">(optional)</small>' : 'Choose video from your computer'}</span>
            <div class="dropzone stack">
              <input type="file" id="v-file" accept="video/*">
              <span class="small muted" id="v-file-meta">${isEdit && !initialIsYT ? `Current file: <strong>${esc(video.fileName || 'Uploaded video')}</strong> (${fmtBytes(video.fileSize || 0)})` : 'Choose an MP4 or WebM file directly from your computer.'}</span>
            </div>
          </div>

          <div class="field" id="src-yt-box" ${defaultSource === 'youtube' ? '' : 'hidden'}>
            <span class="field-label">Unlisted YouTube URL</span>
            <input type="url" id="v-yt-url" name="youtubeUrl" value="${initialIsYT ? esc(video.videoUrl) : ''}" placeholder="https://youtu.be/... or https://www.youtube.com/watch?v=..." spellcheck="false">
            <small class="hint">Paste any unlisted YouTube video link — its YouTube thumbnail will show automatically in the playlist.</small>
          </div>

          <div class="preview-slot" id="v-preview-slot"></div>
          <div class="form-error" id="v-err" hidden></div>
          <div class="modal-actions">
            <button class="btn btn-ghost" type="button" data-close>Cancel</button>
            <button class="btn btn-primary" type="submit" id="v-submit">${icon('check')} ${isEdit ? 'Save changes' : 'Add video'}</button>
          </div>
        </form>`,
      onMount: (el, api) => {
        const form = $('#video-form', el);
        const fileBox = $('#src-file-box', el);
        const ytBox = $('#src-yt-box', el);
        const fileInput = $('#v-file', el);
        const fileMeta = $('#v-file-meta', el);
        const ytInput = $('#v-yt-url', el);
        const previewSlot = $('#v-preview-slot', el);
        const submitBtn = $('#v-submit', el);
        const titleInput = form.elements.title;

        function renderYTPreview() {
          const thumb = UI.youtubeThumb(ytInput.value);
          if (thumb) {
            previewSlot.innerHTML = `<div class="yt-preview-card"><img src="${esc(thumb)}" alt="YouTube thumbnail preview"><span class="yt-preview-badge">YouTube Thumbnail Ready</span></div>`;
          } else {
            previewSlot.innerHTML = '';
          }
        }

        if (defaultSource === 'youtube' && ytInput.value) renderYTPreview();

        $$('input[name="sourceType"]', form).forEach(radio => {
          radio.addEventListener('change', () => {
            const isYT = radio.value === 'youtube' && radio.checked;
            fileBox.hidden = isYT;
            ytBox.hidden = !isYT;
            if (isYT) renderYTPreview();
            else previewSlot.innerHTML = previewBlobUrl ? playerHTML(previewBlobUrl, titleInput.value || 'Preview') : '';
          });
        });

        ytInput.addEventListener('input', renderYTPreview);

        fileInput.addEventListener('change', () => {
          const file = fileInput.files && fileInput.files[0];
          if (!file) return;
          if (previewBlobUrl) URL.revokeObjectURL(previewBlobUrl);
          previewBlobUrl = URL.createObjectURL(file);
          fileMeta.innerHTML = `Selected: <strong>${esc(file.name)}</strong> (${fmtBytes(file.size)})`;
          if (!titleInput.value.trim()) {
            titleInput.value = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
          }
          previewSlot.innerHTML = playerHTML(previewBlobUrl, file.name);
          wirePlayer(previewSlot);
        });

        el.querySelector('[data-close]').onclick = () => api.close();

        form.addEventListener('submit', async e => {
          e.preventDefault();
          const d = readForm(form);
          const isYT = d.sourceType === 'youtube';
          const file = fileInput.files && fileInput.files[0];
          const ytUrl = (d.youtubeUrl || '').trim();
          const err = $('#v-err', el);
          err.hidden = true;

          if (!d.title) { err.textContent = 'Please enter a video title.'; err.hidden = false; return; }
          if (isYT) {
            if (!Store.extractYouTubeId(ytUrl)) {
              err.textContent = 'Please paste a valid YouTube link (e.g. https://youtu.be/... or https://www.youtube.com/watch?v=...).';
              err.hidden = false;
              return;
            }
          } else if (!isEdit && !file) {
            err.textContent = 'Please choose a video file from your computer.';
            err.hidden = false;
            return;
          }

          const origHTML = submitBtn.innerHTML;
          submitBtn.disabled = true;
          submitBtn.innerHTML = `<span class="spinner"></span> ${!isYT && file ? 'Uploading to Supabase…' : 'Saving…'}`;
          try {
            if (isEdit) {
              await Store.updateVideo(video.id, {
                playlistId: d.playlistId,
                title: d.title,
                youtubeUrl: isYT ? ytUrl : '',
                file: !isYT ? (file || null) : null
              });
              toast('Video updated.', 'success');
            } else {
              await Store.createVideo({
                playlistId: d.playlistId,
                title: d.title,
                youtubeUrl: isYT ? ytUrl : '',
                file: !isYT ? file : null
              });
              toast(isYT ? 'YouTube video added to playlist.' : 'Video uploaded to Supabase.', 'success');
            }
            api.close();
          } catch (ex) {
            err.textContent = ex.message || 'Could not save video.';
            err.hidden = false;
            submitBtn.disabled = false;
            submitBtn.innerHTML = origHTML;
          }
        });
      }
    });
  }

  /* ------------------------------------------------------------------ *
   * Site Settings Modal
   * ------------------------------------------------------------------ */
  function openSiteSettingsModal() {
    const s = Store.getSettings();
    const a = s.announcement || {};
    openModal({
      kicker: 'Configuration',
      title: 'Site Settings',
      size: 'lg',
      body: `
        <form id="settings-form" class="settings-grid" novalidate>
          <fieldset class="form-grid">
            <legend>Branding &amp; Home copy</legend>
            <label class="field"><span>School name</span><input name="schoolName" type="text" required value="${esc(s.schoolName)}"></label>
            <label class="field"><span>Tagline</span><input name="tagline" type="text" value="${esc(s.tagline)}"></label>
            <label class="field full"><span>Hero headline</span><input name="heroTitle" type="text" value="${esc(s.heroTitle)}"></label>
            <label class="field full"><span>Hero subtitle</span><textarea name="heroSubtitle" rows="2">${esc(s.heroSubtitle)}</textarea></label>
            <label class="field"><span>Contact phone</span><input name="contactPhone" type="tel" value="${esc(s.contactPhone)}"></label>
            <label class="field"><span>Contact email</span><input name="contactEmail" type="email" value="${esc(s.contactEmail)}"></label>
          </fieldset>

          <fieldset class="form-grid">
            <legend>Local Payment (bKash — Bangladesh)</legend>
            <label class="field"><span>bKash number</span><input name="bkashNumber" type="text" value="${esc(s.bkashNumber)}"></label>
            <label class="field"><span>Account type</span>
              <select name="bkashAccountType">
                <option value="Personal" ${s.bkashAccountType === 'Personal' ? 'selected' : ''}>Personal (Send Money)</option>
                <option value="Merchant" ${s.bkashAccountType === 'Merchant' ? 'selected' : ''}>Merchant (Payment)</option>
                <option value="Agent" ${s.bkashAccountType === 'Agent' ? 'selected' : ''}>Agent</option>
              </select>
            </label>
            <label class="field full"><span>Course fee (৳)</span><input name="courseFee" type="number" min="0" step="1" value="${esc(s.courseFee)}"></label>
            <label class="field full"><span>Payment note</span><input name="paymentNote" type="text" value="${esc(s.paymentNote)}"></label>
          </fieldset>

          <fieldset class="form-grid">
            <legend>International Payment (TapTap Send)</legend>
            <label class="check full"><input type="checkbox" name="taptapEnabled" ${(s.taptap || {}).enabled !== false ? 'checked' : ''}> <span>Enable TapTap Send for international students</span></label>
            <label class="field"><span>Recipient name</span><input name="taptapRecipientName" type="text" value="${esc((s.taptap || {}).recipientName || 'Adittya Dey')}"></label>
            <label class="field"><span>International number (with +880)</span><input name="taptapNumber" type="text" value="${esc((s.taptap || {}).number || '+880 1707246499')}"></label>
            <label class="field"><span>Delivery method</span><input name="taptapDeliveryMethod" type="text" value="${esc((s.taptap || {}).deliveryMethod || 'Mobile Wallet → bKash')}"></label>
            <label class="field"><span>Enrollment fee ($ USD)</span><input name="taptapFeeUsd" type="number" min="0.01" step="0.01" value="${esc(Number((s.taptap || {}).feeUsd || Store.TAPTAP_FEE_USD).toFixed(2))}"></label>
            <label class="field full"><span>Badge / note</span><input name="taptapNote" type="text" value="${esc((s.taptap || {}).note || 'For International Students Only')}"></label>
          </fieldset>

          <fieldset class="form-grid">
            <legend>Announcement banner</legend>
            <label class="check full"><input type="checkbox" name="annEnabled" ${a.enabled ? 'checked' : ''}> <span>Show announcement banner at top of site</span></label>
            <label class="field full"><span>Announcement text</span><textarea name="annText" rows="2">${esc(a.text || '')}</textarea></label>
          </fieldset>

          <div class="form-error" id="set-err" hidden></div>
          <div class="modal-actions">
            <button class="btn btn-ghost" type="button" data-close>Cancel</button>
            <button class="btn btn-primary" type="submit">${icon('check')} Save settings</button>
          </div>
        </form>`,
      onMount: (el, api) => {
        el.querySelector('[data-close]').onclick = () => api.close();
        const form = $('#settings-form', el);
        const btn = form.querySelector('button[type="submit"]');
        form.addEventListener('submit', async e => {
          e.preventDefault();
          const d = readForm(form);
          const err = $('#set-err', el);
          err.hidden = true;
          const orig = btn.innerHTML;
          btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> Saving…`;
          try {
            await Store.updateSettings({
              schoolName: d.schoolName,
              tagline: d.tagline,
              heroTitle: d.heroTitle,
              heroSubtitle: d.heroSubtitle,
              contactPhone: d.contactPhone,
              contactEmail: d.contactEmail,
              bkashNumber: d.bkashNumber,
              bkashAccountType: d.bkashAccountType,
              courseFee: Number(d.courseFee) || 0,
              paymentNote: d.paymentNote,
              taptap: {
                enabled: !!d.taptapEnabled,
                recipientName: d.taptapRecipientName,
                number: d.taptapNumber,
                deliveryMethod: d.taptapDeliveryMethod,
                feeUsd: Number(d.taptapFeeUsd) || Store.TAPTAP_FEE_USD,
                note: d.taptapNote
              },
              announcement: { enabled: !!d.annEnabled, text: d.annText }
            });
            toast('Site settings saved to Supabase.', 'success');
            api.close();
          } catch (ex) {
            btn.disabled = false; btn.innerHTML = orig;
            err.textContent = ex.message || 'Could not save settings.';
            err.hidden = false;
          }
        });
      }
    });
  }

  /* ------------------------------------------------------------------ *
   * Student Add / Edit, Permissions & bKash Approval Modals
   * ------------------------------------------------------------------ */
  function openStudentModal(user) {
    const isEdit = !!user;
    const s = Store.getSettings();
    const courses = Store.listPlaylists();
    const pay = user ? user.payment : { status: 'paid', trxId: '', amount: s.courseFee, lastPaymentDate: Store.todayISO() };

    openModal({
      kicker: isEdit ? 'Edit student' : 'New student',
      title: isEdit ? `${user.name} (${user.loginId})` : 'Add student account',
      size: 'lg',
      body: `
        <form id="student-form" class="form-grid" novalidate>
          <label class="field"><span>Full name <b class="req">*</b></span>
            <input name="name" id="stu-name" type="text" required value="${esc(user ? user.name : '')}" autofocus>
          </label>
          <label class="field"><span>Login ID <b class="req">*</b></span>
            <div class="input-group">
              <input name="loginId" id="stu-login" type="text" required value="${esc(user ? user.loginId : '')}" autocapitalize="none" spellcheck="false">
              ${isEdit ? '' : `<button class="btn btn-sm" type="button" id="stu-suggest">Suggest</button>`}
            </div>
          </label>
          <label class="field"><span>${isEdit ? 'New password <small class="faint">(optional)</small>' : 'Password <b class="req">*</b>'}</span>
            <div class="input-group">
              <input name="password" id="stu-pw" type="text" ${isEdit ? '' : 'required'} value="${isEdit ? '' : esc(Store.generatePassword(10))}" autocomplete="off">
              <button class="btn btn-sm" type="button" id="stu-gen-pw">Generate</button>
            </div>
          </label>
          <label class="field"><span>Mobile number</span>
            <input name="phone" type="tel" value="${esc(user ? user.phone : '')}" placeholder="01XXXXXXXXX">
          </label>

          <fieldset class="full form-grid">
            <legend>Payment</legend>
            <label class="field"><span>Status</span>
              <select name="payStatus">
                <option value="paid" ${pay.status === 'paid' ? 'selected' : ''}>Paid / Lifetime Access</option>
                <option value="pending" ${pay.status !== 'paid' ? 'selected' : ''}>Pending Verification</option>
              </select>
            </label>
            <label class="field"><span>bKash TrxID</span>
              <input name="trxId" type="text" value="${esc(pay.trxId || '')}" style="text-transform:uppercase;font-family:var(--mono)">
            </label>
            <label class="field full"><span>Amount (৳)</span>
              <input name="amount" type="number" min="0" step="1" value="${esc(pay.amount || s.courseFee)}">
            </label>
          </fieldset>

          ${isEdit ? '' : `
            <div class="field full">
              <span class="field-label">Enrolled courses (lifetime access)</span>
              <div class="check-list">
                ${courses.map(p => `<label class="check-tile"><input type="checkbox" name="playlists[]" value="${esc(p.id)}"> ${esc(p.title)}</label>`).join('')}
              </div>
            </div>`}

          <div class="form-error full" id="stu-err" hidden></div>
          <div class="modal-actions full">
            <button class="btn btn-ghost" type="button" data-close>Cancel</button>
            <button class="btn btn-primary" type="submit">${icon('check')} ${isEdit ? 'Save student' : 'Create student'}</button>
          </div>
        </form>`,
      onMount: (el, api) => {
        const suggestBtn = $('#stu-suggest', el);
        if (suggestBtn) suggestBtn.onclick = () => { $('#stu-login', el).value = Store.suggestLoginId($('#stu-name', el).value); };
        $('#stu-gen-pw', el).onclick = () => { $('#stu-pw', el).value = Store.generatePassword(10); };
        el.querySelector('[data-close]').onclick = () => api.close();

        const form = $('#student-form', el);
        const btn = form.querySelector('button[type="submit"]');
        form.addEventListener('submit', async e => {
          e.preventDefault();
          const d = readForm(form);
          const err = $('#stu-err', el);
          err.hidden = true;
          const orig = btn.innerHTML;
          btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> Saving…`;
          const payment = {
            status: d.payStatus,
            trxId: d.trxId,
            amount: Number(d.amount) || 0,
            lastPaymentDate: user ? (user.payment.lastPaymentDate || Store.todayISO()) : Store.todayISO()
          };
          try {
            if (isEdit) {
              const patch = { loginId: d.loginId, name: d.name, phone: d.phone, payment };
              if (d.password) patch.password = d.password;
              await Store.updateUser(user.id, patch);
              toast('Student updated.', 'success');
              api.close();
            } else {
              const created = await Store.createUser({
                loginId: d.loginId, password: d.password, name: d.name, phone: d.phone,
                payment, permissions: { playlists: d.playlists || [], videos: [] }
              });
              toast(`Student "${created.loginId}" created.`, 'success');
              api.setBody(`
                <div class="success-panel">
                  <div class="big-ico">${icon('check')}</div>
                  <h3>Student account created</h3>
                  <dl class="cred-box" style="text-align:left;margin:1rem 0">
                    <dt>Login ID</dt><dd>${esc(created.loginId)}</dd>
                    <dt>Password</dt><dd>${esc(d.password)}</dd>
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
            btn.disabled = false; btn.innerHTML = orig;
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
    openModal({
      kicker: 'Course & video access',
      title: `Access — ${initial.name}`,
      size: 'lg',
      body: '<div id="perm-body"></div>',
      onMount: (el, api) => {
        function draw() {
          const u = Store.getUser(userId);
          if (!u) { api.close(); return; }
          const eff = Auth.paymentStatus(u);
          const courses = Store.listPlaylists();

          const payAlert = eff !== 'paid' ? `
            <div class="callout warn" style="margin-bottom:1rem">
              ${icon('alert')}
              <div class="grow">
                <p><strong>Payment is Pending Verification.</strong> Videos stay locked until payment is approved.</p>
                <button class="btn btn-sm btn-ok" type="button" id="perm-mark-paid" style="margin-top:.5rem">${icon('check')} Approve Lifetime Access</button>
              </div>
            </div>` : '';

          const blocks = courses.map(p => {
            const hasPl = Auth.hasPlaylistGrant(u, p.id);
            const videos = Store.listVideos(p.id);
            return `
              <div class="perm-pl${hasPl ? ' on' : ''}">
                <div class="perm-row">
                  <span class="mini-cover">${illus(p.cover)}</span>
                  <div class="grow">
                    <strong>${esc(p.title)}</strong>
                    <small>${videos.length} video${videos.length === 1 ? '' : 's'}</small>
                  </div>
                  <label class="switch" title="Grant course">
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
                          <span class="grow">${esc(v.title)}</span>
                          ${hasPl ? `<span class="via">via course</span>` : ''}
                          <label class="switch sm">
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
            </div>
            ${payAlert}
            ${blocks}
            <div class="modal-actions"><button class="btn btn-primary" type="button" data-close>Done</button></div>`;

          el.querySelector('[data-close]').onclick = () => api.close();
          const markBtn = $('#perm-mark-paid', el);
          if (markBtn) {
            markBtn.onclick = async () => {
              markBtn.disabled = true;
              markBtn.innerHTML = `<span class="spinner"></span> Approving…`;
              try {
                await Store.updateUser(u.id, {
                  payment: { status: 'paid', lastPaymentDate: u.payment.lastPaymentDate || Store.todayISO() }
                });
                toast('Approved for lifetime access.', 'success', 2000);
                draw();
              } catch (ex) {
                toast(ex.message || 'Could not update payment.', 'error');
                draw();
              }
            };
          }
        }

        el.addEventListener('change', async e => {
          const plId = e.target.dataset.permPl;
          const vId = e.target.dataset.permV;
          if (!plId && !vId) return;
          e.target.disabled = true;
          try {
            if (plId) await Store.setPlaylistAccess(userId, plId, e.target.checked);
            else if (vId) await Store.setVideoAccess(userId, vId, e.target.checked);
            toast('Permissions saved.', 'success', 1500);
          } catch (ex) {
            toast(ex.message || 'Could not save permission.', 'error');
          } finally {
            draw();
          }
        });
        draw();
      }
    });
  }

  function openApproveModal(reqId) {
    const r = Store.getRequest(reqId);
    if (!r) return;
    const s = Store.getSettings();
    const students = Store.listUsers('student');
    const matched = r.userId ? Store.getUser(r.userId) : students.find(u => Store.cleanPhone(u.phone) === Store.cleanPhone(r.phone));
    const defaultMode = matched ? 'existing' : 'new';
    const courses = Store.listPlaylists();
    const pre = new Set(r.requestedPlaylists);
    const isTapTap = Store.isTapTapRequest(r);

    openModal({
      kicker: `Verify ${r.ref}${isTapTap ? ' · TapTap Send (International)' : ' · bKash'}`,
      title: `Approve ${isTapTap ? 'TapTap Send' : 'bKash'} payment — ${r.name}`,
      size: 'lg',
      body: `
        <div class="callout ok" style="margin-bottom:1rem">
          ${icon('wallet')}
          <p>${isTapTap ? '<strong>TapTap Send (International)</strong> · Ref' : 'TrxID'} <code class="mono">${esc(r.trxId)}</code> · <strong>${esc(Store.formatRequestAmount(r))}</strong> from <strong>${esc(Store.cleanSenderLabel(r))}</strong></p>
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
            <label class="field"><span>New Login ID <b class="req">*</b></span><input name="loginId" type="text" value="${esc(Store.suggestLoginId(r.name))}"></label>
            <label class="field"><span>Password <b class="req">*</b></span>
              <div class="input-group"><input name="password" id="app-pw" type="text" value="${esc(Store.generatePassword(10))}"><button class="btn btn-sm" type="button" id="app-gen">Regenerate</button></div>
            </label>
          </div>
          <div id="mode-existing" class="full form-grid" ${defaultMode === 'existing' ? '' : 'hidden'}>
            <label class="field full"><span>Select student</span>
              <select name="userId">${students.map(u => `<option value="${esc(u.id)}" ${matched && matched.id === u.id ? 'selected' : ''}>${esc(u.name)} (${esc(u.loginId)})</option>`).join('')}</select>
            </label>
          </div>
          <div class="field full">
            <span class="field-label">Courses to unlock (lifetime access)</span>
            <div class="check-list">${courses.map(p => `<label class="check-tile"><input type="checkbox" name="playlists[]" value="${esc(p.id)}" ${pre.has(p.id) ? 'checked' : ''}> ${esc(p.title)}</label>`).join('')}</div>
          </div>
          <div class="form-error full" id="app-err" hidden></div>
          <div class="modal-actions full">
            <button class="btn btn-ghost" type="button" data-close>Cancel</button>
            <button class="btn btn-ok" type="submit">${icon('check')} Approve &amp; Unlock</button>
          </div>
        </form>`,
      onMount: (el, api) => {
        const form = $('#approve-form', el);
        const btn = form.querySelector('button[type="submit"]');
        $$('input[name="mode"]', form).forEach(radio => {
          radio.addEventListener('change', () => {
            const isNew = radio.value === 'new' && radio.checked;
            $('#mode-new', el).hidden = !isNew;
            $('#mode-existing', el).hidden = isNew;
          });
        });
        $('#app-gen', el).onclick = () => { $('#app-pw', el).value = Store.generatePassword(10); };
        el.querySelector('[data-close]').onclick = () => api.close();

        form.addEventListener('submit', async e => {
          e.preventDefault();
          const d = readForm(form);
          const err = $('#app-err', el);
          err.hidden = true;
          const orig = btn.innerHTML;
          btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> Approving…`;
          try {
            const res = await Store.approveRequest(reqId, {
              mode: d.mode, loginId: d.loginId, password: d.password, userId: d.userId,
              playlists: d.playlists || []
            });
            const unlockedNames = (d.playlists || []).map(pid => (Store.getPlaylist(pid) || {}).title || pid).join(', ') || 'None';
            const smsText = res.password
              ? `Welcome to ${s.schoolName}! Payment (${r.trxId}) verified.\nLogin ID: ${res.user.loginId}\nPassword: ${res.password}\nUnlocked: ${unlockedNames}`
              : `${s.schoolName}: Payment (${r.trxId}) verified! Log in with "${res.user.loginId}" for: ${unlockedNames}`;
            toast(`Approved ${r.ref}.`, 'success');
            api.setBody(`
              <div class="success-panel">
                <div class="big-ico">${icon('check')}</div>
                <h3>Payment verified &amp; unlocked</h3>
                <dl class="cred-box" style="text-align:left;margin:1rem 0">
                  <dt>Login ID</dt><dd>${esc(res.user.loginId)}</dd>
                  <dt>Password</dt><dd>${res.password ? esc(res.password) : '(kept existing)'}</dd>
                  <dt>Courses</dt><dd>${esc(unlockedNames)}</dd>
                </dl>
                <div class="modal-actions">
                  <button class="btn" type="button" id="copy-sms">${icon('copy')} Copy message</button>
                  <button class="btn btn-primary" type="button" data-done>Done</button>
                </div>
              </div>`);
            $('#copy-sms', api.el).onclick = () => copyText(smsText);
            api.el.querySelector('[data-done]').onclick = () => api.close();
          } catch (ex) {
            btn.disabled = false; btn.innerHTML = orig;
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
        <p class="muted small">${Store.isTapTapRequest(r) ? 'TapTap Ref' : 'TrxID'} <code>${esc(r.trxId)}</code> · ${esc(Store.formatRequestAmount(r))}</p>
        <div class="modal-actions">
          <button class="btn btn-ghost" type="button" data-close>Cancel</button>
          <button class="btn btn-danger" type="button" data-ok>${icon('x')} Reject</button>
        </div>`,
      onMount: (el, api) => {
        el.querySelector('[data-close]').onclick = () => api.close();
        const okBtn = el.querySelector('[data-ok]');
        okBtn.onclick = async () => {
          okBtn.disabled = true; okBtn.innerHTML = `<span class="spinner"></span> Rejecting…`;
          try {
            await Store.updateRequest(reqId, { status: 'rejected' });
            toast('Payment request rejected.', 'info');
            api.close();
          } catch (ex) {
            toast(ex.message || 'Could not reject request.', 'error');
            okBtn.disabled = false; okBtn.innerHTML = `${icon('x')} Reject`;
          }
        };
      }
    });
  }

  global.Admin = { render, openVideoModal };
})(window);
