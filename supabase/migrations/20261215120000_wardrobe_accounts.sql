-- Wardrobe AI: accounts, cloud wardrobe, private photos and the try-on limit.
--
-- Run the whole file once in Supabase -> SQL Editor. Running it again is safe.
-- Every table uses row level security, so an account reaches only its own rows.

-- ---------------------------------------------------------------- Wardrobe

create table if not exists public.garments (
  user_id        uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  -- Made in the browser and kept on import, so importing twice never duplicates an item.
  id             text        not null check (char_length(id) between 1 and 80),
  name           text        not null check (char_length(name) between 1 and 80),
  type           text        not null check (char_length(type) <= 40),
  category       text        not null check (category in ('Top', 'Bottom', 'One-piece', 'Outerwear', 'Shoes', 'Accessory')),
  color          text        not null check (char_length(color) <= 40),
  pattern        text        not null check (char_length(pattern) <= 40),
  styles         text[]      not null default '{}' check (cardinality(styles) <= 20),
  formality      text        check (char_length(formality) <= 40),
  weather        text[]      check (cardinality(weather) <= 10),
  -- Which uploaded photo this is, so a late cutout is never attached to a different one.
  photo_id       text        check (char_length(photo_id) <= 80),
  -- True when the cutout is shown instead of the original photo.
  display_edited boolean     not null default false,
  keep_original  boolean,
  -- Objects in the private garment-photos bucket, always inside the owner's folder.
  original_path  text        not null check (starts_with(original_path, user_id::text || '/')),
  display_path   text        check (starts_with(display_path, user_id::text || '/')),
  cutout_path    text        check (starts_with(cutout_path, user_id::text || '/')),
  created_at     timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.saved_looks (
  user_id     uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id          text        not null check (char_length(id) between 1 and 80),
  outfit_type text        not null check (outfit_type in ('separates', 'one-piece')),
  -- Garment id per slot, for example {"Top": "g-1", "Bottom": "g-2"}.
  pieces      jsonb       not null check (jsonb_typeof(pieces) = 'object' and octet_length(pieces::text) <= 2000),
  created_at  timestamptz not null default now(),
  primary key (user_id, id)
);

-- The outfit being built and the styling preferences: one row per account.
create table if not exists public.outfit_state (
  user_id    uuid        primary key default auth.uid() references auth.users (id) on delete cascade,
  state      jsonb       not null check (jsonb_typeof(state) = 'object' and octet_length(state::text) <= 8000),
  updated_at timestamptz not null default now()
);

alter table public.garments     enable row level security;
alter table public.saved_looks  enable row level security;
alter table public.outfit_state enable row level security;

drop policy if exists "Own garments" on public.garments;
create policy "Own garments" on public.garments for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "Own looks" on public.saved_looks;
create policy "Own looks" on public.saved_looks for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "Own outfit" on public.outfit_state;
create policy "Own outfit" on public.outfit_state for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.garments, public.saved_looks, public.outfit_state from anon, authenticated;
grant select, insert, update, delete on public.garments, public.saved_looks, public.outfit_state to authenticated;

-- ----------------------------------------------------------- Garment photos

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('garment-photos', 'garment-photos', false, 26214400, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Photos are stored as <account id>/<garment id>/<file>. Only that account reaches its folder.
drop policy if exists "Read own garment photos" on storage.objects;
create policy "Read own garment photos" on storage.objects for select to authenticated
  using (bucket_id = 'garment-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Add own garment photos" on storage.objects;
create policy "Add own garment photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'garment-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Replace own garment photos" on storage.objects;
create policy "Replace own garment photos" on storage.objects for update to authenticated
  using (bucket_id = 'garment-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'garment-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Delete own garment photos" on storage.objects;
create policy "Delete own garment photos" on storage.objects for delete to authenticated
  using (bucket_id = 'garment-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ------------------------------------------------------------ Try-on limit

-- Only times are kept here: no photos, results or garment names.
-- user_id has no cascade to auth.users, so deleting an account does not free up the shared quota.
create table if not exists public.try_on_usage (
  id         bigint generated always as identity primary key,
  user_id    uuid        not null,
  created_at timestamptz not null default now()
);
create index if not exists try_on_usage_created_at on public.try_on_usage (created_at);

-- No policies and no grants: accounts can neither read nor reset this table.
alter table public.try_on_usage enable row level security;
revoke all on public.try_on_usage from anon, authenticated;

-- Records one generation for the signed-in account if both limits allow it.
-- Returns 'ok', 'user_limit' or 'site_limit'. With check_only, nothing is recorded.
-- Limits per 24 hours: 5 for each account, 15 for the whole site. Change them here.
create or replace function public.claim_try_on(check_only boolean default false)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid   uuid := auth.uid();
  since timestamptz := now() - interval '24 hours';
begin
  if uid is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  -- One claim at a time, so simultaneous requests cannot pass the limit together.
  perform pg_advisory_xact_lock(hashtext('claim_try_on'));
  if (select count(*) from public.try_on_usage u where u.user_id = uid and u.created_at > since) >= 5 then
    return 'user_limit';
  end if;
  if (select count(*) from public.try_on_usage u where u.created_at > since) >= 15 then
    return 'site_limit';
  end if;
  if not check_only then
    insert into public.try_on_usage (user_id) values (uid);
  end if;
  return 'ok';
end;
$$;

revoke all on function public.claim_try_on(boolean) from public, anon;
grant execute on function public.claim_try_on(boolean) to authenticated;
