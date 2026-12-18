ALTER TABLE users DROP CONSTRAINT IF EXISTS users_username_unique;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_active
  ON users (username)
  WHERE deleted_at IS NULL;

ALTER TABLE videos
  ADD COLUMN IF NOT EXISTS thumbnail_key TEXT;
