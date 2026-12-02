import "server-only";

/** Escape text before putting it in an email's HTML (customer names, product names…). */
export function escapeHtml(v: string | number | null | undefined): string {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/**
 * Sends an email through Resend's HTTP API when RESEND_API_KEY is set.
 * Without a key it just logs — the shop works fine without email.
 */
export async function sendEmail(to: string, subject: string, html: string) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) {
    console.info(`[email skipped] to=${to} subject=${subject}`);
    return false;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, subject, html }),
    });
    if (!res.ok) console.error("[email failed]", res.status, await res.text());
    return res.ok;
  } catch (e) {
    console.error("[email failed]", e);
    return false;
  }
}
