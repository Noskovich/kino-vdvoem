begin;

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

commit;
