begin;

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'films' and column_name = 'watched'
  ) then
    alter table public.films add column watched boolean not null default false;

    update public.films as film
    set watched = true
    from public.collections as collection
    where film.group_id = collection.id
      and film.space_id = collection.space_id
      and collection.name = 'Посмотрели';
  end if;
end
$$;

grant update (watched) on public.films to authenticated;

commit;
