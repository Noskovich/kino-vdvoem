begin;

alter table public.films drop constraint films_group_id_space_id_fkey;
alter table public.films add constraint films_group_id_space_id_fkey
  foreign key (group_id, space_id) references public.collections(id, space_id)
  on delete set null (group_id);

grant delete on public.collections to authenticated;
drop policy if exists collection_delete on public.collections;
create policy collection_delete on public.collections for delete to authenticated
  using (public.is_cinema_member(space_id));

commit;
