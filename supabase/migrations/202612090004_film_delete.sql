begin;

grant delete on public.films to authenticated;

drop policy if exists film_delete on public.films;
create policy film_delete on public.films for delete to authenticated
  using (public.is_cinema_member(space_id));

commit;
