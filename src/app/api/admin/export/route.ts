import { and, asc, desc, eq, gte, lte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { q as qcol } from "@/db/qualify";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { sessionSummary } from "@/lib/stocktake";

function csv(rows: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    // Prevent spreadsheet formula injection.
    const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return "﻿" + rows.map((r) => r.map(esc).join(",")).join("\n");
}

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const url = new URL(req.url);
  const type = url.searchParams.get("type");
  const showCost = hasRole(user, "admin");
  let body = "";

  if (type === "orders") {
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    const conds = [];
    if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) conds.push(gte(schema.orders.createdAt, new Date(`${from}T00:00:00`)));
    if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) conds.push(lte(schema.orders.createdAt, new Date(`${to}T23:59:59`)));
    const rows = await db
      .select({ o: schema.orders, zone: schema.shippingZones.nameAr })
      .from(schema.orders)
      .leftJoin(schema.shippingZones, eq(schema.shippingZones.id, schema.orders.shippingZoneId))
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(desc(schema.orders.createdAt))
      .limit(20000);
    body = csv([
      ["order", "date", "status", "source", "customer", "phone", "zone", "city", "area", "address", "subtotal", "discount", "shipping", "total", "coupon", "tracking", "cod_collected"],
      ...rows.map(({ o, zone }) => [
        o.orderNumber,
        o.createdAt.toISOString(),
        o.status,
        o.source,
        o.customerName,
        o.phone,
        zone,
        o.city,
        o.area,
        o.address,
        o.subtotal,
        o.discount,
        o.shippingFee,
        o.total,
        o.couponCode,
        o.shipmentTrackingNumber,
        o.codCollectedAt ? o.codCollectedAt.toISOString() : "",
      ]),
    ]);
  } else if (type === "inventory") {
    const label = sql<string>`(select string_agg(av.value_ar, ' / ' order by a.sort_order) from ${schema.variantAttributeValues} vav join ${schema.attributeValues} av on av.id = vav.attribute_value_id join ${schema.attributes} a on a.id = av.attribute_id where vav.variant_id = ${qcol(schema.productVariants)})`;
    const rows = await db
      .select({ v: schema.productVariants, p: schema.products, label })
      .from(schema.productVariants)
      .innerJoin(schema.products, eq(schema.products.id, schema.productVariants.productId))
      .orderBy(asc(schema.products.nameAr), asc(schema.productVariants.id));
    body = csv([
      ["sku", "product", "variant", "stock", "price", ...(showCost ? ["cost"] : []), "active"],
      ...rows.map(({ v, p, label: l }) => [v.sku, p.nameAr, l, v.stockQuantity, v.price ?? p.price, ...(showCost ? [v.costPrice ?? p.costPrice] : []), v.isActive ? 1 : 0]),
    ]);
  } else if (type === "customers") {
    const rows = await db
      .select({
        c: schema.customers,
        orders: sql<number>`(select count(*)::int from ${schema.orders} o where o.customer_id = ${qcol(schema.customers)})`,
        spent: sql<string>`(select coalesce(sum(total),0) from ${schema.orders} o where o.customer_id = ${qcol(schema.customers)} and o.status not in ('cancelled','returned'))`,
      })
      .from(schema.customers)
      .orderBy(desc(schema.customers.createdAt));
    body = csv([
      ["name", "phone", "email", "orders", "spent", "registered", "blocked", "created"],
      ...rows.map(({ c, orders, spent }) => [c.name, c.phone, c.email, orders, spent, c.passwordHash ? 1 : 0, c.isBlocked ? 1 : 0, c.createdAt.toISOString()]),
    ]);
  } else if (type === "stocktake") {
    const sid = Number(url.searchParams.get("session"));
    if (!Number.isInteger(sid) || sid <= 0) return new Response("Bad session", { status: 400 });
    const { rows } = await sessionSummary(sid);
    body = csv([
      ["sku", "product", "variant", "change", "stock_now", ...(showCost ? ["unit_cost", "value_diff"] : [])],
      ...rows.map((r) => [
        r.sku,
        r.nameAr,
        r.labelAr,
        r.net,
        r.stock,
        ...(showCost ? [r.cost, r.cost ? (r.net * Number(r.cost)).toFixed(2) : ""] : []),
      ]),
    ]);
  } else {
    return new Response("Unknown type", { status: 400 });
  }

  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${type}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
