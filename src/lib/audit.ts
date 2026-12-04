/**
 * Security / audit log: one JSON line per event in the server logs (Vercel → Logs),
 * e.g. `[audit] {"event":"admin.login.failed","email":"…","ip":"…"}`.
 * NEVER pass passwords, password hashes, tokens, cookies or API keys.
 * Customer phones/emails are masked; admin emails are logged as is (few, known accounts).
 */
type Value = string | number | boolean | null | undefined;

export function audit(event: string, details: Record<string, Value> = {}, level: "info" | "warn" = "info") {
  const line = `[audit] ${JSON.stringify({ event, ...details })}`;
  if (level === "warn") console.warn(line);
  else console.info(line);
}

/** 0599123456 → 05******56, ali@example.com → a***@example.com */
export function maskContact(v: string | null | undefined): string {
  const s = String(v ?? "");
  const at = s.indexOf("@");
  if (at > 0) return `${s[0]}***${s.slice(at)}`;
  return s.length > 4 ? `${s.slice(0, 2)}${"*".repeat(s.length - 4)}${s.slice(-2)}` : "***";
}
