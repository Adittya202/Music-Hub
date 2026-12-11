-- ============================================================================
-- gitStrum club — Supabase Database Schema, Seed Data, Storage & RLS Policies
-- ============================================================================
-- Run this entire file ONCE in your Supabase Dashboard -> SQL Editor -> Run.
-- Safe to re-run: uses IF NOT EXISTS / ON CONFLICT DO NOTHING.
-- ============================================================================

-- 1. SITE SETTINGS (singleton row id = 1)
CREATE TABLE IF NOT EXISTS public.site_settings (
  id                 INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  school_name        TEXT NOT NULL DEFAULT 'gitStrum club',
  tagline            TEXT NOT NULL DEFAULT 'Guitar lessons from the studio to your bedroom',
  hero_title         TEXT NOT NULL DEFAULT 'Learn guitar under warm studio lights.',
  hero_subtitle      TEXT NOT NULL DEFAULT 'Two focused guitar courses — gitStrum101 and gitStrum220 — unlocked for you as soon as your bKash payment is verified.',
  bkash_number       TEXT NOT NULL DEFAULT '01700-000000',
  bkash_account_type TEXT NOT NULL DEFAULT 'Personal',
  course_fee         INTEGER NOT NULL DEFAULT 2500,
  payment_note       TEXT NOT NULL DEFAULT 'Use "Send Money" and write your full name in the Reference field.',
  contact_phone      TEXT NOT NULL DEFAULT '01707246499',
  contact_email      TEXT NOT NULL DEFAULT 'adittyadey3@gmail.com',
  announcement       JSONB NOT NULL DEFAULT '{"enabled":true,"popup":false,"text":"Enrollment open for gitStrum101 & gitStrum220 — pay with bKash and get your gitStrum club login within 24 hours!","updatedAt":"2026-12-01T00:00:00.000Z"}'::jsonb,
  next_ref           INTEGER NOT NULL DEFAULT 1003,
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. PLAYLISTS / COURSES (gitStrum101 & gitStrum220)
CREATE TABLE IF NOT EXISTS public.playlists (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  level       TEXT NOT NULL DEFAULT 'Beginner',
  cover       TEXT NOT NULL DEFAULT 'acoustic',
  featured    BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. VIDEOS (lessons inside each course playlist, ordered by sort_order)
CREATE TABLE IF NOT EXISTS public.videos (
  id           TEXT PRIMARY KEY,
  playlist_id  TEXT NOT NULL REFERENCES public.playlists(id) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  duration     TEXT NOT NULL DEFAULT '',
  notes        TEXT NOT NULL DEFAULT '',
  video_url    TEXT NOT NULL DEFAULT '',
  storage_path TEXT NOT NULL DEFAULT '',
  file_name    TEXT NOT NULL DEFAULT '',
  file_size    BIGINT NOT NULL DEFAULT 0,
  file_type    TEXT NOT NULL DEFAULT 'video/mp4',
  sort_order   INTEGER NOT NULL DEFAULT 0,
  uploaded_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_videos_playlist_order
  ON public.videos (playlist_id, sort_order, uploaded_at);

-- 4. USERS (admin & student accounts, permissions, payment status & progress)
CREATE TABLE IF NOT EXISTS public.users (
  id                  TEXT PRIMARY KEY,
  role                TEXT NOT NULL CHECK (role IN ('admin', 'student')),
  login_id            TEXT NOT NULL UNIQUE,
  password_hash       TEXT NOT NULL,
  salt                TEXT NOT NULL,
  name                TEXT NOT NULL,
  display_name        TEXT NOT NULL,
  phone               TEXT NOT NULL DEFAULT '',
  email               TEXT NOT NULL DEFAULT '',
  payment_status      TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('paid', 'pending', 'expired')),
  trx_id              TEXT NOT NULL DEFAULT '',
  payment_amount      INTEGER NOT NULL DEFAULT 0,
  last_payment_date   TEXT NOT NULL DEFAULT '',
  expiry              TEXT NOT NULL DEFAULT '',
  permitted_playlists TEXT[] NOT NULL DEFAULT '{}',
  permitted_videos    TEXT[] NOT NULL DEFAULT '{}',
  progress            JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login_at       TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_users_login_id_lower
  ON public.users (LOWER(login_id));

-- 5. MANUAL bKash PAYMENT REQUESTS
CREATE TABLE IF NOT EXISTS public.bkash_requests (
  id                  TEXT PRIMARY KEY,
  ref                 TEXT NOT NULL,
  name                TEXT NOT NULL,
  phone               TEXT NOT NULL,
  email               TEXT NOT NULL DEFAULT '',
  sender_number       TEXT NOT NULL,
  trx_id              TEXT NOT NULL,
  amount              INTEGER NOT NULL,
  requested_playlists TEXT[] NOT NULL DEFAULT '{}',
  message             TEXT NOT NULL DEFAULT '',
  user_id             TEXT NOT NULL DEFAULT '',
  status              TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'approved', 'rejected')),
  admin_note          TEXT NOT NULL DEFAULT '',
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at         TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_bkash_requests_status_created
  ON public.bkash_requests (status, created_at DESC);

-- ============================================================================
-- SEED DATA FOR gitStrum club
-- ============================================================================

INSERT INTO public.site_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.playlists (id, title, description, level, cover, featured, sort_order)
VALUES
  ('pl_101', 'gitStrum101', 'Foundations of guitar: posture, tuning, open chords, clean fretting and strumming basics.', 'Beginner', 'acoustic', TRUE, 0),
  ('pl_220', 'gitStrum220', 'Level up your playing: barre chords, smooth transitions, lead scales and fingerpicking.', 'Intermediate', 'electric', TRUE, 1)
ON CONFLICT (id) DO NOTHING;

-- Demo accounts (salted SHA-256 of "gitstrum:<salt>:<password>")
--   admin / admin123
--   rahim / student123  (Paid / Lifetime Access -> gitStrum101)
--   nadia / student123  (Pending Verification  -> gitStrum220)
INSERT INTO public.users (
  id, role, login_id, password_hash, salt, name, display_name, phone, email,
  payment_status, trx_id, payment_amount, last_payment_date, expiry,
  permitted_playlists, permitted_videos
)
VALUES
  (
    'u_admin', 'admin', 'admin',
    '1694245503e69344746e14681c41182144097fc68428cf0ac4546ade8615893f', 'gsAdminSalt2026',
    'gitStrum Admin', 'Admin', '', 'hello@gitstrum.club',
    'paid', '', 0, '', '',
    ARRAY['pl_101', 'pl_220'], ARRAY[]::TEXT[]
  ),
  (
    'u_rahim', 'student', 'rahim',
    '0841ff05e85eef7e5bae47c67f2e04b89ebe84df5dc6931981c4f77478505e8f', 'gsRahimSalt2026',
    'Rahim Ahmed', 'Rahim', '01712-345678', '',
    'paid', '9BX7K2LQ1A', 2500, TO_CHAR(NOW() - INTERVAL '5 days', 'YYYY-MM-DD'), '',
    ARRAY['pl_101'], ARRAY[]::TEXT[]
  ),
  (
    'u_nadia', 'student', 'nadia',
    'b6bb9e59e59e4ef49b363e05cf7eef1e392920499454ecbaff6f72008247a380', 'gsNadiaSalt2026',
    'Nadia Islam', 'Nadia', '01922-334455', '',
    'pending', '8CK3M9PZ7D', 2500, TO_CHAR(NOW() - INTERVAL '1 day', 'YYYY-MM-DD'), '',
    ARRAY['pl_220'], ARRAY[]::TEXT[]
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.bkash_requests (
  id, ref, name, phone, email, sender_number, trx_id, amount,
  requested_playlists, message, user_id, status
)
VALUES
  (
    'req_seed1', 'GS-1001', 'Sadia Rahman', '01811223344', 'sadia@example.com',
    '01811223344', 'AB12CD34EF', 2500, ARRAY['pl_101'],
    'Enrolling for gitStrum101.', '', 'new'
  ),
  (
    'req_seed2', 'GS-1002', 'Nadia Islam', '01922334455', '',
    '01922334455', '8CK3M9PZ7D', 2500, ARRAY['pl_220'],
    'Paid for gitStrum220.', 'u_nadia', 'new'
  )
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- STORAGE BUCKET FOR UPLOADED COURSE VIDEOS
-- ============================================================================

INSERT INTO storage.buckets (id, name, public)
VALUES ('course-videos', 'course-videos', TRUE)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
-- Note: Because this static Vercel app uses custom Login IDs (public.users)
-- instead of Supabase Auth JWTs, browser requests execute under the `anon` role.
-- The policies below allow public reads/bKash submissions and enable admin &
-- student operations directly from the static site.
-- To tighten security later, move admin mutations behind Vercel Serverless
-- Functions using the Supabase service_role key or migrate to Supabase Auth.

ALTER TABLE public.site_settings  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.playlists      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.videos         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bkash_requests ENABLE ROW LEVEL SECURITY;

-- Drop & recreate policies cleanly so this script is idempotent
DROP POLICY IF EXISTS "Public read site_settings"      ON public.site_settings;
DROP POLICY IF EXISTS "App write site_settings"        ON public.site_settings;
CREATE POLICY "Public read site_settings"  ON public.site_settings FOR SELECT TO anon, authenticated USING (TRUE);
CREATE POLICY "App write site_settings"    ON public.site_settings FOR ALL    TO anon, authenticated USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "Public read playlists"          ON public.playlists;
DROP POLICY IF EXISTS "App write playlists"            ON public.playlists;
CREATE POLICY "Public read playlists"      ON public.playlists FOR SELECT TO anon, authenticated USING (TRUE);
CREATE POLICY "App write playlists"        ON public.playlists FOR ALL    TO anon, authenticated USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "Public read videos"             ON public.videos;
DROP POLICY IF EXISTS "App write videos"               ON public.videos;
CREATE POLICY "Public read videos"         ON public.videos FOR SELECT TO anon, authenticated USING (TRUE);
CREATE POLICY "App write videos"           ON public.videos FOR ALL    TO anon, authenticated USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "App access users"               ON public.users;
CREATE POLICY "App access users"           ON public.users FOR ALL TO anon, authenticated USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "Public submit bkash_requests"   ON public.bkash_requests;
DROP POLICY IF EXISTS "App manage bkash_requests"      ON public.bkash_requests;
CREATE POLICY "Public submit bkash_requests" ON public.bkash_requests FOR INSERT TO anon, authenticated WITH CHECK (TRUE);
CREATE POLICY "App manage bkash_requests"    ON public.bkash_requests FOR ALL    TO anon, authenticated USING (TRUE) WITH CHECK (TRUE);

-- Storage bucket policies for course-videos
DROP POLICY IF EXISTS "Public read course-videos"      ON storage.objects;
DROP POLICY IF EXISTS "App upload course-videos"       ON storage.objects;
DROP POLICY IF EXISTS "App update course-videos"       ON storage.objects;
DROP POLICY IF EXISTS "App delete course-videos"       ON storage.objects;

CREATE POLICY "Public read course-videos"
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'course-videos');

CREATE POLICY "App upload course-videos"
  ON storage.objects FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id = 'course-videos');

CREATE POLICY "App update course-videos"
  ON storage.objects FOR UPDATE TO anon, authenticated
  USING (bucket_id = 'course-videos')
  WITH CHECK (bucket_id = 'course-videos');

CREATE POLICY "App delete course-videos"
  ON storage.objects FOR DELETE TO anon, authenticated
  USING (bucket_id = 'course-videos');

-- ============================================================================
-- REALTIME SUBSCRIPTIONS (live sync across devices)
-- ============================================================================
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['bkash_requests', 'users', 'videos', 'playlists', 'site_settings'] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    END IF;
  END LOOP;
END $$;
