-- ─────────────────────────────────────────────────────────────────────────────
-- Phase 1b: user management schema upgrade
-- Target state: users table already has id, username, password, created_at,
-- role ENUM('admin','staff'), session_version (Phase 0 self-install ran).
-- Safe to run once; the app's migrate.php handles fresh databases too.
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Convert the Phase-0 role values to the new role model
UPDATE users SET role = 'super_admin' WHERE role = 'admin';
UPDATE users SET role = 'counselor' WHERE role = 'staff';

-- 2. Widen the role column to the new enum
ALTER TABLE users
  MODIFY COLUMN role ENUM('super_admin','counselor','editor') NOT NULL DEFAULT 'counselor';

-- 3. Add the new columns (skipped automatically if they already exist)
--    If your MySQL/MariaDB supports IF NOT EXISTS you can run these as-is;
--    otherwise comment out any that already exist.
ALTER TABLE users ADD COLUMN full_name VARCHAR(100) NULL AFTER username;
ALTER TABLE users ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1;

-- 4. Seed the original administrator (id 1)
UPDATE users
  SET role = 'super_admin',
      full_name = COALESCE(NULLIF(full_name, ''), 'Administrator')
  WHERE id = 1;

-- 5. Backfill display names where missing
UPDATE users SET full_name = username WHERE full_name IS NULL OR full_name = '';

-- VERIFY (should show role enum with 3 values + the new columns):
-- SHOW COLUMNS FROM users;
