/* ==========================================================================
   gitStrum club — js/storage.js
   --------------------------------------------------------------------------
   DATA LAYER. The whole app state is ONE JSON document kept in localStorage
   under DB_KEY. Shape:

     {
       version, settings,
       users:           [{ id, role:'admin'|'student', loginId, passwordHash, salt,
                           name, displayName, phone, email,
                           payment:{ status:'pending'|'paid'|'expired', trxId, amount,
                                     lastPaymentDate, validUntil },
                           permissions:{ playlists:[playlistId], videos:[videoId] },
                           progress:{ [videoId]: true }, createdAt, lastLoginAt }],
       playlists:       [{ id, title, description, level, cover, featured, videoIds:[...] }],
       videos:          [{ id, playlistId, title, description, duration, notes, url }],
       paymentRequests: [{ id, ref, name, phone, email, senderNumber, trxId, amount,
                           requestedPlaylists:[], message, userId, status:'new'|'approved'|'rejected',
                           adminNote, createdAt, resolvedAt }]
     }

   IMPORTANT — videos are stored as URLs/paths only (./videos/x.mp4, CDN links,
   YouTube/Vimeo/Drive links). Raw video files are NEVER put in localStorage
   (browsers cap it at ~5 MB; lesson files can be ~1 GB).

   Other modules must only change data through the Store.* methods so every
   change is persisted and broadcast (Store.on) to re-render views.
   ========================================================================== */
(function (global) {
  'use strict';

  const DB_KEY = 'gitstrum_club_db_v1';
  const SCHEMA_VERSION = 1;
  const listeners = new Set();
  let db = null;
  let storageOK = true;

  /* ------------------------------------------------------------------ *
   * Small utilities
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

  /** Local calendar date as YYYY-MM-DD (not UTC, so Dhaka evenings are correct). */
  function todayISO(offsetDays) {
    const d = new Date();
    if (offsetDays) d.setDate(d.getDate() + offsetDays);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }
  function addDays(isoDate, days) {
    const base = isoDate ? new Date(isoDate + 'T00:00:00') : new Date();
    base.setDate(base.getDate() + Number(days || 0));
    return new Date(base.getTime() - base.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  /** Random human-friendly password (no look-alike characters). */
  function generatePassword(len) {
    const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const n = len || 10;
    const bytes = (global.crypto && global.crypto.getRandomValues) ? global.crypto.getRandomValues(new Uint8Array(n)) : Array.from({ length: n }, () => Math.floor(Math.random() * 256));
    return Array.from(bytes, b => chars[b % chars.length]).join('');
  }

  /* ------------------------------------------------------------------ *
   * SHA-256 (synchronous, dependency-free) for salted password hashes.
   * NOTE: hashing in the browser keeps plain-text passwords out of the
   * stored JSON / backups; it is not a substitute for a real server.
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
   * Defaults & seed dataset
   * ------------------------------------------------------------------ */
  const DEFAULT_SETTINGS = {
    schoolName: 'gitStrum club',
    tagline: 'Guitar lessons from the studio to your bedroom',
    heroTitle: 'Learn guitar under warm studio lights.',
    heroSubtitle: 'Step-by-step video playlists — Acoustic Foundations, Chords & Strumming, Lead & Fingerpicking — unlocked for you as soon as your bKash payment is verified.',
    bkashNumber: '01700-000000',
    bkashAccountType: 'Personal',
    courseFee: 2500,
    accessDays: 30,
    paymentNote: 'Use "Send Money" and write your full name in the Reference field.',
    contactPhone: '01700-000000',
    contactEmail: 'hello@gitstrum.club',
    announcement: {
      enabled: true,
      popup: false,
      text: 'New evening batch starts soon — pay with bKash and get your gitStrum club login within 24 hours!',
      updatedAt: '2026-12-01T00:00:00.000Z'
    }
  };

  // Public sample MP4s (stand-ins for your real lesson files). Replace with
  // ./videos/... paths or your CDN / object-storage URLs from the admin panel.
  const SAMPLE = 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/';

  function makeUser(o) {
    const salt = makeSalt();
    return {
      id: o.id || uid('u'),
      role: o.role || 'student',
      loginId: o.loginId,
      salt,
      passwordHash: hashPassword(o.password, salt),
      name: o.name || o.loginId,
      displayName: o.displayName || o.name || o.loginId,
      phone: o.phone || '',
      email: o.email || '',
      payment: Object.assign({ status: 'pending', trxId: '', amount: 0, lastPaymentDate: '', validUntil: '' }, o.payment || {}),
      permissions: { playlists: arr(o.permissions && o.permissions.playlists), videos: arr(o.permissions && o.permissions.videos) },
      progress: o.progress || {},
      createdAt: o.createdAt || nowISO(),
      lastLoginAt: ''
    };
  }

  function buildSeed() {
    const playlists = [
      { id: 'pl_acoustic', title: 'Acoustic Foundations', level: 'Beginner', cover: 'acoustic', featured: true,
        description: 'Posture, tuning, your first open chords and clean fretting — the base every guitarist needs.' },
      { id: 'pl_chords', title: 'Chords & Strumming', level: 'Beginner – Intermediate', cover: 'mic', featured: true,
        description: 'Lock in rhythm: strumming patterns, smooth chord changes and barre chords used in real songs.' },
      { id: 'pl_lead', title: 'Lead & Fingerpicking', level: 'Intermediate', cover: 'electric', featured: true,
        description: 'Pentatonic soloing, bends and vibrato, plus Travis picking and fingerstyle arrangements.' }
    ];
    const v = (id, playlistId, title, duration, file, description, notes) => ({ id, playlistId, title, duration, url: SAMPLE + file, description, notes: notes || '' });
    const videos = [
      v('v_ac_1', 'pl_acoustic', 'Meet your guitar: parts & posture', '08:45', 'ForBiggerBlazes.mp4', 'Names of every part of the guitar, how to sit, and how to hold the pick.', 'Practise sitting posture for 5 minutes before every session.'),
      v('v_ac_2', 'pl_acoustic', 'Tuning by ear & with a tuner', '10:20', 'ForBiggerEscapes.mp4', 'Standard tuning E A D G B E using a clip-on tuner, an app, and the 5th-fret method.'),
      v('v_ac_3', 'pl_acoustic', 'Your first three open chords', '14:05', 'ForBiggerFun.mp4', 'Em, G and D — finger placement, checking each string rings clearly.', 'Goal: switch Em → G in under 2 seconds.'),
      v('v_ac_4', 'pl_acoustic', 'Clean fretting & finger independence', '12:30', 'ForBiggerJoyrides.mp4', 'The 1-2-3-4 spider exercise and how to avoid buzzing notes.'),
      v('v_ch_1', 'pl_chords', 'Down-up strumming in 4/4', '11:10', 'ForBiggerMeltdowns.mp4', 'Keep your hand moving like a pendulum; accent beats 2 and 4.', 'Use a metronome at 70 BPM.'),
      v('v_ch_2', 'pl_chords', 'Smooth changes: G – C – D – Em', '13:40', 'SubaruOutbackOnStreetAndDirt.mp4', 'Anchor fingers and pivot shapes to change chords without stopping the strum.'),
      v('v_ch_3', 'pl_chords', 'Barre chords without the pain', '16:25', 'VolkswagenGTIReview.mp4', 'F and Bm shapes, thumb position and building strength gradually.'),
      v('v_ch_4', 'pl_chords', 'Rhythm patterns: pop, folk & reggae', '15:00', 'WeAreGoingOnBullrun.mp4', 'Three go-to patterns and how to mute strings for percussive feel.'),
      v('v_ld_1', 'pl_lead', 'Pentatonic box 1 & alternate picking', '17:30', 'WhatCarCanYouGetForAGrand.mp4', 'The A minor pentatonic shape, picking direction and first licks.'),
      v('v_ld_2', 'pl_lead', 'Bends, slides & vibrato', '14:50', 'ElephantsDream.mp4', 'Pitch-accurate half and full bends, expressive vibrato and slides.'),
      v('v_ld_3', 'pl_lead', 'Travis picking basics', '12:15', 'TearsOfSteel.mp4', 'Alternating bass with the thumb while fingers pick melody notes.'),
      v('v_ld_4', 'pl_lead', 'Fingerstyle piece: "Studio Lights"', '19:05', 'Sintel.mp4', 'A complete fingerstyle arrangement combining everything in this playlist.', 'Learn in 4-bar sections, then join them.')
    ];
    playlists.forEach(p => { p.videoIds = videos.filter(x => x.playlistId === p.id).map(x => x.id); });

    const users = [
      makeUser({ id: 'u_admin', role: 'admin', loginId: 'admin', password: 'admin123', name: 'gitStrum Admin', displayName: 'Admin',
        payment: { status: 'paid' } }),
      makeUser({ id: 'u_rahim', loginId: 'rahim', password: 'student123', name: 'Rahim Ahmed', displayName: 'Rahim', phone: '01712-345678',
        payment: { status: 'paid', trxId: '9BX7K2LQ1A', amount: 2500, lastPaymentDate: todayISO(-5), validUntil: todayISO(25) },
        permissions: { playlists: ['pl_acoustic'], videos: ['v_ch_1'] }, progress: { v_ac_1: true } }),
      makeUser({ id: 'u_nadia', loginId: 'nadia', password: 'student123', name: 'Nadia Islam', displayName: 'Nadia', phone: '01922-334455',
        payment: { status: 'pending', trxId: '8CK3M9PZ7D', amount: 2500, lastPaymentDate: todayISO(-1) },
        permissions: { playlists: ['pl_chords'], videos: [] } }),
      makeUser({ id: 'u_tanvir', loginId: 'tanvir', password: 'student123', name: 'Tanvir Hasan', displayName: 'Tanvir', phone: '01555-667788',
        payment: { status: 'paid', trxId: '7DM2Q8RT4B', amount: 2500, lastPaymentDate: todayISO(-40), validUntil: todayISO(-10) },
        permissions: { playlists: ['pl_lead'], videos: [] } })
    ];

    const paymentRequests = [
      { id: 'req_seed1', ref: 'GS-1001', name: 'Sadia Rahman', phone: '01811-223344', email: 'sadia@example.com', senderNumber: '01811-223344',
        trxId: 'AB12CD34EF', amount: 2500, requestedPlaylists: ['pl_acoustic', 'pl_chords'], message: 'Please add me to the evening batch.',
        userId: '', status: 'new', adminNote: '', createdAt: new Date(Date.now() - 3 * 3600e3).toISOString(), resolvedAt: '' },
      { id: 'req_seed2', ref: 'GS-1002', name: 'Nadia Islam', phone: '01922-334455', email: '', senderNumber: '01922-334455',
        trxId: '8CK3M9PZ7D', amount: 2500, requestedPlaylists: ['pl_chords'], message: 'Paid for Chords & Strumming.',
        userId: 'u_nadia', status: 'new', adminNote: '', createdAt: new Date(Date.now() - 26 * 3600e3).toISOString(), resolvedAt: '' }
    ];

    return { version: SCHEMA_VERSION, settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), users, playlists, videos, paymentRequests, nextRef: 1003 };
  }

  /* ------------------------------------------------------------------ *
   * Normalisation: repairs/upgrades any loaded or imported document so the
   * rest of the app can trust its shape.
   * ------------------------------------------------------------------ */
  function normalize(data) {
    if (!data || typeof data !== 'object') throw new Error('Backup file is not a valid gitStrum club JSON document.');
    const settingsIn = data.settings || {};
    const out = {
      version: SCHEMA_VERSION,
      settings: Object.assign({}, DEFAULT_SETTINGS, settingsIn),
      users: arr(data.users).filter(u => u && u.id && u.loginId),
      playlists: arr(data.playlists).filter(p => p && p.id),
      videos: arr(data.videos).filter(v => v && v.id),
      paymentRequests: arr(data.paymentRequests).filter(r => r && r.id),
      nextRef: Number(data.nextRef) || 1001
    };
    out.settings.announcement = Object.assign({}, DEFAULT_SETTINGS.announcement, settingsIn.announcement || {});
    out.users.forEach(u => {
      u.role = u.role === 'admin' ? 'admin' : 'student';
      u.name = u.name || u.loginId;
      u.displayName = u.displayName || u.name;
      u.phone = u.phone || ''; u.email = u.email || '';
      u.payment = Object.assign({ status: 'pending', trxId: '', amount: 0, lastPaymentDate: '', validUntil: '' }, u.payment || {});
      u.permissions = { playlists: arr(u.permissions && u.permissions.playlists), videos: arr(u.permissions && u.permissions.videos) };
      u.progress = (u.progress && typeof u.progress === 'object') ? u.progress : {};
    });
    const plIds = new Set(out.playlists.map(p => p.id));
    out.videos = out.videos.filter(v => plIds.has(v.playlistId));
    out.playlists.forEach(p => {
      p.title = p.title || 'Untitled playlist';
      p.cover = ['acoustic', 'electric', 'mic'].includes(p.cover) ? p.cover : 'acoustic';
      p.featured = !!p.featured;
      const own = out.videos.filter(v => v.playlistId === p.id).map(v => v.id);
      p.videoIds = arr(p.videoIds).filter(id => own.includes(id));
      own.forEach(id => { if (!p.videoIds.includes(id)) p.videoIds.push(id); });
    });
    out.paymentRequests.forEach(r => {
      r.status = ['new', 'approved', 'rejected'].includes(r.status) ? r.status : 'new';
      r.requestedPlaylists = arr(r.requestedPlaylists);
    });
    return out;
  }

  /* ------------------------------------------------------------------ *
   * Persistence + change events
   * ------------------------------------------------------------------ */
  function emit(type, detail) { listeners.forEach(fn => { try { fn(type, detail); } catch (e) { console.error(e); } }); }

  function persist() {
    if (!storageOK) return false;
    try {
      localStorage.setItem(DB_KEY, JSON.stringify(db));
      return true;
    } catch (err) {
      console.error('gitStrum club: could not save to localStorage', err);
      emit('error', { message: 'Could not save data (browser storage full or blocked). Export a backup now.', err });
      return false;
    }
  }
  function commit(reason) { persist(); emit('change', { reason }); }

  function load() {
    try {
      const raw = localStorage.getItem(DB_KEY);
      if (raw) { db = normalize(JSON.parse(raw)); return db; }
    } catch (err) {
      if (err && err.name === 'SecurityError') storageOK = false;
      console.warn('gitStrum club: starting from seed data —', err);
    }
    db = buildSeed();
    persist();
    return db;
  }

  // Keep multiple tabs in sync (e.g. admin tab + student tab): when another tab
  // writes, reload and notify views so permission changes appear immediately.
  global.addEventListener('storage', e => {
    if (e.key !== DB_KEY) return;
    try { db = e.newValue ? normalize(JSON.parse(e.newValue)) : buildSeed(); } catch (err) { return; }
    emit('change', { reason: 'remote', remote: true });
  });

  /* ------------------------------------------------------------------ *
   * Validation helpers
   * ------------------------------------------------------------------ */
  const LOGIN_RE = /^[a-zA-Z0-9._-]{3,32}$/;
  function cleanPhone(p) { return String(p || '').replace(/[\s-]/g, ''); }
  function isValidBDPhone(p) { return /^(?:\+?88)?01[3-9]\d{8}$/.test(cleanPhone(p)); }
  function cleanTrx(t) { return String(t || '').trim().toUpperCase().replace(/\s+/g, ''); }
  function isValidTrx(t) { return /^[A-Z0-9]{8,20}$/.test(cleanTrx(t)); }

  function need(cond, message) { if (!cond) throw new Error(message); }
  function findUser(id) { const u = db.users.find(x => x.id === id); need(u, 'Student account not found.'); return u; }
  function findPlaylist(id) { const p = db.playlists.find(x => x.id === id); need(p, 'Playlist not found.'); return p; }
  function findVideo(id) { const v = db.videos.find(x => x.id === id); need(v, 'Lesson not found.'); return v; }

  /* ------------------------------------------------------------------ *
   * Public API
   * ------------------------------------------------------------------ */
  const Store = {
    DB_KEY,
    load,
    uid, todayISO, addDays, generatePassword, sha256,
    cleanPhone, isValidBDPhone, cleanTrx, isValidTrx,

    /** Subscribe to 'change' / 'error' events. Returns an unsubscribe fn. */
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    isPersistent() { return storageOK; },
    byteSize() { try { return new Blob([localStorage.getItem(DB_KEY) || '']).size; } catch (e) { return 0; } },

    /* ---------- Settings ---------- */
    getSettings() { return db.settings; },
    updateSettings(patch) {
      const s = db.settings;
      const next = Object.assign({}, s, patch);
      next.schoolName = String(next.schoolName || '').trim() || DEFAULT_SETTINGS.schoolName;
      next.courseFee = Math.max(0, Number(next.courseFee) || 0);
      next.accessDays = Math.max(1, Math.round(Number(next.accessDays) || DEFAULT_SETTINGS.accessDays));
      if (patch.announcement) {
        next.announcement = Object.assign({}, s.announcement, patch.announcement);
        if (patch.announcement.text !== s.announcement.text || patch.announcement.enabled !== s.announcement.enabled) next.announcement.updatedAt = nowISO();
      }
      db.settings = next;
      commit('settings');
    },

    /* ---------- Playlists ---------- */
    listPlaylists() { return db.playlists; },
    getPlaylist(id) { return db.playlists.find(p => p.id === id) || null; },
    createPlaylist(data) {
      need(String(data.title || '').trim(), 'Playlist title is required.');
      const p = { id: uid('pl'), title: data.title.trim(), description: (data.description || '').trim(), level: data.level || 'Beginner',
        cover: data.cover || 'acoustic', featured: !!data.featured, videoIds: [] };
      db.playlists.push(p); commit('playlist');
      return p;
    },
    updatePlaylist(id, patch) {
      const p = findPlaylist(id);
      if ('title' in patch) need(String(patch.title || '').trim(), 'Playlist title is required.');
      ['title', 'description', 'level', 'cover'].forEach(k => { if (k in patch) p[k] = String(patch[k] || '').trim(); });
      if ('featured' in patch) p.featured = !!patch.featured;
      commit('playlist'); return p;
    },
    deletePlaylist(id) {
      const p = findPlaylist(id);
      const vids = new Set(p.videoIds);
      db.videos = db.videos.filter(v => v.playlistId !== id);
      db.playlists = db.playlists.filter(x => x.id !== id);
      db.users.forEach(u => {
        u.permissions.playlists = u.permissions.playlists.filter(x => x !== id);
        u.permissions.videos = u.permissions.videos.filter(x => !vids.has(x));
      });
      commit('playlist');
    },
    movePlaylist(id, dir) {
      const i = db.playlists.findIndex(p => p.id === id), j = i + dir;
      if (i < 0 || j < 0 || j >= db.playlists.length) return;
      [db.playlists[i], db.playlists[j]] = [db.playlists[j], db.playlists[i]];
      commit('playlist');
    },

    /* ---------- Videos (lessons) ---------- */
    listVideos(playlistId) {
      if (!playlistId) return db.videos;
      const p = this.getPlaylist(playlistId);
      return p ? p.videoIds.map(id => db.videos.find(v => v.id === id)).filter(Boolean) : [];
    },
    getVideo(id) { return db.videos.find(v => v.id === id) || null; },
    createVideo(data) {
      const p = findPlaylist(data.playlistId);
      need(String(data.title || '').trim(), 'Lesson title is required.');
      need(String(data.url || '').trim(), 'A video URL or path is required.');
      const v = { id: uid('v'), playlistId: p.id, title: data.title.trim(), description: (data.description || '').trim(),
        duration: (data.duration || '').trim(), notes: (data.notes || '').trim(), url: data.url.trim() };
      db.videos.push(v); p.videoIds.push(v.id); commit('video');
      return v;
    },
    updateVideo(id, patch) {
      const v = findVideo(id);
      if ('title' in patch) need(String(patch.title || '').trim(), 'Lesson title is required.');
      if ('url' in patch) need(String(patch.url || '').trim(), 'A video URL or path is required.');
      if (patch.playlistId && patch.playlistId !== v.playlistId) {
        const from = findPlaylist(v.playlistId), to = findPlaylist(patch.playlistId);
        from.videoIds = from.videoIds.filter(x => x !== id);
        to.videoIds.push(id);
        v.playlistId = to.id;
      }
      ['title', 'description', 'duration', 'notes', 'url'].forEach(k => { if (k in patch) v[k] = String(patch[k] || '').trim(); });
      commit('video'); return v;
    },
    deleteVideo(id) {
      const v = findVideo(id);
      const p = this.getPlaylist(v.playlistId);
      if (p) p.videoIds = p.videoIds.filter(x => x !== id);
      db.videos = db.videos.filter(x => x.id !== id);
      db.users.forEach(u => { u.permissions.videos = u.permissions.videos.filter(x => x !== id); delete u.progress[id]; });
      commit('video');
    },
    moveVideo(id, dir) {
      const v = findVideo(id), p = findPlaylist(v.playlistId);
      const i = p.videoIds.indexOf(id), j = i + dir;
      if (j < 0 || j >= p.videoIds.length) return;
      [p.videoIds[i], p.videoIds[j]] = [p.videoIds[j], p.videoIds[i]];
      commit('video');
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
    /** Suggest a free Login ID from a person's name, e.g. "Sadia Rahman" -> "sadia", "sadia2"... */
    suggestLoginId(name) {
      const base = (String(name || 'student').trim().split(/\s+/)[0] || 'student').toLowerCase().replace(/[^a-z0-9]/g, '') || 'student';
      let id = base.length >= 3 ? base : base + 'gs', n = 1;
      while (this.isLoginIdTaken(id)) id = `${base}${++n}`;
      return id;
    },
    createUser(data) {
      const loginId = String(data.loginId || '').trim();
      need(LOGIN_RE.test(loginId), 'Login ID must be 3–32 characters: letters, numbers, dot, dash or underscore.');
      need(!this.isLoginIdTaken(loginId), `Login ID "${loginId}" is already taken.`);
      need(String(data.password || '').length >= 6, 'Password must be at least 6 characters.');
      need(String(data.name || '').trim(), 'Student name is required.');
      const u = makeUser(Object.assign({}, data, { loginId, name: data.name.trim() }));
      if (u.payment.trxId) u.payment.trxId = cleanTrx(u.payment.trxId);
      db.users.push(u); commit('user');
      return u;
    },
    updateUser(id, patch) {
      const u = findUser(id);
      if ('loginId' in patch) {
        const lid = String(patch.loginId || '').trim();
        need(LOGIN_RE.test(lid), 'Login ID must be 3–32 characters: letters, numbers, dot, dash or underscore.');
        need(!this.isLoginIdTaken(lid, id), `Login ID "${lid}" is already taken.`);
        u.loginId = lid;
      }
      if ('name' in patch) { need(String(patch.name || '').trim(), 'Name is required.'); u.name = patch.name.trim(); }
      ['displayName', 'phone', 'email'].forEach(k => { if (k in patch) u[k] = String(patch[k] || '').trim(); });
      if (!u.displayName) u.displayName = u.name;
      if (patch.password) {
        need(String(patch.password).length >= 6, 'Password must be at least 6 characters.');
        u.salt = makeSalt(); u.passwordHash = hashPassword(patch.password, u.salt);
      }
      if (patch.payment) {
        Object.assign(u.payment, patch.payment);
        u.payment.trxId = cleanTrx(u.payment.trxId);
        u.payment.amount = Number(u.payment.amount) || 0;
      }
      if (patch.permissions) {
        if (patch.permissions.playlists) u.permissions.playlists = arr(patch.permissions.playlists).filter(pid => this.getPlaylist(pid));
        if (patch.permissions.videos) u.permissions.videos = arr(patch.permissions.videos).filter(vid => this.getVideo(vid));
      }
      commit('user'); return u;
    },
    deleteUser(id) {
      const u = findUser(id);
      need(!(u.role === 'admin' && db.users.filter(x => x.role === 'admin').length <= 1), 'You cannot delete the last admin account.');
      db.users = db.users.filter(x => x.id !== id);
      db.paymentRequests.forEach(r => { if (r.userId === id) r.userId = ''; });
      commit('user');
    },
    verifyPassword(user, password) { return !!user && hashPassword(String(password || ''), user.salt) === user.passwordHash; },
    touchLogin(id) { const u = this.getUser(id); if (u) { u.lastLoginAt = nowISO(); commit('login'); } },
    toggleProgress(userId, videoId) {
      const u = findUser(userId);
      if (u.progress[videoId]) delete u.progress[videoId]; else u.progress[videoId] = true;
      commit('progress');
      return !!u.progress[videoId];
    },

    /* ---------- Permissions (take effect immediately via change event) ---------- */
    setPlaylistAccess(userId, playlistId, on) {
      const u = findUser(userId); findPlaylist(playlistId);
      const list = u.permissions.playlists.filter(x => x !== playlistId);
      if (on) list.push(playlistId);
      u.permissions.playlists = list;
      commit('permission');
    },
    setVideoAccess(userId, videoId, on) {
      const u = findUser(userId); findVideo(videoId);
      const list = u.permissions.videos.filter(x => x !== videoId);
      if (on) list.push(videoId);
      u.permissions.videos = list;
      commit('permission');
    },
    setAllAccess(userId, on) {
      const u = findUser(userId);
      u.permissions.playlists = on ? db.playlists.map(p => p.id) : [];
      u.permissions.videos = [];
      commit('permission');
    },

    /* ---------- bKash payment requests ---------- */
    listRequests(status) { const all = db.paymentRequests.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)); return status && status !== 'all' ? all.filter(r => r.status === status) : all; },
    getRequest(id) { return db.paymentRequests.find(r => r.id === id) || null; },
    /** Returns where else a TrxID has been used (other requests / user payments). */
    trxUsage(trxId, exceptRequestId) {
      const t = cleanTrx(trxId);
      if (!t) return [];
      const hits = [];
      db.paymentRequests.forEach(r => { if (r.id !== exceptRequestId && r.status !== 'rejected' && cleanTrx(r.trxId) === t) hits.push({ type: 'request', item: r }); });
      db.users.forEach(u => { if (cleanTrx(u.payment.trxId) === t) hits.push({ type: 'user', item: u }); });
      return hits;
    },
    createRequest(data) {
      need(String(data.name || '').trim().length >= 2, 'Please enter your full name.');
      need(isValidBDPhone(data.phone), 'Please enter a valid Bangladeshi mobile number (e.g. 01712-345678).');
      need(isValidBDPhone(data.senderNumber), 'Please enter the bKash number you sent the money from.');
      need(isValidTrx(data.trxId), 'TrxID should be 8–20 letters/numbers, exactly as in your bKash SMS.');
      need(Number(data.amount) > 0, 'Please enter the amount you paid.');
      const trxId = cleanTrx(data.trxId);
      const dupe = this.trxUsage(trxId).filter(h => !(h.type === 'user' && h.item.id === data.userId));
      need(!dupe.length, 'This TrxID has already been submitted. If you think this is a mistake, contact us.');
      const r = {
        id: uid('req'), ref: `GS-${db.nextRef++}`,
        name: data.name.trim(), phone: cleanPhone(data.phone), email: (data.email || '').trim(), senderNumber: cleanPhone(data.senderNumber),
        trxId, amount: Number(data.amount), requestedPlaylists: arr(data.requestedPlaylists).filter(id => this.getPlaylist(id)),
        message: (data.message || '').trim().slice(0, 500), userId: data.userId || '',
        status: 'new', adminNote: '', createdAt: nowISO(), resolvedAt: ''
      };
      db.paymentRequests.push(r); commit('request');
      return r;
    },
    updateRequest(id, patch) {
      const r = this.getRequest(id); need(r, 'Request not found.');
      Object.assign(r, patch);
      if (patch.status && patch.status !== 'new') r.resolvedAt = nowISO();
      if (patch.status === 'new') r.resolvedAt = '';
      commit('request'); return r;
    },
    deleteRequest(id) { db.paymentRequests = db.paymentRequests.filter(r => r.id !== id); commit('request'); },

    /**
     * Approve a bKash request in one atomic step:
     *  - mode 'new': create a student account with the given Login ID/password
     *  - mode 'existing': update the linked student
     * Then mark payment Paid (TrxID, amount, date, valid-until) and grant playlists.
     * Returns { user, password } (password only for new accounts / resets).
     */
    approveRequest(reqId, opts) {
      const r = this.getRequest(reqId); need(r, 'Request not found.');
      const payment = { status: 'paid', trxId: r.trxId, amount: r.amount, lastPaymentDate: todayISO(), validUntil: opts.validUntil || addDays(todayISO(), db.settings.accessDays) };
      let user, password = '';
      if (opts.mode === 'new') {
        password = opts.password || generatePassword(10);
        user = this.createUser({ loginId: opts.loginId, password, name: r.name, phone: r.phone, email: r.email, payment,
          permissions: { playlists: arr(opts.playlists), videos: [] } });
      } else {
        user = findUser(opts.userId);
        const playlists = Array.from(new Set(user.permissions.playlists.concat(arr(opts.playlists))));
        Object.assign(user.payment, payment);
        user.permissions.playlists = playlists.filter(pid => this.getPlaylist(pid));
        if (opts.resetPassword) { password = generatePassword(10); user.salt = makeSalt(); user.passwordHash = hashPassword(password, user.salt); }
      }
      r.status = 'approved'; r.userId = user.id; r.resolvedAt = nowISO(); r.adminNote = opts.note || r.adminNote || '';
      commit('approve');
      return { user, password };
    },

    /* ---------- Backup / restore ---------- */
    exportJSON() {
      return JSON.stringify(Object.assign({ app: 'gitStrum club', exportedAt: nowISO() }, db), null, 2);
    },
    importJSON(text) {
      let parsed;
      try { parsed = JSON.parse(text); } catch (e) { throw new Error('That file is not valid JSON.'); }
      const next = normalize(parsed);
      need(next.users.some(u => u.role === 'admin'), 'Backup must contain at least one admin account.');
      db = next; commit('import');
      return { users: db.users.length, playlists: db.playlists.length, videos: db.videos.length, requests: db.paymentRequests.length };
    },
    resetToSeed() { db = buildSeed(); commit('reset'); }
  };

  global.Store = Store;
  load();
})(window);
