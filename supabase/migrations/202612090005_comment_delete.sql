begin;

grant delete on public.comments to authenticated;

drop policy if exists comment_delete on public.comments;
create policy comment_delete on public.comments for delete to authenticated
  using (user_id = auth.uid() and public.is_cinema_member(space_id));

commit;
