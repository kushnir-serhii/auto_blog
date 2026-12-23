-- 007 slice 2: a failed regenerate puts a draft back to pending_review with its previous content and
-- `drafts.error` set ("Regenerate failed: …"). That error is stale once the owner acts on the draft,
-- so an owner's change of status or content (edit, approve, unapprove) clears it. Owners can't
-- update `error` themselves (column grant: status, content only); a BEFORE trigger may still set it,
-- since column privileges apply to the statement's SET list, not to trigger changes.
-- Service-role writers set / clear `error` themselves (restartDraft, finishDraft, failDraft,
-- revertDraft); reject_draft() clears it already.

create function public.drafts_clear_error_on_owner_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated'
    and (new.status is distinct from old.status or new.content is distinct from old.content) then
    new.error := null;
  end if;
  return new;
end;
$$;

revoke execute on function public.drafts_clear_error_on_owner_change() from public, anon, authenticated;

create trigger drafts_clear_error_on_owner_change
  before update on public.drafts
  for each row execute function public.drafts_clear_error_on_owner_change();
