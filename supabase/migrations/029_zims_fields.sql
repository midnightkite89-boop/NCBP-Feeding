-- More of each bird's ZIMS record, so the app's bird record (and its PDF) carries the same
-- identity details as ZIMS: local ID, separate microchip, wild or captive bred, rearing,
-- birth place, house number (regional / national authority ID) and parents.
alter table public.birds
  add column if not exists local_id       text,
  add column if not exists microchip      text,
  add column if not exists birth_type     text check (birth_type in ('captive', 'wild')),
  add column if not exists rearing        text,          -- parent, hand, mixed
  add column if not exists birth_location text,
  add column if not exists house_number   text,          -- e.g. 547870/02
  add column if not exists dam            text,          -- e.g. "1636/NEWENT (GAN 27685299)"
  add column if not exists sire           text;
