-- =====================================================================
--  iStore OS — «машина времени» для базы (запустить ОДИН раз)
--  Supabase → SQL Editor → New query → вставить весь текст → Run.
--  Что делает: перед каждым изменением или удалением записи её прежняя
--  версия сохраняется в records_history. Даже если что-то удалили по ошибке —
--  можно вернуть. Через API эта таблица не видна (только в панели Supabase).
-- =====================================================================
create table if not exists public.records_history (
  hid        bigserial primary key,
  collection text not null,
  id         text not null,
  data       jsonb,
  deleted    boolean,
  rev        bigint,
  op         text,
  changed_at timestamptz not null default now()
);
create index if not exists records_history_key_idx on public.records_history (collection, id, changed_at desc);
alter table public.records_history enable row level security;
revoke all on public.records_history from anon, authenticated;

create or replace function public.records_keep_history() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- публичный каталог витрины не храним (он и так пересобирается)
  if old.collection <> 'public' and (tg_op = 'DELETE' or old.data is distinct from new.data or old.deleted is distinct from new.deleted) then
    insert into public.records_history (collection, id, data, deleted, rev, op)
    values (old.collection, old.id, old.data, old.deleted, old.rev, tg_op);
  end if;
  -- изредка чистим версии старше 180 дней, чтобы не расходовать бесплатный лимит
  if random() < 0.002 then
    delete from public.records_history where changed_at < now() - interval '180 days';
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists records_history_trg on public.records;
create trigger records_history_trg before update or delete on public.records
for each row execute function public.records_keep_history();

select 'История версий включена ✓' as "Готово";

-- Посмотреть, что менялось за последние сутки:
--   select collection, id, op, changed_at from public.records_history
--   where changed_at > now() - interval '1 day' order by changed_at desc;
