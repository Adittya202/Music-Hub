/* ==========================================================================
   gitStrum club — js/storage.js
   --------------------------------------------------------------------------
   SUPABASE PERSISTENCE LAYER (replaces localStorage DB):
     - Tables: site_settings, playlists, videos, users, bkash_requests
     - Storage bucket: course-videos (for uploaded course videos)
     - Realtime + tab-focus sync so bKash requests from phones appear in the
       Admin portal automatically and permission changes unlock lessons live.
     - Keeps a fast in-memory cache (`db`) hydrated from Supabase on startup;
       NO application data is stored in localStorage.
   ========================================================================== */
(function (global) {
  'use strict';

  const listeners = new Set();
  let realtimeChannel = null;
  let syncTimer = null;
  let lastSyncAt = 0;
  let inFlightSync = null;

  const status = {
    loading: true,
    ready: false,
    syncing: false,
    error: null,
    realtime: false
  };

  /* ------------------------------------------------------------------ *
   * Default fallback shape (while initial Supabase fetch is loading)
   * ------------------------------------------------------------------ */
  const DEFAULT_SETTINGS = {
    schoolName: 'gitStrum club',
    tagline: 'Guitar lessons from the studio to your bedroom',
    heroTitle: 'Learn guitar under warm studio lights.',
    heroSubtitle: 'Two focused guitar courses — gitStrum101 and gitStrum220 — unlocked for you as soon as your bKash payment is verified.',
    bkashNumber: '01707246499',
    bkashAccountType: 'Personal',
    courseFee: 299,
    paymentNote: 'Use "Send Money" and write your full name in the Reference field.',
    contactPhone: '01707246499',
    contactEmail: 'adittyadey3@gmail.com',
    announcement: {
      enabled: true,
      popup: false,
      text: 'Enrollment open for gitStrum101 & gitStrum220 — pay with bKash and get your gitStrum club login within 24 hours!',
      updatedAt: '2026-12-01T00:00:00.000Z'
    },
    taptap: {
      enabled: true,
      recipientName: 'Adittya Dey',
      number: '+880 1707246499',
      deliveryMethod: 'Mobile Wallet → bKash',
      feeUsd: 2.99,
      note: 'For International Students Only'
    }
  };

  const db = {
    settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
    playlists: [],
    videos: [],
    users: [],
    paymentRequests: [],
    nextRef: 1003
  };

  /* ------------------------------------------------------------------ *
   * Utilities
   * ------------------------------------------------------------------ */
  function uid(prefix) {
    let rnd = '';
    if (global.crypto && global.crypto.getRandomValues) {
      rnd = Array.from(global.crypto.getRandomValues(new Uint8Array(5)), b => b.toString(36).padStart(2, '0')).join('');
    } else {
      rnd = Math.random().toString(36).slice(2, 12);
    }
    return `${prefix}_${Date.now().toString(36)}${rnd}`;
  }
  const arr = v => (Array.isArray(v) ? v : []);
  const nowISO = () => new Date().toISOString();

  function todayISO(offsetDays) {
    const d = new Date();
    if (offsetDays) d.setDate(d.getDate() + offsetDays);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  function generatePassword(len) {
    const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const n = len || 10;
    const bytes = (global.crypto && global.crypto.getRandomValues)
      ? global.crypto.getRandomValues(new Uint8Array(n))
      : Array.from({ length: n }, () => Math.floor(Math.random() * 256));
    return Array.from(bytes, b => chars[b % chars.length]).join('');
  }

  function sanitizeFilename(name) {
    return String(name || 'video.mp4').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120);
  }

  /** Extract the 11-char YouTube video ID from any YouTube URL (including unlisted). */
  function extractYouTubeId(raw) {
    const u = String(raw || '').trim();
    if (!u) return null;
    const m = u.match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/i);
    return m ? m[1] : null;
  }

  /* ------------------------------------------------------------------ *
   * SHA-256 (synchronous, dependency-free) for salted password hashes.
   * ------------------------------------------------------------------ */
  const SHA_K = [], SHA_H = [];
  (function initSha() {
    const isComposite = {};
    for (let c = 2, n = 0; n < 64; c++) {
      if (!isComposite[c]) {
        for (let i = 0; i < 313; i += c) isComposite[i] = true;
        if (n < 8) SHA_H[n] = (Math.pow(c, 1 / 2) * 4294967296) | 0;
        SHA_K[n++] = (Math.pow(c, 1 / 3) * 4294967296) | 0;
      }
    }
  })();
  function sha256(message) {
    const rr = (v, a) => (v >>> a) | (v << (32 - a));
    let ascii = unescape(encodeURIComponent(String(message)));
    const bitLen = ascii.length * 8;
    const words = [];
    ascii += '\x80';
    while (ascii.length % 64 - 56) ascii += '\x00';
    for (let i = 0; i < ascii.length; i++) words[i >> 2] |= ascii.charCodeAt(i) << ((3 - i) % 4) * 8;
    words[words.length] = (bitLen / 4294967296) | 0;
    words[words.length] = bitLen;
    let hash = SHA_H.slice(0);
    for (let j = 0; j < words.length;) {
      const w = words.slice(j, j += 16);
      const old = hash;
      hash = hash.slice(0, 8);
      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2];
        const a = hash[0], e = hash[4];
        const t1 = hash[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & hash[5]) ^ (~e & hash[6])) + SHA_K[i] +
          (w[i] = i < 16 ? w[i] : (w[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0);
        const t2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(t1 + t2) | 0].concat(hash);
        hash[4] = (hash[4] + t1) | 0;
      }
      for (let i = 0; i < 8; i++) hash[i] = (hash[i] + old[i]) | 0;
    }
    let out = '';
    for (let i = 0; i < 8; i++) for (let j = 3; j + 1; j--) { const b = (hash[i] >> (j * 8)) & 255; out += (b < 16 ? '0' : '') + b.toString(16); }
    return out;
  }
  function makeSalt() { return generatePassword(16); }
  function hashPassword(password, salt) { return sha256(`gitstrum:${salt}:${password}`); }

  /* ------------------------------------------------------------------ *
   * Validation & Supabase client helpers
   * ------------------------------------------------------------------ */
  const LOGIN_RE = /^[a-zA-Z0-9._-]{3,32}$/;
  const TAPTAP_FEE_USD = 2.99;
  function cleanPhone(p) { return String(p || '').replace(/[\s-]/g, ''); }
  function isValidBDPhone(p) { return /^(?:\+?88)?01[3-9]\d{8}$/.test(cleanPhone(p)); }
  function isValidIntlPhone(p) { return /^\+?[0-9\s()-]{7,20}$/.test(String(p || '').trim()); }
  function cleanTrx(t) { return String(t || '').trim().toUpperCase().replace(/\s+/g, ''); }
  function isValidTrx(t) { return /^[A-Z0-9]{8,20}$/.test(cleanTrx(t)); }
  function isValidTapTapRef(t) { return /^[A-Z0-9-]{4,30}$/.test(cleanTrx(t)); }
  function isTapTapRequest(r) { return !!(r && /^TapTap:/i.test(String(r.senderNumber || ''))); }
  function cleanSenderLabel(r) { return String((r && r.senderNumber) || '').replace(/^TapTap:\s*/i, ''); }
  function formatRequestAmount(r) {
    const n = Number((r && r.amount) || 0);
    return isTapTapRequest(r) ? ('$' + (n / 100).toFixed(2)) : ('৳' + n.toLocaleString('en-IN'));
  }
  function need(cond, message) { if (!cond) throw new Error(message); }

  function sb() {
    if (!global.supabaseClient) {
      const msg = (global.supabaseInitError && global.supabaseInitError.message) || 'Supabase client is not ready.';
      throw new Error(msg);
    }
    return global.supabaseClient;
  }

  function friendlyError(err, fallback) {
    if (!err) return fallback || 'Database request failed.';
    const raw = String(err.message || err.details || err.hint || err);
    if (/Failed to fetch|NetworkError|Load failed|ERR_/i.test(raw)) {
      return 'Could not reach Supabase. Please check your internet connection and try again.';
    }
    if (/relation .* does not exist|Could not find the table/i.test(raw)) {
      return 'Supabase tables are not set up yet. Run schema.sql once in your Supabase SQL Editor.';
    }
    if (/row-level security|permission denied/i.test(raw)) {
      return 'Supabase RLS policy blocked this action. Make sure you ran all of schema.sql.';
    }
    if (/duplicate key|unique constraint/i.test(raw)) {
      return 'That Login ID or record already exists.';
    }
    return raw || fallback || 'Something went wrong while saving to Supabase.';
  }

  function unwrap(res, fallback) {
    if (res && res.error) throw new Error(friendlyError(res.error, fallback));
    return res ? res.data : null;
  }

  function emit(type, detail) {
    listeners.forEach(fn => { try { fn(type, detail); } catch (e) { console.error(e); } });
  }

  /* ------------------------------------------------------------------ *
   * Row <-> App object mappers
   * ------------------------------------------------------------------ */
  function mapSettingsRow(row) {
    if (!row) return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    const rawAnn = row.announcement || {};
    const ann = Object.assign({}, DEFAULT_SETTINGS.announcement, rawAnn);
    delete ann._taptap;
    const taptap = Object.assign({}, DEFAULT_SETTINGS.taptap, rawAnn._taptap || {});
    taptap.feeUsd = Math.max(0.01, Number(taptap.feeUsd) || TAPTAP_FEE_USD);
    return {
      schoolName: row.school_name || DEFAULT_SETTINGS.schoolName,
      tagline: row.tagline || '',
      heroTitle: row.hero_title || DEFAULT_SETTINGS.heroTitle,
      heroSubtitle: row.hero_subtitle || '',
      bkashNumber: row.bkash_number || DEFAULT_SETTINGS.bkashNumber,
      bkashAccountType: row.bkash_account_type || 'Personal',
      courseFee: Number(row.course_fee) || 0,
      paymentNote: row.payment_note || '',
      contactPhone: row.contact_phone || '',
      contactEmail: row.contact_email || '',
      announcement: ann,
      taptap
    };
  }

  function mapPlaylistRow(row) {
    return {
      id: row.id,
      title: row.title || 'Untitled course',
      description: row.description || '',
      level: row.level || 'Beginner',
      cover: ['acoustic', 'electric', 'mic'].includes(row.cover) ? row.cover : 'acoustic',
      featured: row.featured !== false,
      sortOrder: Number(row.sort_order) || 0,
      videoIds: []
    };
  }

  function mapVideoRow(row) {
    return {
      id: row.id,
      playlistId: row.playlist_id,
      title: row.title || 'Untitled video',
      description: row.description || '',
      duration: row.duration || '',
      notes: row.notes || '',
      videoUrl: row.video_url || '',
      storagePath: row.storage_path || '',
      fileName: row.file_name || '',
      fileSize: Number(row.file_size) || 0,
      fileType: row.file_type || 'video/mp4',
      sortOrder: Number(row.sort_order) || 0,
      uploadedAt: row.uploaded_at || nowISO()
    };
  }

  function mapUserRow(row) {
    return {
      id: row.id,
      role: row.role === 'admin' ? 'admin' : 'student',
      loginId: row.login_id,
      passwordHash: row.password_hash,
      salt: row.salt,
      name: row.name || row.login_id,
      displayName: row.display_name || row.name || row.login_id,
      phone: row.phone || '',
      email: row.email || '',
      payment: {
        status: row.payment_status === 'paid' ? 'paid' : 'pending',
        trxId: row.trx_id || '',
        amount: Number(row.payment_amount) || 0,
        lastPaymentDate: row.last_payment_date || '',
        expiry: row.expiry || ''
      },
      permissions: {
        playlists: arr(row.permitted_playlists),
        videos: arr(row.permitted_videos)
      },
      progress: (row.progress && typeof row.progress === 'object') ? row.progress : {},
      createdAt: row.created_at || nowISO(),
      lastLoginAt: row.last_login_at || ''
    };
  }

  function mapRequestRow(row) {
    return {
      id: row.id,
      ref: row.ref || '',
      name: row.name || '',
      phone: row.phone || '',
      email: row.email || '',
      senderNumber: row.sender_number || '',
      trxId: row.trx_id || '',
      amount: Number(row.amount) || 0,
      requestedPlaylists: arr(row.requested_playlists),
      message: row.message || '',
      userId: row.user_id || '',
      status: ['new', 'approved', 'rejected'].includes(row.status) ? row.status : 'new',
      adminNote: row.admin_note || '',
      createdAt: row.created_at || nowISO(),
      resolvedAt: row.resolved_at || ''
    };
  }

  function rebuildPlaylistVideoIds() {
    db.playlists.sort((a, b) => a.sortOrder - b.sortOrder);
    db.videos.sort((a, b) => (a.sortOrder - b.sortOrder) || String(a.uploadedAt).localeCompare(String(b.uploadedAt)));
    db.playlists.forEach(p => {
      p.videoIds = db.videos.filter(v => v.playlistId === p.id).map(v => v.id);
    });
  }

  /* ------------------------------------------------------------------ *
   * Sync + Realtime
   * ------------------------------------------------------------------ */
  async function sync(opts) {
    opts = opts || {};
    if (inFlightSync) return inFlightSync;
    const silent = !!opts.silent;

    inFlightSync = (async () => {
      status.syncing = true;
      if (!silent) { status.loading = !status.ready; emit('status', Object.assign({}, status)); }
      try {
        const client = sb();
        const [setRes, plRes, vidRes, usrRes, reqRes] = await Promise.all([
          client.from('site_settings').select('*').eq('id', 1).maybeSingle(),
          client.from('playlists').select('*').order('sort_order', { ascending: true }),
          client.from('videos').select('*').order('sort_order', { ascending: true }).order('uploaded_at', { ascending: true }),
          client.from('users').select('*').order('created_at', { ascending: true }),
          client.from('bkash_requests').select('*').order('created_at', { ascending: false })
        ]);

        const setRow = unwrap(setRes, 'Could not load site settings.');
        const plRows = unwrap(plRes, 'Could not load courses.') || [];
        const vidRows = unwrap(vidRes, 'Could not load videos.') || [];
        const usrRows = unwrap(usrRes, 'Could not load users.') || [];
        const reqRows = unwrap(reqRes, 'Could not load bKash requests.') || [];

        db.settings = mapSettingsRow(setRow);
        db.nextRef = (setRow && Number(setRow.next_ref)) || Math.max(1001, reqRows.length + 1001);
        db.playlists = plRows.map(mapPlaylistRow);
        db.videos = vidRows.map(mapVideoRow);
        db.users = usrRows.map(mapUserRow);
        db.paymentRequests = reqRows.map(mapRequestRow);
        rebuildPlaylistVideoIds();

        status.ready = true;
        status.loading = false;
        status.syncing = false;
        status.error = null;
        lastSyncAt = Date.now();
        emit('status', Object.assign({}, status));
        emit('change', { reason: opts.reason || 'sync', remote: !!opts.remote });
        return true;
      } catch (err) {
        status.loading = false;
        status.syncing = false;
        status.error = friendlyError(err, 'Could not connect to Supabase.');
        emit('status', Object.assign({}, status));
        if (!silent) emit('error', { message: status.error, err });
        return false;
      } finally {
        inFlightSync = null;
      }
    })();

    return inFlightSync;
  }

  async function refreshUsers() {
    const client = sb();
    const rows = unwrap(await client.from('users').select('*').order('created_at', { ascending: true }), 'Could not refresh accounts.') || [];
    db.users = rows.map(mapUserRow);
    return db.users;
  }

  function scheduleRemoteSync() {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => { sync({ silent: true, reason: 'realtime', remote: true }); }, 250);
  }

  function subscribeRealtime() {
    if (realtimeChannel || !global.supabaseClient || typeof global.supabaseClient.channel !== 'function') return;
    try {
      const ch = global.supabaseClient.channel('gitstrum-live');
      ['bkash_requests', 'users', 'videos', 'playlists', 'site_settings'].forEach(table => {
        ch.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
          scheduleRemoteSync();
        });
      });
      ch.subscribe(state => {
        status.realtime = state === 'SUBSCRIBED';
        emit('status', Object.assign({}, status));
      });
      realtimeChannel = ch;
    } catch (err) {
      console.warn('Supabase Realtime unavailable; falling back to tab-focus sync:', err);
    }
  }

  function setupFocusSync() {
    const maybeRefresh = () => {
      if (document.visibilityState === 'hidden') return;
      if (Date.now() - lastSyncAt > 3000) sync({ silent: true, reason: 'focus', remote: true });
    };
    global.addEventListener('focus', maybeRefresh);
    document.addEventListener('visibilitychange', maybeRefresh);
  }

  async function init() {
    setupFocusSync();
    const ok = await sync({ reason: 'init' });
    subscribeRealtime();
    return ok;
  }

  /* ------------------------------------------------------------------ *
   * Internal finders
   * ------------------------------------------------------------------ */
  function findUser(id) { const u = db.users.find(x => x.id === id); need(u, 'Student account not found.'); return u; }
  function findPlaylist(id) { const p = db.playlists.find(x => x.id === id); need(p, 'Course not found.'); return p; }
  function findVideo(id) { const v = db.videos.find(x => x.id === id); need(v, 'Video not found.'); return v; }

  /* ------------------------------------------------------------------ *
   * Public Store API (sync reads from cache, async Supabase mutations)
   * ------------------------------------------------------------------ */
  const Store = {
    init,
    sync,
    refreshUsers,
    getStatus() { return Object.assign({}, status); },
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },

    uid, todayISO, generatePassword, sha256, extractYouTubeId,
    TAPTAP_FEE_USD,
    cleanPhone, isValidBDPhone, isValidIntlPhone, cleanTrx, isValidTrx, isValidTapTapRef,
    isTapTapRequest, cleanSenderLabel, formatRequestAmount,
    formatUserPaymentAmount(user) {
      const p = (user && user.payment) || {};
      if (!p.amount) return '—';
      const match = db.paymentRequests.find(r =>
        isTapTapRequest(r) && (
          (r.userId && user && r.userId === user.id) ||
          (p.trxId && cleanTrx(r.trxId) === cleanTrx(p.trxId))
        )
      );
      return match ? ('$' + (Number(p.amount) / 100).toFixed(2)) : ('৳' + Number(p.amount).toLocaleString('en-IN'));
    },

    /* ---------- Settings ---------- */
    getSettings() { return db.settings; },
    async updateSettings(patch) {
      const s = db.settings;
      const next = Object.assign({}, s, patch);
      next.schoolName = String(next.schoolName || '').trim() || DEFAULT_SETTINGS.schoolName;
      next.courseFee = Math.max(0, Number(next.courseFee) || 0);
      if (patch.announcement) {
        next.announcement = Object.assign({}, s.announcement, patch.announcement);
        if (patch.announcement.text !== s.announcement.text || patch.announcement.enabled !== s.announcement.enabled) {
          next.announcement.updatedAt = nowISO();
        }
      }
      next.taptap = Object.assign({}, DEFAULT_SETTINGS.taptap, s.taptap || {}, patch.taptap || {});
      next.taptap.enabled = next.taptap.enabled !== false;
      next.taptap.recipientName = String(next.taptap.recipientName || '').trim() || DEFAULT_SETTINGS.taptap.recipientName;
      next.taptap.number = String(next.taptap.number || '').trim() || DEFAULT_SETTINGS.taptap.number;
      next.taptap.deliveryMethod = String(next.taptap.deliveryMethod || '').trim() || DEFAULT_SETTINGS.taptap.deliveryMethod;
      next.taptap.feeUsd = Math.max(0.01, Number(next.taptap.feeUsd) || TAPTAP_FEE_USD);
      next.taptap.note = String(next.taptap.note || '').trim() || DEFAULT_SETTINGS.taptap.note;

      const row = {
        id: 1,
        school_name: next.schoolName,
        tagline: next.tagline || '',
        hero_title: next.heroTitle || '',
        hero_subtitle: next.heroSubtitle || '',
        bkash_number: next.bkashNumber || '',
        bkash_account_type: next.bkashAccountType || 'Personal',
        course_fee: next.courseFee,
        payment_note: next.paymentNote || '',
        contact_phone: next.contactPhone || '',
        contact_email: next.contactEmail || '',
        announcement: Object.assign({}, next.announcement, { _taptap: next.taptap }),
        next_ref: db.nextRef,
        updated_at: nowISO()
      };
      unwrap(await sb().from('site_settings').upsert(row, { onConflict: 'id' }), 'Could not save site settings.');
      db.settings = next;
      emit('change', { reason: 'settings' });
      return next;
    },

    /* ---------- Playlists / Courses ---------- */
    listPlaylists() { return db.playlists; },
    getPlaylist(id) { return db.playlists.find(p => p.id === id) || null; },
    async savePlaylist(data) {
      need(String(data.title || '').trim(), 'Course title is required.');
      const id = data.id || uid('pl');
      const existing = this.getPlaylist(id);
      const row = {
        id,
        title: data.title.trim(),
        description: (data.description || '').trim(),
        level: data.level || 'Beginner',
        cover: ['acoustic', 'electric', 'mic'].includes(data.cover) ? data.cover : 'acoustic',
        featured: data.featured !== false,
        sort_order: existing ? existing.sortOrder : db.playlists.length
      };
      const saved = unwrap(await sb().from('playlists').upsert(row, { onConflict: 'id' }).select().single(), 'Could not save course.');
      const mapped = mapPlaylistRow(saved);
      const i = db.playlists.findIndex(p => p.id === id);
      if (i >= 0) db.playlists[i] = mapped; else db.playlists.push(mapped);
      rebuildPlaylistVideoIds();
      emit('change', { reason: 'playlist' });
      return mapped;
    },

    /* ---------- Videos (Supabase Storage + public.videos) ---------- */
    listVideos(playlistId) {
      if (!playlistId) return db.videos;
      const p = this.getPlaylist(playlistId);
      return p ? p.videoIds.map(id => db.videos.find(v => v.id === id)).filter(Boolean) : [];
    },
    getVideo(id) { return db.videos.find(v => v.id === id) || null; },

    async uploadVideoFile(playlistId, file) {
      const client = sb();
      const bucket = (global.SupabaseConfig && global.SupabaseConfig.videoBucket) || 'course-videos';
      const storagePath = `${playlistId}/${Date.now()}_${sanitizeFilename(file.name)}`;
      const up = await client.storage.from(bucket).upload(storagePath, file, {
        contentType: file.type || 'video/mp4',
        cacheControl: '3600',
        upsert: true
      });
      if (up.error) {
        const msg = String(up.error.message || '');
        if (/Bucket not found/i.test(msg)) {
          throw new Error('Supabase Storage bucket "course-videos" not found. Run schema.sql in Supabase SQL Editor first.');
        }
        if (/maximum allowed size|exceeded|413|Payload too large/i.test(msg)) {
          throw new Error('Video exceeds your Supabase Storage file-size limit (50 MB on Free tier). Compress the video or upgrade your Supabase Storage limit.');
        }
        throw new Error(friendlyError(up.error, 'Video upload failed.'));
      }
      const pub = client.storage.from(bucket).getPublicUrl(storagePath);
      const videoUrl = (pub && pub.data && pub.data.publicUrl) || '';
      return { storagePath, videoUrl };
    },

    async removeStorageFile(storagePath) {
      if (!storagePath) return;
      try {
        const bucket = (global.SupabaseConfig && global.SupabaseConfig.videoBucket) || 'course-videos';
        await sb().storage.from(bucket).remove([storagePath]);
      } catch (e) { console.warn('Could not delete old video file from Storage:', e); }
    },

    async createVideo(data) {
      const p = findPlaylist(data.playlistId);
      const title = String(data.title || '').trim();
      need(title, 'Video title is required.');

      let storagePath = '', videoUrl = '', fileName = '', fileSize = 0, fileType = 'video/mp4';
      const ytId = extractYouTubeId(data.youtubeUrl);

      if (data.youtubeUrl && String(data.youtubeUrl).trim()) {
        need(ytId, 'Please paste a valid YouTube video URL (e.g. https://youtu.be/... or https://www.youtube.com/watch?v=...).');
        videoUrl = `https://www.youtube.com/watch?v=${ytId}`;
        fileName = 'YouTube';
        fileType = 'video/youtube';
      } else {
        need(data.file, 'Please choose a video file from your computer or paste a YouTube unlisted URL.');
        const uploaded = await this.uploadVideoFile(p.id, data.file);
        storagePath = uploaded.storagePath;
        videoUrl = uploaded.videoUrl;
        fileName = data.file.name || 'video.mp4';
        fileSize = data.file.size || 0;
        fileType = data.file.type || 'video/mp4';
      }

      const nextOrder = p.videoIds.length;
      const row = {
        id: uid('v'),
        playlist_id: p.id,
        title,
        description: (data.description || '').trim(),
        duration: (data.duration || '').trim(),
        notes: (data.notes || '').trim(),
        video_url: videoUrl,
        storage_path: storagePath,
        file_name: fileName,
        file_size: fileSize,
        file_type: fileType,
        sort_order: nextOrder,
        uploaded_at: nowISO()
      };
      const saved = unwrap(await sb().from('videos').insert(row).select().single(), 'Could not save video.');
      const mapped = mapVideoRow(saved);
      db.videos.push(mapped);
      rebuildPlaylistVideoIds();
      emit('change', { reason: 'video' });
      return mapped;
    },

    async updateVideo(id, patch) {
      const v = findVideo(id);
      const update = {};
      if ('title' in patch) {
        const title = String(patch.title || '').trim();
        need(title, 'Video title is required.');
        update.title = title;
      }
      const targetPl = patch.playlistId && patch.playlistId !== v.playlistId ? findPlaylist(patch.playlistId).id : v.playlistId;
      if (targetPl !== v.playlistId) {
        update.playlist_id = targetPl;
        update.sort_order = this.listVideos(targetPl).length;
      }
      let oldPath = '';
      if (patch.youtubeUrl && String(patch.youtubeUrl).trim()) {
        const ytId = extractYouTubeId(patch.youtubeUrl);
        need(ytId, 'Please paste a valid YouTube video URL.');
        oldPath = v.storagePath;
        update.storage_path = '';
        update.video_url = `https://www.youtube.com/watch?v=${ytId}`;
        update.file_name = 'YouTube';
        update.file_size = 0;
        update.file_type = 'video/youtube';
        update.uploaded_at = nowISO();
      } else if (patch.file) {
        const uploaded = await this.uploadVideoFile(targetPl, patch.file);
        oldPath = v.storagePath;
        update.storage_path = uploaded.storagePath;
        update.video_url = uploaded.videoUrl;
        update.file_name = patch.file.name || 'video.mp4';
        update.file_size = patch.file.size || 0;
        update.file_type = patch.file.type || 'video/mp4';
        update.uploaded_at = nowISO();
      }
      const saved = unwrap(await sb().from('videos').update(update).eq('id', id).select().single(), 'Could not update video.');
      const mapped = mapVideoRow(saved);
      const idx = db.videos.findIndex(x => x.id === id);
      if (idx >= 0) db.videos[idx] = mapped;
      if (oldPath) this.removeStorageFile(oldPath);
      rebuildPlaylistVideoIds();
      emit('change', { reason: 'video' });
      return mapped;
    },

    async deleteVideo(id) {
      const v = findVideo(id);
      unwrap(await sb().from('videos').delete().eq('id', id), 'Could not delete video.');
      if (v.storagePath) this.removeStorageFile(v.storagePath);
      db.videos = db.videos.filter(x => x.id !== id);
      rebuildPlaylistVideoIds();
      // Remove stale video ID from any user permissions locally + remotely
      const affected = db.users.filter(u => u.permissions.videos.includes(id));
      await Promise.all(affected.map(u => {
        const nextVids = u.permissions.videos.filter(x => x !== id);
        u.permissions.videos = nextVids;
        return sb().from('users').update({ permitted_videos: nextVids }).eq('id', u.id);
      }));
      emit('change', { reason: 'video' });
    },

    async persistPlaylistOrder(playlistId, orderedIds) {
      const client = sb();
      await Promise.all(orderedIds.map((vid, idx) => {
        const item = db.videos.find(v => v.id === vid);
        if (item) item.sortOrder = idx;
        return client.from('videos').update({ sort_order: idx }).eq('id', vid).then(res => unwrap(res, 'Could not reorder videos.'));
      }));
      rebuildPlaylistVideoIds();
      emit('change', { reason: 'video' });
    },

    async moveVideo(id, dir) {
      const v = findVideo(id), p = findPlaylist(v.playlistId);
      const list = p.videoIds.slice();
      const i = list.indexOf(id), j = i + dir;
      if (j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]];
      await this.persistPlaylistOrder(p.id, list);
    },

    async reorderVideo(playlistId, fromIdx, toIdx) {
      const p = findPlaylist(playlistId);
      if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= p.videoIds.length || toIdx >= p.videoIds.length) return;
      const list = p.videoIds.slice();
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      await this.persistPlaylistOrder(p.id, list);
    },

    /* ---------- Users ---------- */
    listUsers(role) { return role ? db.users.filter(u => u.role === role) : db.users; },
    getUser(id) { return db.users.find(u => u.id === id) || null; },
    findUserByLoginId(loginId) {
      const k = String(loginId || '').trim().toLowerCase();
      return db.users.find(u => u.loginId.toLowerCase() === k) || null;
    },
    isLoginIdTaken(loginId, exceptId) {
      const u = this.findUserByLoginId(loginId);
      return !!u && u.id !== exceptId;
    },
    suggestLoginId(name) {
      const base = (String(name || 'student').trim().split(/\s+/)[0] || 'student').toLowerCase().replace(/[^a-z0-9]/g, '') || 'student';
      let id = base.length >= 3 ? base : base + 'gs', n = 1;
      while (this.isLoginIdTaken(id)) id = `${base}${++n}`;
      return id;
    },

    async createUser(data) {
      const loginId = String(data.loginId || '').trim();
      need(LOGIN_RE.test(loginId), 'Login ID must be 3–32 characters: letters, numbers, dot, dash or underscore.');
      need(!this.isLoginIdTaken(loginId), `Login ID "${loginId}" is already taken.`);
      need(String(data.password || '').length >= 6, 'Password must be at least 6 characters.');
      need(String(data.name || '').trim(), 'Student name is required.');
      const salt = makeSalt();
      const pay = Object.assign({ status: 'pending', trxId: '', amount: 0, lastPaymentDate: '', expiry: '' }, data.payment || {});
      const row = {
        id: data.id || uid('u'),
        role: data.role === 'admin' ? 'admin' : 'student',
        login_id: loginId,
        password_hash: hashPassword(data.password, salt),
        salt,
        name: data.name.trim(),
        display_name: (data.displayName || data.name).trim(),
        phone: (data.phone || '').trim(),
        email: (data.email || '').trim(),
        payment_status: pay.status === 'paid' ? 'paid' : 'pending',
        trx_id: cleanTrx(pay.trxId),
        payment_amount: Number(pay.amount) || 0,
        last_payment_date: pay.lastPaymentDate || '',
        expiry: pay.expiry || '',
        permitted_playlists: arr(data.permissions && data.permissions.playlists).filter(pid => this.getPlaylist(pid)),
        permitted_videos: arr(data.permissions && data.permissions.videos).filter(vid => this.getVideo(vid)),
        progress: data.progress || {},
        created_at: nowISO()
      };
      const saved = unwrap(await sb().from('users').insert(row).select().single(), 'Could not create student account.');
      const mapped = mapUserRow(saved);
      db.users.push(mapped);
      emit('change', { reason: 'user' });
      return mapped;
    },

    async updateUser(id, patch) {
      const u = findUser(id);
      const update = {};
      if ('loginId' in patch) {
        const lid = String(patch.loginId || '').trim();
        need(LOGIN_RE.test(lid), 'Login ID must be 3–32 characters: letters, numbers, dot, dash or underscore.');
        need(!this.isLoginIdTaken(lid, id), `Login ID "${lid}" is already taken.`);
        update.login_id = lid;
      }
      if ('name' in patch) {
        need(String(patch.name || '').trim(), 'Name is required.');
        update.name = patch.name.trim();
      }
      if ('displayName' in patch) update.display_name = String(patch.displayName || '').trim() || update.name || u.name;
      if ('phone' in patch) update.phone = String(patch.phone || '').trim();
      if ('email' in patch) update.email = String(patch.email || '').trim();
      if (patch.password) {
        need(String(patch.password).length >= 6, 'Password must be at least 6 characters.');
        const salt = makeSalt();
        update.salt = salt;
        update.password_hash = hashPassword(patch.password, salt);
      }
      if (patch.payment) {
        const merged = Object.assign({}, u.payment, patch.payment);
        update.payment_status = merged.status === 'paid' ? 'paid' : 'pending';
        update.trx_id = cleanTrx(merged.trxId);
        update.payment_amount = Number(merged.amount) || 0;
        update.last_payment_date = merged.lastPaymentDate || '';
        update.expiry = merged.expiry || '';
      }
      if (patch.permissions) {
        if (patch.permissions.playlists) update.permitted_playlists = arr(patch.permissions.playlists).filter(pid => this.getPlaylist(pid));
        if (patch.permissions.videos) update.permitted_videos = arr(patch.permissions.videos).filter(vid => this.getVideo(vid));
      }
      if (patch.progress) update.progress = patch.progress;

      const saved = unwrap(await sb().from('users').update(update).eq('id', id).select().single(), 'Could not update account.');
      const mapped = mapUserRow(saved);
      const idx = db.users.findIndex(x => x.id === id);
      if (idx >= 0) db.users[idx] = mapped;
      emit('change', { reason: 'user' });
      return mapped;
    },

    async deleteUser(id) {
      const u = findUser(id);
      need(!(u.role === 'admin' && db.users.filter(x => x.role === 'admin').length <= 1), 'You cannot delete the last admin account.');
      unwrap(await sb().from('users').delete().eq('id', id), 'Could not delete student.');
      db.users = db.users.filter(x => x.id !== id);
      db.paymentRequests.forEach(r => { if (r.userId === id) r.userId = ''; });
      emit('change', { reason: 'user' });
    },

    verifyPassword(user, password) { return !!user && hashPassword(String(password || ''), user.salt) === user.passwordHash; },

    async touchLogin(id) {
      const u = this.getUser(id);
      if (!u) return;
      const ts = nowISO();
      u.lastLoginAt = ts;
      try { await sb().from('users').update({ last_login_at: ts }).eq('id', id); } catch (e) { /* non-critical */ }
    },

    async toggleProgress(userId, videoId) {
      const u = findUser(userId);
      const next = Object.assign({}, u.progress);
      if (next[videoId]) delete next[videoId]; else next[videoId] = true;
      await this.updateUser(userId, { progress: next });
      return !!next[videoId];
    },

    /* ---------- Permissions ---------- */
    async updatePermissions(userId, perms) {
      return this.updateUser(userId, { permissions: perms });
    },
    async setPlaylistAccess(userId, playlistId, on) {
      const u = findUser(userId); findPlaylist(playlistId);
      const list = u.permissions.playlists.filter(x => x !== playlistId);
      if (on) list.push(playlistId);
      await this.updateUser(userId, { permissions: { playlists: list } });
    },
    async setVideoAccess(userId, videoId, on) {
      const u = findUser(userId); findVideo(videoId);
      const list = u.permissions.videos.filter(x => x !== videoId);
      if (on) list.push(videoId);
      await this.updateUser(userId, { permissions: { videos: list } });
    },
    async setAllAccess(userId, on) {
      findUser(userId);
      await this.updateUser(userId, { permissions: { playlists: on ? db.playlists.map(p => p.id) : [], videos: [] } });
    },

    /* ---------- bKash Payment Requests ---------- */
    listRequests(filter) {
      const all = db.paymentRequests.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      return filter && filter !== 'all' ? all.filter(r => r.status === filter) : all;
    },
    getRequest(id) { return db.paymentRequests.find(r => r.id === id) || null; },
    trxUsage(trxId, exceptRequestId) {
      const t = cleanTrx(trxId);
      if (!t) return [];
      const hits = [];
      db.paymentRequests.forEach(r => { if (r.id !== exceptRequestId && r.status !== 'rejected' && cleanTrx(r.trxId) === t) hits.push({ type: 'request', item: r }); });
      db.users.forEach(u => { if (cleanTrx(u.payment.trxId) === t) hits.push({ type: 'user', item: u }); });
      return hits;
    },

    async createRequest(data) {
      const isTapTap = data.paymentMethod === 'taptap';
      need(String(data.name || '').trim().length >= 2, 'Please enter your full name.');
      if (isTapTap) {
        need(isValidIntlPhone(data.phone), 'Please enter a valid international phone number with country code (e.g. +1 415 555 0199).');
        need(String(data.senderNumber || '').trim().length >= 2, 'Please enter the TapTap Send account name, phone, or email you sent from.');
        need(isValidTapTapRef(data.trxId), 'Please enter a valid TapTap Send transfer reference / ID (4–30 letters or numbers).');
        need(Number(data.amount) > 0, 'Please enter the USD amount you sent.');
      } else {
        need(isValidBDPhone(data.phone), 'Please enter a valid Bangladeshi mobile number (e.g. 01712-345678).');
        need(isValidBDPhone(data.senderNumber), 'Please enter the bKash number you sent the money from.');
        need(isValidTrx(data.trxId), 'TrxID should be 8–20 letters/numbers, exactly as in your bKash SMS.');
        need(Number(data.amount) > 0, 'Please enter the amount you paid.');
      }
      const trxId = cleanTrx(data.trxId);

      // Check duplicate TrxID against fresh DB before inserting
      const dupes = unwrap(await sb().from('bkash_requests').select('id, status').eq('trx_id', trxId).neq('status', 'rejected'), 'Could not verify transaction reference.') || [];
      need(!dupes.length, 'This Transaction / Reference ID has already been submitted. If you think this is a mistake, contact us.');

      const refNum = db.nextRef++;
      const row = {
        id: uid('req'),
        ref: `GS-${refNum}`,
        name: data.name.trim(),
        phone: isTapTap ? String(data.phone || '').trim() : cleanPhone(data.phone),
        email: (data.email || '').trim(),
        sender_number: isTapTap ? ('TapTap: ' + String(data.senderNumber || '').trim().slice(0, 80)) : cleanPhone(data.senderNumber),
        trx_id: trxId,
        amount: isTapTap ? Math.round(Number(data.amount) * 100) : Math.round(Number(data.amount)),
        requested_playlists: arr(data.requestedPlaylists).filter(id => this.getPlaylist(id)),
        message: (data.message || '').trim().slice(0, 500),
        user_id: data.userId || '',
        status: 'new',
        admin_note: '',
        created_at: nowISO()
      };
      const saved = unwrap(await sb().from('bkash_requests').insert(row).select().single(), 'Could not submit payment proof.');
      try { await sb().from('site_settings').update({ next_ref: db.nextRef }).eq('id', 1); } catch (e) { /* non-critical */ }
      const mapped = mapRequestRow(saved);
      db.paymentRequests.unshift(mapped);
      emit('change', { reason: 'request' });
      return mapped;
    },

    async updateRequest(id, patch) {
      const r = this.getRequest(id); need(r, 'Request not found.');
      const update = {};
      if ('status' in patch) {
        update.status = patch.status;
        update.resolved_at = patch.status === 'new' ? null : nowISO();
      }
      if ('adminNote' in patch) update.admin_note = patch.adminNote || '';
      if ('userId' in patch) update.user_id = patch.userId || '';
      const saved = unwrap(await sb().from('bkash_requests').update(update).eq('id', id).select().single(), 'Could not update request.');
      const mapped = mapRequestRow(saved);
      const idx = db.paymentRequests.findIndex(x => x.id === id);
      if (idx >= 0) db.paymentRequests[idx] = mapped;
      emit('change', { reason: 'request' });
      return mapped;
    },

    async deleteRequest(id) {
      unwrap(await sb().from('bkash_requests').delete().eq('id', id), 'Could not delete payment request.');
      db.paymentRequests = db.paymentRequests.filter(r => r.id !== id);
      emit('change', { reason: 'request' });
    },

    async approveRequest(reqId, opts) {
      const r = this.getRequest(reqId); need(r, 'Request not found.');
      const payment = { status: 'paid', trxId: r.trxId, amount: r.amount, lastPaymentDate: todayISO() };
      let user, password = '';
      if (opts.mode === 'new') {
        password = opts.password || generatePassword(10);
        user = await this.createUser({
          loginId: opts.loginId, password, name: r.name, phone: r.phone, email: r.email, payment,
          permissions: { playlists: arr(opts.playlists), videos: [] }
        });
      } else {
        const existing = findUser(opts.userId);
        const playlists = Array.from(new Set(existing.permissions.playlists.concat(arr(opts.playlists))));
        const patch = { payment, permissions: { playlists } };
        if (opts.resetPassword) { password = generatePassword(10); patch.password = password; }
        user = await this.updateUser(existing.id, patch);
      }
      await this.updateRequest(reqId, { status: 'approved', userId: user.id, adminNote: opts.note || r.adminNote || '' });
      return { user, password };
    },

    /* ---------- JSON Export ---------- */
    exportJSON() {
      return JSON.stringify({
        app: 'gitStrum club',
        source: 'supabase',
        exportedAt: nowISO(),
        settings: db.settings,
        playlists: db.playlists,
        videos: db.videos,
        users: db.users,
        paymentRequests: db.paymentRequests
      }, null, 2);
    },

    /* ---------- Convenient Aliases ---------- */
    submitRequest(data) { return this.createRequest(data); },
    getUsers(role) { return this.listUsers(role); },
    saveUser(data) { return data && data.id && this.getUser(data.id) ? this.updateUser(data.id, data) : this.createUser(data); },
    getPlaylists() { return this.listPlaylists(); },
    saveVideo(data) { return data && data.id && this.getVideo(data.id) ? this.updateVideo(data.id, data) : this.createVideo(data); },
    saveSettings(patch) { return this.updateSettings(patch); }
  };

  global.Store = Store;
})(window);
