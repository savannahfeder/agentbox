-- WHAT YOUR AGENTS SAVED TO MEMORY, KEPT WITH YOUR ACCOUNT
-- (main/memories-follow-the-account.mts).
--
--   agent_memories   one row per memory file per project: Claude Code's
--                    `memory/` folder, so a new computer, a second login and
--                    a cloud run start from what the agents already learned.
--                    `project` is the project's name in the cloud (its git
--                    remote, else its slug); `body` null is a file deleted.
--
-- One person's own and nobody else's, like the phone tables: no team rule
-- reaches it.

create table if not exists public.agent_memories (
  owner uuid not null default auth.uid() references public.people(id) on delete cascade,
  project text not null check (length(project) between 1 and 300),
  name text not null check (name ~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,159}\.md$'),
  body text check (body is null or octet_length(body) <= 400000),
  updated_at timestamptz not null default now(),
  primary key (owner, project, name)
);

-- The database's clock, so two computers' clocks never decide which copy is newer.
create or replace function public.agent_memories_stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists agent_memories_stamp on public.agent_memories;
create trigger agent_memories_stamp before insert or update on public.agent_memories
  for each row execute function public.agent_memories_stamp();

alter table public.agent_memories enable row level security;
drop policy if exists agent_memories_own on public.agent_memories;
create policy agent_memories_own on public.agent_memories for all
  using (owner = auth.uid()) with check (owner = auth.uid());

revoke all on public.agent_memories from public, anon, authenticated;
grant select, insert, update, delete on public.agent_memories to authenticated;
grant all on public.agent_memories to service_role;
revoke all on function public.agent_memories_stamp() from public, anon;
