/**
 * Mobile numbers (Palestine and Israel): 05XXXXXXXX, 10 digits. Also accepted with
 * the country code +970 / +972 / 00970 / 00972 (spaces and dashes ignored), and
 * turned into 05XXXXXXXX. Anything else (landlines, short numbers) → null.
 * Used by the browser checks and the server, so both follow the same rule.
 */
export function normalizePhone(input: string): string | null {
  let d = (input ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("970") || d.startsWith("972")) {
    d = d.slice(3);
    if (!d.startsWith("0")) d = "0" + d;
  }
  return /^05\d{8}$/.test(d) ? d : null;
}

/** The message shown when a phone number is rejected by normalizePhone(). */
export function phoneError(t: (ar: string, en: string) => string): string {
  return t(
    "رقم الجوال لازم يبلّش بـ 05 ويكون 10 أرقام (مثل 0591234567)، أو مع +970 / +972",
    "The mobile number must start with 05 and have 10 digits (e.g. 0591234567), or use +970 / +972",
  );
}

/** URL-safe slug that keeps Arabic letters. */
export function slugify(input: string): string {
  return input
    .toString()
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

export function toNumber(v: string | number | null | undefined): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/** Round to 2 decimals and return a DB money string. */
export function money(n: number): string {
  return (Math.round(n * 100) / 100).toFixed(2);
}

export function formatPrice(amount: string | number, currency: string, locale: string) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-u-nu-latn" : locale === "he" ? "he-IL" : "en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: Number(amount) % 1 === 0 ? 0 : 2,
  }).format(Number(amount));
}

export function formatDate(d: Date | string | null | undefined, locale: string, withTime = true) {
  if (!d) return "";
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-u-nu-latn" : locale === "he" ? "he-IL" : "en-GB", {
    dateStyle: "medium",
    ...(withTime ? { timeStyle: "short" } : {}),
    timeZone: "Asia/Hebron",
  }).format(new Date(d));
}

export function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

/** WhatsApp click-to-chat link. */
export function waLink(phone: string, text?: string) {
  let d = phone.replace(/\D/g, "");
  if (d.startsWith("0")) d = "970" + d.slice(1);
  return `https://wa.me/${d}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

export function formDataObject(fd: FormData) {
  const o: Record<string, string> = {};
  fd.forEach((v, k) => {
    if (typeof v === "string") o[k] = v;
  });
  return o;
}
