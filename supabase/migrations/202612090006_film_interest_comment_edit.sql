begin;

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

commit;
