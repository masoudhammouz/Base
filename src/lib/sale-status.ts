/** Admin status of a sale: running / scheduled / ended / off. */
export type SaleStatus = "running" | "scheduled" | "ended" | "off";

export function saleStatus(s: { isActive: boolean; startsAt: Date; endsAt: Date | null }, now = new Date()): SaleStatus {
  if (!s.isActive) return "off";
  if (s.endsAt && s.endsAt <= now) return "ended";
  if (s.startsAt > now) return "scheduled";
  return "running";
}

export const SALE_STATUS: Record<SaleStatus, { ar: string; en: string; color: "green" | "blue" | "gray" | "red" }> = {
  running: { ar: "شغّال", en: "Running", color: "green" },
  scheduled: { ar: "مجدول", en: "Scheduled", color: "blue" },
  ended: { ar: "انتهى", en: "Ended", color: "gray" },
  off: { ar: "متوقف", en: "Off", color: "red" },
};
