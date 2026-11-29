-- A LINK'S PEOPLE LIST NAMES ONLY PEOPLE ITS OWNER ALREADY KNOWS.
--
-- It showed the name and photo behind every email the owner typed, and anyone
-- signed in may make a link and add any email, so any account could look up
-- who is behind an email and whether it has an account
-- (tests/a-links-people-list-names-only-people-you-already-know). A name and
-- photo now come only for a confirmed account the owner shares a team or a
-- room with, the people people_read already shows them.
create or replace function public.file_link_people_of(tok text)
returns table (email text, can text, name text, avatar text, added_at timestamptz)
language sql stable security definer set search_path = public as $$
  select x.email, x.can, nullif(p.name, ''), p.avatar_url, x.added_at
  from public.file_link_people x
  join public.file_links l on l.token = x.token and l.owner = auth.uid() and l.stopped_at is null
  left join lateral (
    select pp.name, pp.avatar_url from public.people pp
    join auth.users u on u.id = pp.id and u.email_confirmed_at is not null and lower(u.email) = x.email
    where pp.id = auth.uid()
       or pp.id in (select tm.person_id from public.team_members tm where tm.team_id in (select public.my_teams()))
       or public.shares_room(pp.id)
    limit 1) p on true
  where x.token = tok
  order by x.added_at, x.email
$$;
