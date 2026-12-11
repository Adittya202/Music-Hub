/* ==========================================================================
   gitStrum club — js/storage.js
   --------------------------------------------------------------------------
   DATA LAYER:
     1. Metadata (users, the 2 courses gitStrum101 & gitStrum220, lesson list,
        permissions, bKash payment requests, site settings) is stored in
        localStorage under DB_KEY.
     2. Uploaded video files (Blob/File from the admin's computer) are stored
        in browser IndexedDB (VideoDB) so large videos (~1 GB) work smoothly
        without hitting the ~5 MB localStorage limit.
   ========================================================================== */
(function (global) {
  'use strict';

  const DB_KEY = 'gitstrum_club_db_v2';
  const SCHEMA_VERSION = 2;
  const IDB_NAME = 'gitstrum_club_videos_v1';
  const IDB_STORE = 'videos';

  const listeners = new Set();
  let db = null;
  let storageOK = true;

  /* ------------------------------------------------------------------ *
   * IndexedDB wrapper for locally uploaded video files (supports large files)
   * ------------------------------------------------------------------ */
  let idbPromise = null;
  function openVideoDB() {
    if (idbPromise) return idbPromise;
    idbPromise = new Promise((resolve, reject) => {
      if (!global.indexedDB) {
        reject(new Error('Your browser does not support IndexedDB for local video uploads.'));
        return;
      }
      const req = global.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const idb = req.result;
        if (!idb.objectStoreNames.contains(IDB_STORE)) {
          idb.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Could not open local video storage.'));
    });
    return idbPromise;
  }

  const VideoDB = {
    async put(id, file) {
      const idb = await openVideoDB();
      return new Promise((resolve, reject) => {
        const tx = idb.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(file, id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('Could not save video file.'));
        tx.onabort = () => reject(tx.error || new Error('Video upload aborted (insufficient disk space).'));
      });
    },
    async get(id) {
      if (!id) return null;
      const idb = await openVideoDB();
      return new Promise((resolve, reject) => {
        const tx = idb.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error || new Error('Could not read video file.'));
      });
    },
    async remove(id) {
      if (!id) return;
      try {
        const idb = await openVideoDB();
        await new Promise((resolve, reject) => {
          const tx = idb.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).delete(id);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      } catch (e) { console.warn('VideoDB.remove skipped:', e); }
    },
    async clear() {
      try {
        const idb = await openVideoDB();
        await new Promise((resolve, reject) => {
          const tx = idb.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      } catch (e) { console.warn('VideoDB.clear skipped:', e); }
    }
  };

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

  function generatePassword(len) {
    const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const n = len || 10;
    const bytes = (global.crypto && global.crypto.getRandomValues)
      ? global.crypto.getRandomValues(new Uint8Array(n))
      : Array.from({ length: n }, () => Math.floor(Math.random() * 256));
    return Array.from(bytes, b => chars[b % chars.length]).join('');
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
   * Defaults & fixed 2-course seed dataset (gitStrum101 & gitStrum220)
   * ------------------------------------------------------------------ */
  const DEFAULT_SETTINGS = {
    schoolName: 'gitStrum club',
    tagline: 'Guitar lessons from the studio to your bedroom',
    heroTitle: 'Learn guitar under warm studio lights.',
    heroSubtitle: 'Two focused guitar courses — gitStrum101 and gitStrum220 — unlocked for you as soon as your bKash payment is verified.',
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
      text: 'Enrollment open for gitStrum101 & gitStrum220 — pay with bKash and get your gitStrum club login within 24 hours!',
      updatedAt: '2026-12-01T00:00:00.000Z'
    }
  };

  function defaultCourses() {
    return [
      {
        id: 'pl_101',
        title: 'gitStrum101',
        level: 'Beginner',
        cover: 'acoustic',
        featured: true,
        description: 'Foundations of guitar: posture, tuning, open chords, clean fretting and strumming basics.',
        videoIds: []
      },
      {
        id: 'pl_220',
        title: 'gitStrum220',
        level: 'Intermediate',
        cover: 'electric',
        featured: true,
        description: 'Level up your playing: barre chords, smooth transitions, lead scales and fingerpicking.',
        videoIds: []
      }
    ];
  }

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
    const playlists = defaultCourses();
    const videos = [];

    const users = [
      makeUser({
        id: 'u_admin', role: 'admin', loginId: 'admin', password: 'admin123', name: 'gitStrum Admin', displayName: 'Admin',
        payment: { status: 'paid' }
      }),
      makeUser({
        id: 'u_rahim', loginId: 'rahim', password: 'student123', name: 'Rahim Ahmed', displayName: 'Rahim', phone: '01712-345678',
        payment: { status: 'paid', trxId: '9BX7K2LQ1A', amount: 2500, lastPaymentDate: todayISO(-5), validUntil: todayISO(25) },
        permissions: { playlists: ['pl_101'], videos: [] }
      }),
      makeUser({
        id: 'u_nadia', loginId: 'nadia', password: 'student123', name: 'Nadia Islam', displayName: 'Nadia', phone: '01922-334455',
        payment: { status: 'pending', trxId: '8CK3M9PZ7D', amount: 2500, lastPaymentDate: todayISO(-1) },
        permissions: { playlists: ['pl_220'], videos: [] }
      }),
      makeUser({
        id: 'u_tanvir', loginId: 'tanvir', password: 'student123', name: 'Tanvir Hasan', displayName: 'Tanvir', phone: '01555-667788',
        payment: { status: 'paid', trxId: '7DM2Q8RT4B', amount: 2500, lastPaymentDate: todayISO(-40), validUntil: todayISO(-10) },
        permissions: { playlists: ['pl_220'], videos: [] }
      })
    ];

    const paymentRequests = [
      {
        id: 'req_seed1', ref: 'GS-1001', name: 'Sadia Rahman', phone: '01811-223344', email: 'sadia@example.com', senderNumber: '01811-223344',
        trxId: 'AB12CD34EF', amount: 2500, requestedPlaylists: ['pl_101'], message: 'Enrolling for gitStrum101.',
        userId: '', status: 'new', adminNote: '', createdAt: new Date(Date.now() - 3 * 3600e3).toISOString(), resolvedAt: ''
      },
      {
        id: 'req_seed2', ref: 'GS-1002', name: 'Nadia Islam', phone: '01922-334455', email: '', senderNumber: '01922-334455',
        trxId: '8CK3M9PZ7D', amount: 2500, requestedPlaylists: ['pl_220'], message: 'Paid for gitStrum220.',
        userId: 'u_nadia', status: 'new', adminNote: '', createdAt: new Date(Date.now() - 26 * 3600e3).toISOString(), resolvedAt: ''
      }
    ];

    return { version: SCHEMA_VERSION, settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), users, playlists, videos, paymentRequests, nextRef: 1003 };
  }

  /* ------------------------------------------------------------------ *
   * Normalisation: enforces the 2 fixed courses (gitStrum101, gitStrum220)
   * ------------------------------------------------------------------ */
  function normalize(data) {
    if (!data || typeof data !== 'object') throw new Error('Backup file is not a valid gitStrum club JSON document.');
    const settingsIn = data.settings || {};
    const baseCourses = defaultCourses();
    const inPlaylists = arr(data.playlists);

    // Ensure only gitStrum101 (pl_101) and gitStrum220 (pl_220) exist
    const playlists = baseCourses.map(def => {
      const existing = inPlaylists.find(p => p && p.id === def.id);
      return existing ? Object.assign({}, def, existing, { id: def.id, title: def.title, featured: true }) : def;
    });

    const out = {
      version: SCHEMA_VERSION,
      settings: Object.assign({}, DEFAULT_SETTINGS, settingsIn),
      users: arr(data.users).filter(u => u && u.id && u.loginId),
      playlists,
      videos: arr(data.videos).filter(v => v && v.id && (v.playlistId === 'pl_101' || v.playlistId === 'pl_220')),
      paymentRequests: arr(data.paymentRequests).filter(r => r && r.id),
      nextRef: Number(data.nextRef) || 1001
    };
    out.settings.announcement = Object.assign({}, DEFAULT_SETTINGS.announcement, settingsIn.announcement || {});

    const plIds = new Set(out.playlists.map(p => p.id));
    const vidIds = new Set(out.videos.map(v => v.id));

    out.playlists.forEach(p => {
      const own = out.videos.filter(v => v.playlistId === p.id).map(v => v.id);
      p.videoIds = arr(p.videoIds).filter(id => own.includes(id));
      own.forEach(id => { if (!p.videoIds.includes(id)) p.videoIds.push(id); });
    });

    out.users.forEach(u => {
      u.role = u.role === 'admin' ? 'admin' : 'student';
      u.name = u.name || u.loginId;
      u.displayName = u.displayName || u.name;
      u.phone = u.phone || ''; u.email = u.email || '';
      u.payment = Object.assign({ status: 'pending', trxId: '', amount: 0, lastPaymentDate: '', validUntil: '' }, u.payment || {});
      u.permissions = {
        playlists: arr(u.permissions && u.permissions.playlists).filter(id => plIds.has(id)),
        videos: arr(u.permissions && u.permissions.videos).filter(id => vidIds.has(id))
      };
      u.progress = (u.progress && typeof u.progress === 'object') ? u.progress : {};
    });

    out.paymentRequests.forEach(r => {
      r.status = ['new', 'approved', 'rejected'].includes(r.status) ? r.status : 'new';
      r.requestedPlaylists = arr(r.requestedPlaylists).filter(id => plIds.has(id));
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
  function findPlaylist(id) { const p = db.playlists.find(x => x.id === id); need(p, 'Course not found.'); return p; }
  function findVideo(id) { const v = db.videos.find(x => x.id === id); need(v, 'Video not found.'); return v; }

  /* ------------------------------------------------------------------ *
   * Public API
   * ------------------------------------------------------------------ */
  const Store = {
    DB_KEY,
    load,
    uid, todayISO, addDays, generatePassword, sha256,
    cleanPhone, isValidBDPhone, cleanTrx, isValidTrx,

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

    /* ---------- Courses (2 fixed: gitStrum101, gitStrum220) ---------- */
    listPlaylists() { return db.playlists; },
    getPlaylist(id) { return db.playlists.find(p => p.id === id) || null; },

    /* ---------- Videos (local upload only: title + IndexedDB file) ---------- */
    listVideos(playlistId) {
      if (!playlistId) return db.videos;
      const p = this.getPlaylist(playlistId);
      return p ? p.videoIds.map(id => db.videos.find(v => v.id === id)).filter(Boolean) : [];
    },
    getVideo(id) { return db.videos.find(v => v.id === id) || null; },

    /** Upload a local video file to IndexedDB and save the lesson record. */
    async createVideo(data) {
      const p = findPlaylist(data.playlistId);
      const title = String(data.title || '').trim();
      need(title, 'Video title is required.');
      need(data.file, 'Please choose a video file from your computer.');
      const fileId = uid('vf');
      await VideoDB.put(fileId, data.file);
      const v = {
        id: uid('v'),
        playlistId: p.id,
        title,
        fileId,
        fileName: data.file.name || 'video.mp4',
        fileSize: data.file.size || 0,
        fileType: data.file.type || 'video/mp4',
        uploadedAt: nowISO()
      };
      db.videos.push(v);
      p.videoIds.push(v.id);
      commit('video');
      return v;
    },

    /** Update title, course, or replace the uploaded video file. */
    async updateVideo(id, patch) {
      const v = findVideo(id);
      if ('title' in patch) {
        const title = String(patch.title || '').trim();
        need(title, 'Video title is required.');
        v.title = title;
      }
      if (patch.playlistId && patch.playlistId !== v.playlistId) {
        const from = findPlaylist(v.playlistId), to = findPlaylist(patch.playlistId);
        from.videoIds = from.videoIds.filter(x => x !== id);
        to.videoIds.push(id);
        v.playlistId = to.id;
      }
      if (patch.file) {
        const oldFileId = v.fileId;
        const newFileId = uid('vf');
        await VideoDB.put(newFileId, patch.file);
        v.fileId = newFileId;
        v.fileName = patch.file.name || 'video.mp4';
        v.fileSize = patch.file.size || 0;
        v.fileType = patch.file.type || 'video/mp4';
        v.uploadedAt = nowISO();
        if (oldFileId) VideoDB.remove(oldFileId);
      }
      commit('video');
      return v;
    },

    deleteVideo(id) {
      const v = findVideo(id);
      const p = this.getPlaylist(v.playlistId);
      if (p) p.videoIds = p.videoIds.filter(x => x !== id);
      db.videos = db.videos.filter(x => x.id !== id);
      db.users.forEach(u => { u.permissions.videos = u.permissions.videos.filter(x => x !== id); delete u.progress[id]; });
      if (v.fileId) VideoDB.remove(v.fileId);
      commit('video');
    },
    moveVideo(id, dir) {
      const v = findVideo(id), p = findPlaylist(v.playlistId);
      const i = p.videoIds.indexOf(id), j = i + dir;
      if (j < 0 || j >= p.videoIds.length) return;
      [p.videoIds[i], p.videoIds[j]] = [p.videoIds[j], p.videoIds[i]];
      commit('video');
    },
    reorderVideo(playlistId, fromIdx, toIdx) {
      const p = findPlaylist(playlistId);
      if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= p.videoIds.length || toIdx >= p.videoIds.length) return;
      const [moved] = p.videoIds.splice(fromIdx, 1);
      p.videoIds.splice(toIdx, 0, moved);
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

    /* ---------- Permissions ---------- */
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
    resetToSeed() {
      VideoDB.clear();
      db = buildSeed();
      commit('reset');
    }
  };

  global.VideoDB = VideoDB;
  global.Store = Store;
  load();
})(window);
