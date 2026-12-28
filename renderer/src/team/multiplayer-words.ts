// What the desktop and the phone say while multiplayer is invite-only
// (cloud/supabase/migrations/20261119000000_multiplayer_is_invite_only.sql).
export const NOT_LET_IN = 'Multiplayer is invite-only for now';

/** With no team: a new one needs Pro, which Agentbox no longer sells, so joining one is the only way in. */
export const JOIN_BY_INVITE = 'Ask a teammate to invite you';

// Where inviting would be, for a team without Pro (20261121130000_team_features_need_pro.sql).
export const PRO_FOR_INVITES = 'Inviting people needs Pro, which is no longer sold.';
/** Said where a thread would go to or come from a teammate while the team has no Pro, or null while it has. */
export const sharingNeedsPro = (state: { pro?: boolean | null } | null | undefined): string | null =>
  (state?.pro === false ? 'Sharing threads needs Pro, which is no longer sold.' : null);

export const askWords = (email: string | null | undefined) => `Please let my team into multiplayer. My email is ${email ?? 'unknown'}.`;
