-- Saved outfits get a name the user can change. Run after 20261215120000_wardrobe_accounts.sql.
-- Running it again is safe.
alter table public.saved_looks
  add column if not exists name text check (char_length(name) <= 60);
