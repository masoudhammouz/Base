import "server-only";

/** Bilingual label for Discord ("عربي · English"). Discord has no per-user Arabic locale, so both are shown. */
export const b = (ar: string, en: string) => `${ar} · ${en}`;

/** Escape Discord markdown in text that comes from customers or files. */
export function esc(v: unknown): string {
  return String(v ?? "")
    .replace(/[\\*_~`|>#\[\]()-]/g, (c) => `\\${c}`)
    .replace(/@/g, "@​"); // belt and braces: allowed_mentions is already empty
}

/** Cut to Discord's limits (field 1024, description 4096, title 256 …). */
export function cut(v: string, max: number): string {
  return v.length <= max ? v : `${v.slice(0, Math.max(0, max - 1))}…`;
}

/** Discord's own relative time, e.g. "5 minutes ago" in each viewer's language. */
export const ago = (d: Date | string | number) => `<t:${Math.floor(new Date(d).getTime() / 1000)}:R>`;

/** Ephemeral flag (only the person who clicked sees the reply). */
export const EPHEMERAL = 64;

/** Embed colors. */
export const COLOR = { amber: 0xf59e0b, blue: 0x3b82f6, green: 0x22c55e, red: 0xef4444, gray: 0x9ca3af } as const;

/** Who did it, for the history and the message: "Name (@user, 1234…)". */
export function actorLabel(user: { id: string; username?: string; global_name?: string | null }): string {
  const name = user.global_name || user.username || "?";
  return `${name} (@${user.username ?? "?"}, ${user.id})`.slice(0, 160);
}

/** Interaction user (guild: member.user, DM: user). */
export type DiscordUser = { id: string; username?: string; global_name?: string | null };
