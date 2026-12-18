-- Настройка облака для Sura Lite.
-- Supabase → SQL Editor → New query → вставить весь файл → Run.
-- Повторный запуск безопасен: существующие записи не удаляются.

create table if not exists public.sura_state (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

update public.sura_state set updated_at = now() where updated_at is null;

-- Прямой доступ к таблице закрыт: прочитать или изменить список чужих записей нельзя.
alter table public.sura_state enable row level security;
revoke all on public.sura_state from anon, authenticated;

-- Запись доступна только тому, кто знает её секретный код целиком.
create or replace function public.sura_get(p_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('data', s.data, 'updated_at', s.updated_at)
  from public.sura_state s
  where s.id = p_id and length(p_id) >= 16;
$$;

-- Сохраняет, только если запись не изменилась с момента чтения (p_expected).
-- Возвращает новое время записи или null, если другое устройство успело раньше.
create or replace function public.sura_save(p_id text, p_data jsonb, p_expected timestamptz)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_time timestamptz;
begin
  if p_id is null or length(p_id) < 16 or length(p_id) > 200 then
    raise exception 'Секретный код должен быть не короче 16 символов';
  end if;
  if p_data is null or length(p_data::text) > 5000000 then
    raise exception 'Нет данных или их слишком много';
  end if;

  if p_expected is null then
    insert into public.sura_state (id, data, updated_at)
    values (p_id, p_data, clock_timestamp())
    on conflict (id) do nothing
    returning updated_at into v_time;
  else
    update public.sura_state s
    set data = p_data, updated_at = clock_timestamp()
    where s.id = p_id and s.updated_at = p_expected
    returning s.updated_at into v_time;
  end if;

  return v_time;
end;
$$;

revoke all on function public.sura_get(text) from public;
revoke all on function public.sura_save(text, jsonb, timestamptz) from public;
grant execute on function public.sura_get(text) to anon, authenticated;
grant execute on function public.sura_save(text, jsonb, timestamptz) to anon, authenticated;

notify pgrst, 'reload schema';

-- Если раньше вы пользовались коротким ID (например, nurlan-main) и хотите сохранить те данные,
-- создайте в приложении секретный код, подставьте его ниже, уберите «-- » и выполните строку:
-- update public.sura_state set id = 'ВАШ-НОВЫЙ-СЕКРЕТНЫЙ-КОД' where id = 'nurlan-main';
