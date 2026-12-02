/**
 * Delivery address: the same rules everywhere (checkout, saved addresses,
 * manual and exchange orders). Pure — safe in client and server code.
 *
 *   zone (shipping zone)  required (checked by each form)
 *   city                  المدينة / البلدة              required
 *   area                  الحي / المنطقة                required
 *   address               تفاصيل العنوان (street, building, landmark)  required, ≥ 5 chars
 *
 * Orders placed before `area` existed keep their whole address text in
 * `address` and an empty `area`; every display handles both.
 */
import { z } from "zod";

export const ADDRESS_MIN = { city: 2, area: 2, address: 5 } as const;

export const addressFields = {
  city: z.string().trim().min(ADDRESS_MIN.city).max(120),
  area: z.string().trim().min(ADDRESS_MIN.area).max(120),
  address: z.string().trim().min(ADDRESS_MIN.address).max(500),
};

export type AddressField = keyof typeof addressFields;
export const ADDRESS_FIELDS = Object.keys(addressFields) as AddressField[];

/** Fields that fail the rules (client-side check before submitting; the server checks again). */
export function addressProblems(v: { city?: string | null; area?: string | null; address?: string | null }): AddressField[] {
  return ADDRESS_FIELDS.filter((k) => !addressFields[k].safeParse(v[k] ?? "").success);
}

type T = (ar: string, en: string) => string;

/** The message shown next to a field that's missing or too short. */
export function addressError(field: AddressField, t: T): string {
  switch (field) {
    case "city":
      return t("اكتب المدينة أو البلدة", "Enter your city or town");
    case "area":
      return t("اكتب الحي أو المنطقة", "Enter your neighbourhood or area");
    case "address":
      return t("اكتب تفاصيل العنوان: الشارع، البناية، علامة مميزة (5 أحرف على الأقل)", "Add the address details: street, building, landmark (at least 5 characters)");
  }
}

/** Labels, the same on every form and printout. */
export function addressLabels(t: T) {
  return {
    zone: t("منطقة التوصيل", "Delivery zone"),
    city: t("المدينة / البلدة", "City / town"),
    area: t("الحي / المنطقة", "Neighbourhood / area"),
    address: t("تفاصيل العنوان", "Address details"),
    addressHint: t("الشارع، البناية، علامة مميزة", "Street, building, landmark"),
    notes: t("ملاحظات للتوصيل (اختياري)", "Delivery notes (optional)"),
    /** Bosta checkout only. */
    fullAddress: t("العنوان الكامل", "Full address"),
    customerAddress: t("عنوان الزبون", "Customer address"),
  };
}

/** "city — area" for one-line displays (skips empty parts). */
export function cityArea(o: { city?: string | null; area?: string | null }): string {
  return [o.city, o.area].map((x) => x?.trim()).filter(Boolean).join(" — ");
}

/** One line: zone — city — area — details (WhatsApp message, lists). */
export function addressLine(o: { city?: string | null; area?: string | null; address: string }, zoneName?: string | null): string {
  return [zoneName, o.city, o.area, o.address].map((x) => x?.trim()).filter(Boolean).join(" — ");
}
