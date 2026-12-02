"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AuthError, hasRole, requireUser, type Role } from "@/lib/auth";
import type { ActionState } from "@/lib/action-types";
import { tr, type T } from "@/lib/t";
import { bostaEnabled } from "@/lib/bosta/client";
import { refreshAllBostaStatuses, refreshBostaStatus, saveBostaLocation, sendOrderToBosta, type BostaResult } from "@/lib/bosta/orders";
import { syncBostaAreas } from "@/lib/bosta/sync";
import { invalidateBosta } from "@/lib/bosta/checkout";
import { applyBostaStatusToAll, bostaStatusKey } from "@/lib/bosta/statuses";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { formDataObject } from "@/lib/utils";

const tOf = (fd: FormData) => tr(fd.get("locale") === "en" ? "en" : "ar");

/** Role + "Bosta configured" check shared by every action. */
async function guard(fd: FormData, role: Role): Promise<ActionState | null> {
  const t = tOf(fd);
  try {
    await requireUser(role);
  } catch (e) {
    if (e instanceof AuthError) return { ok: false, message: t("غير مسموح", "Not allowed") };
    throw e;
  }
  if (!bostaEnabled()) return { ok: false, message: t("ربط بوسطة غير مفعّل", "Bosta is not configured") };
  return null;
}

const refresh = () => revalidatePath("/[locale]/admin/(panel)", "layout");

function resultMessage(r: BostaResult, t: T): string {
  if (r.ok) return r.message ?? t("تم", "Done");
  switch (r.code) {
    case "not_found":
      return t("الطلب مش موجود", "Order not found");
    case "status":
      return t("بس الطلبات المؤكدة بتنبعت لبوسطة", "Only confirmed orders can be sent to Bosta");
    case "sent":
      return t("الطلب انبعت لبوسطة من قبل", "This order was already sent to Bosta");
    case "location":
      return t("اختار منطقة ومنطقة فرعية صحيحة من بوسطة", "Choose a valid Bosta area and sub-area");
    case "no_ref":
      return t("ما في رقم بوسطة لهالطلب", "This order has no Bosta ID");
    case "bosta":
      return r.noAnswer
        ? t(
            `ما وصل رد من بوسطة (${r.message}). افحص لوحة بوسطة (المرجع = رقم الطلب) قبل ما تعيد الإرسال.`,
            `No answer from Bosta (${r.message}). Check the Bosta panel (reference = order number) before sending again.`,
          )
        : t(`بوسطة: ${r.message}`, `Bosta: ${r.message}`);
  }
}

const id = z.coerce.number().int().positive();

export async function syncBostaAreasAction(fd: FormData): Promise<ActionState> {
  const denied = await guard(fd, "admin");
  if (denied) return denied;
  const t = tOf(fd);
  try {
    const r = await syncBostaAreas();
    invalidateBosta();
    refresh();
    return { ok: true, message: t(`تمت المزامنة: ${r.areas} منطقة، ${r.subAreas} منطقة فرعية`, `Synced: ${r.areas} areas, ${r.subAreas} sub-areas`) };
  } catch (e) {
    console.error("[bosta] sync failed:", e);
    return { ok: false, message: t(`فشلت المزامنة: ${(e as Error).message}`, `Sync failed: ${(e as Error).message}`) };
  }
}

const MapSchema = z.object({
  city: z.string().trim().min(1).max(120),
  area: z.string().trim().max(120).default(""),
  bostaArea: z.string().trim().regex(/^\d*$/),
  bostaSubArea: z.string().trim().regex(/^\d*$/).default(""),
});

export async function saveBostaLocationAction(fd: FormData): Promise<ActionState> {
  const denied = await guard(fd, "admin");
  if (denied) return denied;
  const t = tOf(fd);
  const v = MapSchema.safeParse(formDataObject(fd));
  if (!v.success) return { ok: false, message: t("بيانات غير صحيحة", "Invalid data") };
  const areaId = v.data.bostaArea ? Number(v.data.bostaArea) : null;
  const subAreaId = areaId && v.data.bostaSubArea ? Number(v.data.bostaSubArea) : null;
  await saveBostaLocation(v.data.city, v.data.area, areaId, subAreaId);
  refresh();
  return { ok: true, message: areaId ? t("تم الربط", "Linked") : t("تم إلغاء الربط", "Link removed") };
}

const SendSchema = z.object({
  id,
  bostaArea: z.string().trim(),
  bostaSubArea: z.string().trim(),
  remember: z.string().optional(),
});

export async function sendToBostaAction(fd: FormData): Promise<ActionState> {
  const denied = await guard(fd, "staff");
  if (denied) return denied;
  const t = tOf(fd);
  const v = SendSchema.safeParse(formDataObject(fd));
  if (!v.success) return { ok: false, message: t("بيانات غير صحيحة", "Invalid data") };
  const areaId = Number(v.data.bostaArea);
  const subAreaId = Number(v.data.bostaSubArea);
  if (!Number.isInteger(areaId) || areaId <= 0 || !Number.isInteger(subAreaId) || subAreaId <= 0) {
    return { ok: false, message: t("لازم تختار منطقة بوسطة ومنطقة فرعية قبل الإرسال", "Choose a Bosta area and sub-area before sending") };
  }
  const r = await sendOrderToBosta(v.data.id, { areaId, subAreaId });
  // "Remember" links this order's city + neighbourhood — admins only (the mapping screen is admin+).
  if (r.ok && v.data.remember === "1" && hasRole(await requireUser("staff"), "admin")) {
    const city = String(fd.get("city") ?? "").slice(0, 120);
    if (city.trim()) await saveBostaLocation(city, String(fd.get("area") ?? "").slice(0, 120), areaId, subAreaId);
  }
  refresh();
  if (r.ok && r.unsaved) {
    return {
      ok: false,
      message: t(
        `انبعت لبوسطة (رقم ${r.message}) بس ما انحفظ الرد عندنا. تحقق من لوحة بوسطة وما تبعته مرة تانية.`,
        `Sent to Bosta (ID ${r.message}) but the answer wasn't saved here. Check the Bosta panel and don't send it again.`,
      ),
    };
  }
  return r.ok ? { ok: true, message: t(`انبعت لبوسطة ✓ (رقم ${r.message})`, `Sent to Bosta ✓ (ID ${r.message})`) } : { ok: false, message: resultMessage(r, t) };
}

export async function refreshBostaStatusAction(fd: FormData): Promise<ActionState> {
  const denied = await guard(fd, "staff");
  if (denied) return denied;
  const t = tOf(fd);
  const v = id.safeParse(fd.get("id"));
  if (!v.success) return { ok: false, message: t("بيانات غير صحيحة", "Invalid data") };
  const r = await refreshBostaStatus(v.data);
  refresh();
  return r.ok ? { ok: true, message: t(`الحالة: ${r.message}`, `Status: ${r.message}`) } : { ok: false, message: resultMessage(r, t) };
}

export async function refreshAllBostaAction(fd: FormData): Promise<ActionState> {
  const denied = await guard(fd, "staff");
  if (denied) return denied;
  const t = tOf(fd);
  const r = await refreshAllBostaStatuses();
  refresh();
  if (!r.total) return { ok: true, message: t("ما في طلبات بوسطة مفتوحة", "No open Bosta orders") };
  const msg = t(`تحدّث ${r.ok} من ${r.total}`, `Updated ${r.ok} of ${r.total}`) + (r.failed ? t(` · فشل ${r.failed}`, ` · ${r.failed} failed`) : "");
  return { ok: r.failed === 0, message: msg };
}

const AreaZoneSchema = z.object({ areaId: id, zoneId: z.string().trim().regex(/^\d*$/) });

/** Delivery zone (price) for one Bosta area; empty = not offered at checkout. */
export async function saveBostaAreaZoneAction(fd: FormData): Promise<ActionState> {
  const denied = await guard(fd, "admin");
  if (denied) return denied;
  const t = tOf(fd);
  const v = AreaZoneSchema.safeParse(formDataObject(fd));
  if (!v.success) return { ok: false, message: t("بيانات غير صحيحة", "Invalid data") };
  const zoneId = v.data.zoneId ? Number(v.data.zoneId) : null;
  if (zoneId && !(await db.query.shippingZones.findFirst({ where: eq(schema.shippingZones.id, zoneId), columns: { id: true } }))) {
    return { ok: false, message: t("منطقة التوصيل مش موجودة", "Delivery zone not found") };
  }
  await db.update(schema.bostaAreas).set({ shippingZoneId: zoneId }).where(eq(schema.bostaAreas.bostaId, v.data.areaId));
  invalidateBosta();
  refresh();
  return { ok: true };
}

const StatusMapSchema = z.object({
  bostaStatus: z.string().trim().min(1).max(120),
  // "" = unmapped (no change, still listed as new) · "none" = no change · or one of our statuses.
  orderStatus: z.union([z.literal(""), z.literal("none"), z.enum(schema.orderStatus.enumValues)]),
});

/** Bosta status → our order status; applied right away to open orders in that Bosta status. */
export async function saveBostaStatusMapAction(fd: FormData): Promise<ActionState> {
  const denied = await guard(fd, "admin");
  if (denied) return denied;
  const t = tOf(fd);
  const v = StatusMapSchema.safeParse(formDataObject(fd));
  if (!v.success) return { ok: false, message: t("بيانات غير صحيحة", "Invalid data") };
  const key = bostaStatusKey(v.data.bostaStatus);
  const reviewed = v.data.orderStatus !== "";
  const orderStatus = v.data.orderStatus === "" || v.data.orderStatus === "none" ? null : v.data.orderStatus;
  await db
    .insert(schema.bostaStatusMap)
    .values({ bostaStatus: key, orderStatus, reviewed })
    .onConflictDoUpdate({ target: schema.bostaStatusMap.bostaStatus, set: { orderStatus, reviewed } });
  const changed = orderStatus ? await applyBostaStatusToAll(key) : 0;
  refresh();
  return { ok: true, message: changed ? t(`تم الحفظ · تحدّث ${changed} طلب`, `Saved · ${changed} orders updated`) : t("تم الحفظ", "Saved") };
}
