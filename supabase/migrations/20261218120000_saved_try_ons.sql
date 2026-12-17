-- Saved try-ons: one record per generated image the user chose to keep.
-- Run after 20261215120000_wardrobe_accounts.sql. Running it again is safe.
--
-- The image itself is in the private garment-photos bucket, at <account id>/try-ons/<file>.
-- A try-on is listed in My Wardrobe only once both the image and this record are stored.

create table if not exists public.saved_try_ons (
  user_id      uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id           text        not null check (char_length(id) between 1 and 80),
  -- The garment tried on. Kept by name too, so the record still reads well after the item is deleted.
  garment_id   text        not null check (char_length(garment_id) between 1 and 80),
  garment_name text        not null check (char_length(garment_name) between 1 and 80),
  image_path   text        not null check (starts_with(image_path, user_id::text || '/try-ons/') and char_length(image_path) <= 400),
  created_at   timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.saved_try_ons enable row level security;

drop policy if exists "Own try-ons" on public.saved_try_ons;
create policy "Own try-ons" on public.saved_try_ons for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.saved_try_ons from anon, authenticated;
grant select, insert, delete on public.saved_try_ons to authenticated;
