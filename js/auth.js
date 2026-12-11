/* ==========================================================================
   gitStrum club — js/auth.js
   --------------------------------------------------------------------------
   AUTHENTICATION + PERMISSIONS.
   - Login / logout and the current session (sessionStorage by default,
     localStorage when "Keep me signed in" is ticked).
   - The single source of truth for "can this user watch this video?".
     Every view (landing, dashboard, admin preview) asks Auth, never decides
     on its own.

   ACCESS RULE for students:
     payment is ACTIVE (status 'paid' and not past validUntil)
     AND ( playlist is granted  -> every lesson in it, incl. future ones
           OR the single lesson is granted )
   Admins can see everything.

   NOTE: this is a static, browser-only app. These checks control what the UI
   renders (locked lessons never get their URL placed in the page), but a
   determined user with DevTools can read localStorage. For real protection of
   paid videos, serve them through signed/expiring URLs from your host/CDN.
   ========================================================================== */
(function (global) {
  'use strict';

  const SESSION_KEY = 'gitstrum_club_session';
  const MAX_ATTEMPTS = 5;
  const LOCK_MS = 30 * 1000;
  let failedAttempts = 0;
  let lockedUntil = 0;

  function readSession() {
    try {
      return JSON.parse(sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY) || 'null');
    } catch (e) { return null; }
  }
  function writeSession(data, remember) {
    clearSession();
    try { (remember ? localStorage : sessionStorage).setItem(SESSION_KEY, JSON.stringify(data)); } catch (e) { /* storage blocked */ }
  }
  function clearSession() {
    try { sessionStorage.removeItem(SESSION_KEY); localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
  }

  const Auth = {
    /** Attempt a login. Returns { ok, user } or { ok:false, error }. */
    login(loginId, password, remember) {
      if (Date.now() < lockedUntil) {
        return { ok: false, error: `Too many failed attempts. Try again in ${Math.ceil((lockedUntil - Date.now()) / 1000)} seconds.` };
      }
      const user = Store.findUserByLoginId(loginId);
      if (!user || !Store.verifyPassword(user, password)) {
        failedAttempts++;
        if (failedAttempts >= MAX_ATTEMPTS) { lockedUntil = Date.now() + LOCK_MS; failedAttempts = 0; }
        return { ok: false, error: 'Incorrect Login ID or password.' };
      }
      failedAttempts = 0;
      writeSession({ userId: user.id, at: Date.now() }, !!remember);
      Store.touchLogin(user.id);
      return { ok: true, user };
    },

    logout() { clearSession(); },

    /** Current user object (fresh from the store) or null. */
    currentUser() {
      const s = readSession();
      if (!s || !s.userId) return null;
      const u = Store.getUser(s.userId);
      if (!u) { clearSession(); return null; }
      return u;
    },
    isAdmin(u) { u = u || this.currentUser(); return !!u && u.role === 'admin'; },

    /* ---------------- Payment ---------------- */
    /** Effective status: 'paid' automatically becomes 'expired' after validUntil. */
    paymentStatus(user) {
      if (!user) return 'pending';
      if (user.role === 'admin') return 'paid';
      const p = user.payment || {};
      if (p.status === 'paid' && p.validUntil && p.validUntil < Store.todayISO()) return 'expired';
      return ['paid', 'pending', 'expired'].includes(p.status) ? p.status : 'pending';
    },
    isPaymentActive(user) { return this.paymentStatus(user) === 'paid'; },

    /* ---------------- Grants (ignoring payment) ---------------- */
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
    /** Videos of a playlist this user may play (in playlist order). */
    accessibleVideos(user, playlist) {
      return Store.listVideos(playlist.id).filter(v => this.canAccessVideo(user, v));
    },

    /**
     * Summary used by the dashboard and landing cards:
     *  state: 'full' | 'partial' | 'awaiting' (granted but payment not active) | 'locked'
     */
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

    /** Human explanation of why a lesson is locked (null when it is not). */
    lockReason(user, video) {
      if (!user) return 'Log in to watch this lesson.';
      if (this.canAccessVideo(user, video)) return null;
      const status = this.paymentStatus(user);
      if (this.hasVideoGrant(user, video)) {
        if (status === 'pending') return 'Unlocked for you — waiting for your bKash payment to be verified.';
        if (status === 'expired') return 'Your access has expired. Renew via bKash to keep watching.';
      }
      return 'Not in your plan yet. Ask the admin to unlock this lesson.';
    }
  };

  global.Auth = Auth;
})(window);
