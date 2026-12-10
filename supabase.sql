begin;

create table public.spaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete cascade not null,
  invite uuid not null unique default gen_random_uuid()
);
create table public.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  space_id uuid not null references public.spaces(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  created_at timestamptz not null default now(),
  unique (user_id, space_id)
);
create table public.collections (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (id, space_id)
);
create unique index collections_unique_name on public.collections (space_id, lower(btrim(name)));
create table public.films (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  group_id uuid,
  watched boolean not null default false,
  title text not null check (char_length(btrim(title)) between 1 and 150),
  year integer check (year between 1888 and 2200),
  description text not null default '' check (char_length(description) <= 4000),
  genre text not null default '' check (char_length(genre) <= 60),
  image text not null default '' check (char_length(image) <= 1500 and (image = '' or image like 'https://%')),
  created_at timestamptz not null default now(),
  unique (id, space_id),
  foreign key (group_id, space_id) references public.collections(id, space_id) on delete set null (group_id)
);
create table public.ratings (
  film_id uuid not null,
  user_id uuid not null,
  space_id uuid not null,
  score integer not null check (score between 1 and 10),
  primary key (film_id,user_id),
  foreign key (film_id,space_id) references public.films(id,space_id) on delete cascade,
  foreign key (user_id,space_id) references public.members(user_id,space_id) on delete cascade
);
create table public.comments (
  id uuid primary key default gen_random_uuid(),
  film_id uuid not null,
  user_id uuid not null,
  space_id uuid not null,
  body text not null check (char_length(btrim(body)) between 1 and 1500),
  created_at timestamptz not null default now(),
  foreign key (film_id,space_id) references public.films(id,space_id) on delete cascade,
  foreign key (user_id,space_id) references public.members(user_id,space_id) on delete cascade
);
create index members_by_space on public.members (space_id);
create index films_by_space on public.films (space_id, created_at);
create index comments_by_film on public.comments (film_id);

create function public.is_cinema_member(target uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.members where user_id = auth.uid() and space_id = target)
$$;

create function public.create_cinema(display_name text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  target uuid;
begin
  if actor is null then raise exception 'Войдите в аккаунт.'; end if;
  if exists (select 1 from public.members where user_id = actor) then
    raise exception 'Вы уже состоите в фильмотеке.';
  end if;
  insert into public.spaces (owner_id) values (actor) returning id into target;
  insert into public.members (user_id, space_id, name) values (actor, target, btrim(display_name));
  insert into public.collections (space_id, name)
    values (target, 'Хотим посмотреть'), (target, 'Посмотрели');
  return target;
end
$$;

create function public.join_cinema(display_name text, invite_code text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  target uuid;
begin
  if actor is null then raise exception 'Войдите в аккаунт.'; end if;
  if exists (select 1 from public.members where user_id = actor) then
    raise exception 'Вы уже состоите в фильмотеке.';
  end if;
  if invite_code is null or invite_code !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    raise exception 'Проверьте код приглашения.';
  end if;
  select id into target from public.spaces where invite = invite_code::uuid for update;
  if target is null then raise exception 'Код приглашения недействителен.'; end if;
  if (select count(*) from public.members where space_id = target) >= 2 then
    raise exception 'В этой фильмотеке уже два участника.';
  end if;
  insert into public.members (user_id, space_id, name) values (actor, target, btrim(display_name));
  update public.spaces set invite = gen_random_uuid() where id = target;
  return target;
end
$$;

alter table public.spaces enable row level security;
alter table public.members enable row level security;
alter table public.collections enable row level security;
alter table public.films enable row level security;
alter table public.ratings enable row level security;
alter table public.comments enable row level security;

revoke all on public.spaces, public.members, public.collections, public.films, public.ratings, public.comments from public, anon, authenticated;
grant select on public.spaces, public.members, public.collections, public.films, public.ratings, public.comments to authenticated;
grant insert on public.collections, public.films, public.ratings, public.comments to authenticated;
grant delete on public.collections, public.films, public.comments to authenticated;
grant update (title, year, genre, image, group_id, watched, description) on public.films to authenticated;
grant update, delete on public.ratings to authenticated;
revoke all on function public.is_cinema_member(uuid), public.create_cinema(text), public.join_cinema(text,text) from public, anon, authenticated;
grant execute on function public.is_cinema_member(uuid), public.create_cinema(text), public.join_cinema(text,text) to authenticated;

create policy space_read on public.spaces for select to authenticated using (public.is_cinema_member(id));
create policy member_read on public.members for select to authenticated using (public.is_cinema_member(space_id));
create policy collection_read on public.collections for select to authenticated using (public.is_cinema_member(space_id));
create policy collection_add on public.collections for insert to authenticated with check (public.is_cinema_member(space_id));
create policy collection_delete on public.collections for delete to authenticated using (public.is_cinema_member(space_id));
create policy film_read on public.films for select to authenticated using (public.is_cinema_member(space_id));
create policy film_add on public.films for insert to authenticated with check (public.is_cinema_member(space_id));
create policy film_edit on public.films for update to authenticated using (public.is_cinema_member(space_id)) with check (public.is_cinema_member(space_id));
create policy film_delete on public.films for delete to authenticated using (public.is_cinema_member(space_id));
create policy rating_read on public.ratings for select to authenticated using (public.is_cinema_member(space_id));
create policy rating_add on public.ratings for insert to authenticated with check (user_id = auth.uid() and public.is_cinema_member(space_id));
create policy rating_edit on public.ratings for update to authenticated using (user_id = auth.uid() and public.is_cinema_member(space_id)) with check (user_id = auth.uid() and public.is_cinema_member(space_id));
create policy rating_delete on public.ratings for delete to authenticated using (user_id = auth.uid() and public.is_cinema_member(space_id));
create policy comment_read on public.comments for select to authenticated using (public.is_cinema_member(space_id));
create policy comment_add on public.comments for insert to authenticated with check (user_id = auth.uid() and public.is_cinema_member(space_id));

create policy comment_delete on public.comments for delete to authenticated
  using (user_id = auth.uid() and public.is_cinema_member(space_id));

create unique index if not exists comments_id_space_unique on public.comments (id, space_id);

create table if not exists public.comment_reactions (
  comment_id uuid not null,
  space_id uuid not null,
  user_id uuid not null,
  emoji text not null check (emoji in ('❤️', '👍', '😂')),
  primary key (comment_id, user_id, emoji),
  foreign key (comment_id, space_id) references public.comments (id, space_id) on delete cascade,
  foreign key (user_id, space_id) references public.members (user_id, space_id) on delete cascade
);

alter table public.comment_reactions enable row level security;
revoke all on public.comment_reactions from public, anon, authenticated;
grant select, insert, delete on public.comment_reactions to authenticated;

drop policy if exists comment_reaction_read on public.comment_reactions;
drop policy if exists comment_reaction_add on public.comment_reactions;
drop policy if exists comment_reaction_remove on public.comment_reactions;

create policy comment_reaction_read on public.comment_reactions for select to authenticated
  using (public.is_cinema_member(space_id));
create policy comment_reaction_add on public.comment_reactions for insert to authenticated
  with check (user_id = auth.uid() and public.is_cinema_member(space_id));
create policy comment_reaction_remove on public.comment_reactions for delete to authenticated
  using (user_id = auth.uid() and public.is_cinema_member(space_id));

notify pgrst, 'reload schema';

create table if not exists public.film_interest (
  film_id uuid not null,
  space_id uuid not null,
  user_id uuid not null,
  primary key (film_id, user_id),
  foreign key (film_id, space_id) references public.films (id, space_id) on delete cascade,
  foreign key (user_id, space_id) references public.members (user_id, space_id) on delete cascade
);

alter table public.film_interest enable row level security;
revoke all on public.film_interest from public, anon, authenticated;
grant select, insert, delete on public.film_interest to authenticated;

drop policy if exists film_interest_read on public.film_interest;
drop policy if exists film_interest_add on public.film_interest;
drop policy if exists film_interest_remove on public.film_interest;

create policy film_interest_read on public.film_interest for select to authenticated
  using (public.is_cinema_member(space_id));
create policy film_interest_add on public.film_interest for insert to authenticated
  with check (user_id = auth.uid() and public.is_cinema_member(space_id));
create policy film_interest_remove on public.film_interest for delete to authenticated
  using (user_id = auth.uid() and public.is_cinema_member(space_id));

grant update (body) on public.comments to authenticated;
drop policy if exists comment_edit on public.comments;
create policy comment_edit on public.comments for update to authenticated
  using (user_id = auth.uid() and public.is_cinema_member(space_id))
  with check (user_id = auth.uid() and public.is_cinema_member(space_id));

notify pgrst, 'reload schema';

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
