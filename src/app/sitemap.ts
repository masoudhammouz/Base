import type { MetadataRoute } from "next";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { categoryIsVisible, collectionIsVisible } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const [products, categories, pages, collections] = await Promise.all([
    db.select({ slug: schema.products.slug, updatedAt: schema.products.updatedAt }).from(schema.products).where(eq(schema.products.status, "active")),
    db.select({ slug: schema.categories.slug }).from(schema.categories).where(categoryIsVisible()),
    db.select({ slug: schema.pages.slug }).from(schema.pages).where(eq(schema.pages.isActive, true)),
    db.select({ slug: schema.collections.slug }).from(schema.collections).where(collectionIsVisible()),
  ]);
  const entry = (path: string, lastModified?: Date): MetadataRoute.Sitemap[number] => ({
    url: `${site}/ar${path}`,
    lastModified,
    alternates: { languages: { ar: `${site}/ar${path}`, en: `${site}/en${path}`, he: `${site}/he${path}`, "x-default": `${site}/ar${path}` } },
  });
  return [
    entry(""),
    entry("/shop"),
    ...categories.map((c) => entry(`/c/${c.slug}`)),
    ...collections.map((c) => entry(`/collections/${c.slug}`)),
    ...products.map((p) => entry(`/products/${p.slug}`, p.updatedAt)),
    ...pages.map((p) => entry(`/p/${p.slug}`)),
  ];
}
