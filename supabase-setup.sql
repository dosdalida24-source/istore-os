-- =====================================================================
--  iStore OS — настройка общей базы в Supabase (бесплатный тариф)
--  Вставьте ВЕСЬ этот текст в Supabase → SQL Editor → New query → Run.
--  В конце появится «КЛЮЧ МАГАЗИНА» — сохраните его, он нужен для входа.
-- =====================================================================
create extension if not exists pgcrypto;

-- Все данные магазина: каждая запись (товар, продажа, накладная…) — отдельная строка
create table if not exists public.records (
  collection text not null,
  id         text not null,
  data       jsonb not null default '{}'::jsonb,
  deleted    boolean not null default false,
  rev        bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (collection, id)
);
create sequence if not exists public.records_rev_seq;
create index if not exists records_rev_idx on public.records (rev);

-- Номер версии ставит сервер: устройства забирают всё, что новее их последней версии
create or replace function public.records_bump() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.rev := nextval('public.records_rev_seq');
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists records_bump on public.records;
create trigger records_bump before insert or update on public.records
for each row execute function public.records_bump();

-- Ключ магазина (секрет). Через API его прочитать нельзя.
create table if not exists public.store_secret (id int primary key default 1, key text not null);
insert into public.store_secret (id, key) values (1, encode(gen_random_bytes(20), 'hex'))
on conflict (id) do nothing;
alter table public.store_secret enable row level security;
revoke all on public.store_secret from anon, authenticated;

create or replace function public.has_store_key() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.store_secret s
    where s.key = coalesce(current_setting('request.headers', true)::json ->> 'x-store-key', '')
  );
$$;
create or replace function public.check_store_key() returns boolean
language sql stable security definer set search_path = public as $$ select public.has_store_key(); $$;
grant execute on function public.check_store_key() to anon, authenticated;

-- Защита: клиенты витрины видят только публичный каталог,
-- всё остальное — только устройства с ключом магазина
alter table public.records enable row level security;
drop policy if exists records_select on public.records;
drop policy if exists records_insert on public.records;
drop policy if exists records_update on public.records;
drop policy if exists records_delete on public.records;
create policy records_select on public.records for select using (collection = 'public' or public.has_store_key());
create policy records_insert on public.records for insert with check (public.has_store_key());
create policy records_update on public.records for update using (public.has_store_key()) with check (public.has_store_key());
create policy records_delete on public.records for delete using (public.has_store_key());
grant select, insert, update, delete on public.records to anon, authenticated;

-- Ваш ключ магазина:
select key as "КЛЮЧ МАГАЗИНА (сохраните!)" from public.store_secret;

-- Сменить ключ (если попал к чужим): выполните отдельно
--   update public.store_secret set key = encode(gen_random_bytes(20), 'hex');
--   select key from public.store_secret;
