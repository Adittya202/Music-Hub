/* ==========================================================================
   gitStrum club — js/supabase-client.js
   --------------------------------------------------------------------------
   Initializes the Supabase JS v2 client loaded from CDN in index.html.
   Exposes window.SupabaseConfig and window.supabaseClient.
   ========================================================================== */
(function (global) {
  'use strict';

  const SUPABASE_URL = 'https://hhzwzclrotyaowsxselw.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_6xjeD-TvUwZNV6LaNjOFHA_q0WLWbf1';
  const VIDEO_BUCKET = 'course-videos';

  let client = null;
  let initError = null;

  try {
    if (!global.supabase || typeof global.supabase.createClient !== 'function') {
      throw new Error('Supabase JS library failed to load from CDN. Check your internet connection.');
    }
    client = global.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    });
  } catch (err) {
    initError = err;
    console.error('gitStrum club: Supabase init error:', err);
  }

  global.SupabaseConfig = {
    url: SUPABASE_URL,
    anonKey: SUPABASE_ANON_KEY,
    videoBucket: VIDEO_BUCKET
  };
  global.supabaseClient = client;
  global.supabaseInitError = initError;
})(window);
