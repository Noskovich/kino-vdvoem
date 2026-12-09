begin;

create or replace function public.place_film(target_space uuid, target_film uuid, action text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  current_group uuid;
  current_watched boolean;
  destination text;
  collection_name text;
begin
  if actor is null or not public.is_cinema_member(target_space) then
    raise exception 'У вас нет доступа к этой фильмотеке.';
  end if;
  if action is null or action not in ('want', 'unwant', 'watched', 'unwatched') then
    raise exception 'Неизвестное действие.';
  end if;

  select film.group_id, film.watched into current_group, current_watched
  from public.films as film
  where film.id = target_film and film.space_id = target_space
  for update;
  if not found then raise exception 'Фильм уже недоступен.'; end if;

  if action = 'want' then
    insert into public.film_interest (film_id, space_id, user_id)
    values (target_film, target_space, actor)
    on conflict (film_id, user_id) do nothing;
  elsif action = 'unwant' then
    delete from public.film_interest
    where film_id = target_film and space_id = target_space and user_id = actor;
  end if;

  if action <> 'unwant' then
    destination := case when action = 'watched' then 'Посмотрели' else 'Хотим посмотреть' end;
    insert into public.collections (space_id, name) values (target_space, destination)
    on conflict do nothing;

    select id into current_group from public.collections
    where space_id = target_space and lower(btrim(name)) = lower(destination);

    current_watched := action = 'watched';
    update public.films set group_id = current_group, watched = current_watched
    where id = target_film and space_id = target_space;
  end if;

  select name into collection_name from public.collections where id = current_group and space_id = target_space;

  return jsonb_build_object(
    'group_id', current_group,
    'collection_name', collection_name,
    'watched', current_watched,
    'voters', coalesce((
      select jsonb_agg(user_id order by user_id) from public.film_interest
      where film_id = target_film and space_id = target_space
    ), '[]'::jsonb)
  );
end
$$;

revoke all on function public.place_film(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.place_film(uuid, uuid, text) to authenticated;
notify pgrst, 'reload schema';

commit;
