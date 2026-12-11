/* ==========================================================================
   gitStrum club — js/auth.js
   --------------------------------------------------------------------------
   AUTHENTICATION + PERMISSIONS:
     - Uses localStorage ONLY for the active browser login session token
       (`gitstrum_session`), so refreshing keeps the student/admin logged in.
     - Refreshes user records from Supabase on login so accounts newly
       approved on another device can sign in immediately.
     - Single source of truth for course & video permissions.
   ========================================================================== */
(function (global) {
  'use strict';

  const SESSION_KEY = 'gitstrum_session';
  const MAX_ATTEMPTS = 5;
  const LOCK_MS = 30 * 1000;
  let failedAttempts = 0;
  let lockedUntil = 0;

  function readSession() {
    try {
      return JSON.parse(localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY) || 'null');
    } catch (e) { return null; }
  }
  function writeSession(data, remember) {
    clearSession();
    try {
      // Default to localStorage (`gitstrum_session`) so page reloads keep session;
      // fall back to sessionStorage if localStorage is blocked.
      (remember === false ? sessionStorage : localStorage).setItem(SESSION_KEY, JSON.stringify(data));
    } catch (e) {
      try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(data)); } catch (_) { /* ignore */ }
    }
  }
  function clearSession() {
    try { localStorage.removeItem(SESSION_KEY); sessionStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
  }

  const Auth = {
    SESSION_KEY,

    /** Async login against Supabase user records. Returns { ok, user } or { ok:false, error }. */
    async login(loginId, password, remember) {
      if (Date.now() < lockedUntil) {
        return { ok: false, error: `Too many failed attempts. Try again in ${Math.ceil((lockedUntil - Date.now()) / 1000)} seconds.` };
      }
      try {
        await Store.refreshUsers();
      } catch (err) {
        return { ok: false, error: err.message || 'Could not reach Supabase to verify login.' };
      }
      const user = Store.findUserByLoginId(loginId);
      if (!user || !Store.verifyPassword(user, password)) {
        failedAttempts++;
        if (failedAttempts >= MAX_ATTEMPTS) { lockedUntil = Date.now() + LOCK_MS; failedAttempts = 0; }
        return { ok: false, error: 'Incorrect Login ID or password.' };
      }
      failedAttempts = 0;
      writeSession({ userId: user.id, role: user.role, at: Date.now() }, remember !== false);
      Store.touchLogin(user.id);
      return { ok: true, user };
    },

    logout() { clearSession(); },

    /** Current user from synchronized Store cache, or null. */
    currentUser() {
      const s = readSession();
      if (!s || !s.userId) return null;
      const st = Store.getStatus();
      const u = Store.getUser(s.userId);
      if (!u) {
        // Only clear session if Supabase has finished loading and user truly doesn't exist
        if (st.ready) clearSession();
        return null;
      }
      return u;
    },
    isAdmin(u) { u = u || this.currentUser(); return !!u && u.role === 'admin'; },

    /* ---------------- Payment (lifetime access once paid) ---------------- */
    paymentStatus(user) {
      if (!user) return 'pending';
      if (user.role === 'admin') return 'paid';
      const p = user.payment || {};
      return p.status === 'paid' ? 'paid' : 'pending';
    },
    isPaymentActive(user) { return this.paymentStatus(user) === 'paid'; },

    /* ---------------- Grants ---------------- */
    hasPlaylistGrant(user, playlistId) { return !!user && user.permissions.playlists.includes(playlistId); },
    hasVideoGrant(user, video) {
      if (!user || !video) return false;
      return user.permissions.playlists.includes(video.playlistId) || user.permissions.videos.includes(video.id);
    },

    /* ---------------- Final access checks ---------------- */
    canAccessVideo(user, video) {
      if (!user || !video) return false;
      if (user.role === 'admin') return true;
      return this.isPaymentActive(user) && this.hasVideoGrant(user, video);
    },
    canAccessPlaylist(user, playlist) {
      if (!user || !playlist) return false;
      if (user.role === 'admin') return true;
      return this.isPaymentActive(user) && this.hasPlaylistGrant(user, playlist.id);
    },
    accessibleVideos(user, playlist) {
      return Store.listVideos(playlist.id).filter(v => this.canAccessVideo(user, v));
    },

    playlistAccess(user, playlist) {
      const videos = Store.listVideos(playlist.id);
      const total = videos.length;
      const granted = user ? videos.filter(v => this.hasVideoGrant(user, v)).length : 0;
      const fullGrant = this.hasPlaylistGrant(user, playlist.id);
      const unlocked = user ? videos.filter(v => this.canAccessVideo(user, v)).length : 0;
      let state = 'locked';
      if (user && user.role === 'admin') state = 'full';
      else if ((fullGrant || granted > 0) && !this.isPaymentActive(user)) state = 'awaiting';
      else if ((fullGrant && this.isPaymentActive(user)) || (total && unlocked === total)) state = 'full';
      else if (unlocked > 0) state = 'partial';
      return { state, total, granted, unlocked, fullGrant };
    },

    lockReason(user, video) {
      if (!user) return 'Log in to watch this video.';
      if (this.canAccessVideo(user, video)) return null;
      const status = this.paymentStatus(user);
      if (this.hasVideoGrant(user, video) && status === 'pending') {
        return 'Unlocked for you — waiting for your bKash payment to be verified.';
      }
      return 'Not in your plan yet. Pay via bKash to unlock.';
    }
  };

  global.Auth = Auth;
})(window);
