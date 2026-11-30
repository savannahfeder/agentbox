-- A ROOM MEMBER SEES ONLY THEIR OWN INVITE LINK; THE ROOM'S OWNER SEES THEM ALL.
--
-- Every member could read every live link to the room, though room_link()
-- only ever hands one out to the person who made it. Removing someone revokes
-- only the links they made, so a member who copied another's link beforehand
-- could join again with it after being removed
-- (tests/a-room-member-sees-only-their-own-invite-link).
drop policy if exists room_links_read on public.room_links;
create policy room_links_read on public.room_links for select
  using (created_by = auth.uid() or public.owns_room(room_id));
