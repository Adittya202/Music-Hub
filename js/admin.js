/* ==========================================================================
   gitStrum club — js/admin.js
   --------------------------------------------------------------------------
   SIMPLE SINGLE-PAGE ADMIN PANEL:
     - Header actions : Site Settings (modal) + Export JSON
     - Section 1      : bKash Payment Requests (approve / reject / delete)
     - Section 2      : Enrolled Students & Courses (name, enrolled courses,
                        payment status, Permissions toggle, Edit, Add, Delete)
     - Exports Admin.openVideoModal for uploading/editing videos directly
       inside the gitStrum101 & gitStrum220 playlists on the Home page.
   ========================================================================== */
(function (global) {
  'use strict';

  const {
    $, $$, esc, icon, illus, fmtDate, fmtDateTime, money, fmtBytes,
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
    const newReqs = Store.listRequests('new');
    const allReqs = Store.listRequests('all');
    const visibleReqs = state.reqFilter === 'new' ? newReqs : allReqs;
    const students = Store.listUsers('student');

    const reqRows = visibleReqs.map(r => {
      const badgeCls = r.status === 'approved' ? 'ok' : r.status === 'rejected' ? 'bad' : 'warn';
      const badgeLbl = r.status === 'approved' ? 'Approved' : r.status === 'rejected' ? 'Rejected' : 'Pending';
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
          <td data-label="bKash Proof">
            <span class="row">
              <code class="mono">${esc(r.trxId)}</code>
              <button class="icon-btn sm" type="button" title="Copy TrxID" data-adm="copy-trx" data-val="${esc(r.trxId)}">${icon('copy')}</button>
            </span>
            <small>${money(r.amount)} from ${esc(r.senderNumber)}</small>
          </td>
          <td data-label="Status"><span class="badge badge-${badgeCls}">${badgeLbl}</span></td>
          <td class="actions">
            ${r.status === 'new' ? `
              <button class="btn btn-sm btn-ok" type="button" data-adm="approve-req" data-id="${esc(r.id)}">${icon('check')} Approve</button>
              <button class="btn btn-sm btn-danger" type="button" data-adm="reject-req" data-id="${esc(r.id)}">${icon('x')}</button>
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
            <p class="kicker">Admin panel</p>
            <h1>${esc(s.schoolName)} Overview</h1>
            <p class="muted">Review bKash requests, manage enrolled students &amp; courses, or open <strong>Home</strong> to upload and arrange course videos.</p>
          </div>
          <div class="row">
            <button class="btn btn-sm" type="button" data-adm="site-settings">${icon('sliders')} Site settings</button>
            <button class="btn btn-sm btn-primary" type="button" data-adm="export">${icon('download')} Export JSON</button>
          </div>
        </header>

        <div class="stack" style="display:grid;gap:1.25rem">
          <!-- bKash Payment Requests -->
          <article class="card">
            <div class="row-between" style="margin-bottom:.9rem">
              <h3 style="margin:0">${icon('wallet')} bKash Payment Requests ${newReqs.length ? `<span class="count">${newReqs.length}</span>` : ''}</h3>
              <div class="row">
                <button class="chip${state.reqFilter === 'new' ? ' active' : ''}" type="button" data-adm="req-filter" data-filter="new">Pending (${newReqs.length})</button>
                <button class="chip${state.reqFilter === 'all' ? ' active' : ''}" type="button" data-adm="req-filter" data-filter="all">All (${allReqs.length})</button>
              </div>
            </div>
            ${visibleReqs.length ? `
              <div class="table-wrap">
                <table class="table stack-sm">
                  <thead><tr><th>Applicant</th><th>Course</th><th>bKash TrxID</th><th>Status</th><th style="text-align:right">Actions</th></tr></thead>
                  <tbody>${reqRows}</tbody>
                </table>
              </div>` : `<div class="empty">${icon('check')}<p>No ${state.reqFilter === 'new' ? 'pending ' : ''}bKash payment requests.</p></div>`}
          </article>

          <!-- Enrolled Students & Courses -->
          <article class="card">
            <div class="row-between" style="margin-bottom:.9rem">
              <h3 style="margin:0">${icon('users')} Enrolled Students (${students.length})</h3>
              <button class="btn btn-sm btn-primary" type="button" data-adm="new-student">${icon('plus')} Add student</button>
            </div>
            ${students.length ? `
              <div class="table-wrap">
                <table class="table stack-sm">
                  <thead><tr><th>Student</th><th>Enrolled courses</th><th>Payment status</th><th style="text-align:right">Actions</th></tr></thead>
                  <tbody>${stuRows}</tbody>
                </table>
              </div>` : `<div class="empty">${icon('users')}<p>No students enrolled yet.</p></div>`}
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
        if (act === 'site-settings') openSiteSettingsModal();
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
          if (ok) { Store.deleteRequest(id); toast('Request deleted.', 'info'); }
        } else if (act === 'copy-trx') copyText(btn.dataset.val || '');

        else if (act === 'new-student') openStudentModal();
        else if (act === 'edit-student') openStudentModal(Store.getUser(id));
        else if (act === 'perms-student') openPermissionsModal(id);
        else if (act === 'del-student') {
          const u = Store.getUser(id);
          if (!u) return;
          const ok = await confirm(`Delete student "${u.name}" (${u.loginId})?`, { title: 'Delete student', danger: true, okText: 'Delete' });
          if (ok) { Store.deleteUser(id); toast('Student deleted.', 'info'); }
        }
      } catch (err) {
        toast(err.message || 'Action failed.', 'error');
      }
    });
  }

  /* ------------------------------------------------------------------ *
   * Local Video Upload Modal (used directly inside Home course playlists)
   * ONLY Course, Video Title, and Upload Video from Computer
   * ------------------------------------------------------------------ */
  function openVideoModal(video, defaultPlaylistId) {
    const isEdit = !!video;
    const courses = Store.listPlaylists();
    const targetPl = video ? video.playlistId : (defaultPlaylistId || courses[0].id);
    let previewBlobUrl = null;

    openModal({
      kicker: isEdit ? 'Edit video' : 'Upload from computer',
      title: isEdit ? video.title : 'Upload course video',
      size: 'md',
      onClose: () => {
        if (previewBlobUrl) {
          URL.revokeObjectURL(previewBlobUrl);
          previewBlobUrl = null;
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
            <span class="field-label">${isEdit ? 'Replace video file <small class="faint">(optional)</small>' : 'Upload video from your computer <b class="req">*</b>'}</span>
            <div class="dropzone stack">
              <input type="file" id="v-file" accept="video/*" ${isEdit ? '' : 'required'}>
              <span class="small muted" id="v-file-meta">${isEdit ? `Current file: <strong>${esc(video.fileName)}</strong> (${fmtBytes(video.fileSize || 0)})` : 'Choose an MP4 or WebM file directly from your computer.'}</span>
            </div>
          </div>
          <div class="preview-slot" id="v-preview-slot"></div>
          <div class="form-error" id="v-err" hidden></div>
          <div class="modal-actions">
            <button class="btn btn-ghost" type="button" data-close>Cancel</button>
            <button class="btn btn-primary" type="submit" id="v-submit">${icon('upload')} ${isEdit ? 'Save changes' : 'Upload video'}</button>
          </div>
        </form>`,
      onMount: (el, api) => {
        const fileInput = $('#v-file', el);
        const fileMeta = $('#v-file-meta', el);
        const previewSlot = $('#v-preview-slot', el);
        const submitBtn = $('#v-submit', el);
        const titleInput = $('#video-form', el).elements.title;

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

        el.querySelector('#video-form').addEventListener('submit', async e => {
          e.preventDefault();
          const d = readForm(e.target);
          const file = fileInput.files && fileInput.files[0];
          const err = $('#v-err', el);
          err.hidden = true;

          if (!d.title) { err.textContent = 'Please enter a video title.'; err.hidden = false; return; }
          if (!isEdit && !file) { err.textContent = 'Please choose a video file from your computer.'; err.hidden = false; return; }

          submitBtn.disabled = true;
          submitBtn.textContent = 'Saving video…';
          try {
            if (isEdit) {
              await Store.updateVideo(video.id, { playlistId: d.playlistId, title: d.title, file: file || null });
              toast('Video updated.', 'success');
            } else {
              await Store.createVideo({ playlistId: d.playlistId, title: d.title, file });
              toast('Video uploaded successfully.', 'success');
            }
            api.close();
          } catch (ex) {
            err.textContent = ex.message || 'Could not save video.';
            err.hidden = false;
            submitBtn.disabled = false;
            submitBtn.innerHTML = `${icon('upload')} ${isEdit ? 'Save changes' : 'Upload video'}`;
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
            <legend>bKash Payment</legend>
            <label class="field"><span>bKash number</span><input name="bkashNumber" type="text" value="${esc(s.bkashNumber)}"></label>
            <label class="field"><span>Account type</span>
              <select name="bkashAccountType">
                <option value="Personal" ${s.bkashAccountType === 'Personal' ? 'selected' : ''}>Personal (Send Money)</option>
                <option value="Merchant" ${s.bkashAccountType === 'Merchant' ? 'selected' : ''}>Merchant (Payment)</option>
                <option value="Agent" ${s.bkashAccountType === 'Agent' ? 'selected' : ''}>Agent</option>
              </select>
            </label>
            <label class="field"><span>Course fee (৳)</span><input name="courseFee" type="number" min="0" step="1" value="${esc(s.courseFee)}"></label>
            <label class="field"><span>Access days</span><input name="accessDays" type="number" min="1" step="1" value="${esc(s.accessDays)}"></label>
            <label class="field full"><span>Payment note</span><input name="paymentNote" type="text" value="${esc(s.paymentNote)}"></label>
          </fieldset>

          <fieldset class="form-grid">
            <legend>Announcement banner</legend>
            <label class="check full"><input type="checkbox" name="annEnabled" ${a.enabled ? 'checked' : ''}> <span>Show announcement banner at top of site</span></label>
            <label class="field full"><span>Announcement text</span><textarea name="annText" rows="2">${esc(a.text || '')}</textarea></label>
          </fieldset>

          <div class="modal-actions">
            <button class="btn btn-ghost" type="button" data-close>Cancel</button>
            <button class="btn btn-primary" type="submit">${icon('check')} Save settings</button>
          </div>
        </form>`,
      onMount: (el, api) => {
        el.querySelector('[data-close]').onclick = () => api.close();
        $('#settings-form', el).addEventListener('submit', e => {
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
              announcement: { enabled: !!d.annEnabled, text: d.annText }
            });
            toast('Site settings saved.', 'success');
            api.close();
          } catch (ex) {
            toast(ex.message || 'Could not save settings.', 'error');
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
    const pay = user ? user.payment : { status: 'paid', trxId: '', amount: s.courseFee, lastPaymentDate: Store.todayISO(), validUntil: Store.addDays(Store.todayISO(), s.accessDays) };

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
                <option value="paid" ${pay.status === 'paid' ? 'selected' : ''}>Paid / Active</option>
                <option value="pending" ${pay.status === 'pending' ? 'selected' : ''}>Pending Verification</option>
                <option value="expired" ${pay.status === 'expired' ? 'selected' : ''}>Expired / Due</option>
              </select>
            </label>
            <label class="field"><span>bKash TrxID</span>
              <input name="trxId" type="text" value="${esc(pay.trxId || '')}" style="text-transform:uppercase;font-family:var(--mono)">
            </label>
            <label class="field"><span>Amount (৳)</span>
              <input name="amount" type="number" min="0" step="1" value="${esc(pay.amount || s.courseFee)}">
            </label>
            <label class="field"><span>Valid until</span>
              <input name="validUntil" type="date" value="${esc(pay.validUntil || '')}">
            </label>
          </fieldset>

          ${isEdit ? '' : `
            <div class="field full">
              <span class="field-label">Enrolled courses</span>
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

        $('#student-form', el).addEventListener('submit', e => {
          e.preventDefault();
          const d = readForm(e.target);
          const err = $('#stu-err', el);
          err.hidden = true;
          const payment = {
            status: d.payStatus,
            trxId: d.trxId,
            amount: Number(d.amount) || 0,
            lastPaymentDate: user ? (user.payment.lastPaymentDate || Store.todayISO()) : Store.todayISO(),
            validUntil: d.validUntil
          };
          try {
            if (isEdit) {
              const patch = { loginId: d.loginId, name: d.name, phone: d.phone, payment };
              if (d.password) patch.password = d.password;
              Store.updateUser(user.id, patch);
              toast('Student updated.', 'success');
              api.close();
            } else {
              const created = Store.createUser({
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
          const s = Store.getSettings();

          const payAlert = eff !== 'paid' ? `
            <div class="callout warn" style="margin-bottom:1rem">
              ${icon('alert')}
              <div class="grow">
                <p><strong>Payment is ${eff === 'expired' ? 'Expired / Due' : 'Pending Verification'}.</strong> Videos stay locked until payment is Paid / Active.</p>
                <button class="btn btn-sm btn-ok" type="button" id="perm-mark-paid" style="margin-top:.5rem">${icon('check')} Mark Paid / Active (+${s.accessDays} days)</button>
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
        }

        el.addEventListener('change', e => {
          const plId = e.target.dataset.permPl;
          const vId = e.target.dataset.permV;
          if (plId) { Store.setPlaylistAccess(userId, plId, e.target.checked); draw(); }
          else if (vId) { Store.setVideoAccess(userId, vId, e.target.checked); draw(); }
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
          <label class="field"><span>Valid until</span><input name="validUntil" type="date" value="${esc(Store.addDays(Store.todayISO(), s.accessDays))}"></label>
          <div class="field full">
            <span class="field-label">Courses to unlock</span>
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
        $$('input[name="mode"]', form).forEach(radio => {
          radio.addEventListener('change', () => {
            const isNew = radio.value === 'new' && radio.checked;
            $('#mode-new', el).hidden = !isNew;
            $('#mode-existing', el).hidden = isNew;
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
              mode: d.mode, loginId: d.loginId, password: d.password, userId: d.userId,
              validUntil: d.validUntil, playlists: d.playlists || []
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
        <p class="muted small">TrxID <code>${esc(r.trxId)}</code> · ${money(r.amount)}</p>
        <div class="modal-actions">
          <button class="btn btn-ghost" type="button" data-close>Cancel</button>
          <button class="btn btn-danger" type="button" data-ok>${icon('x')} Reject</button>
        </div>`,
      onMount: (el, api) => {
        el.querySelector('[data-close]').onclick = () => api.close();
        el.querySelector('[data-ok]').onclick = () => {
          Store.updateRequest(reqId, { status: 'rejected' });
          toast('Payment request rejected.', 'info');
          api.close();
        };
      }
    });
  }

  global.Admin = { render, openVideoModal };
})(window);
