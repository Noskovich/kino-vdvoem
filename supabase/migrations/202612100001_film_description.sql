begin;

alter table public.films
  add column if not exists description text not null default ''
  check (char_length(description) <= 4000);

grant update (description) on public.films to authenticated;
notify pgrst, 'reload schema';

commit;
