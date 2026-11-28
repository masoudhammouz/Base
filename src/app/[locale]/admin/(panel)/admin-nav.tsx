"use client";

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";

type Item = { key: string; href: string; ready: boolean };

// Flip `ready` to true as each phase is built.
const ITEMS: Item[] = [
  { key: "dashboard", href: "/admin", ready: true },
  { key: "products", href: "/admin/products", ready: false },
  { key: "inventory", href: "/admin/inventory", ready: false },
  { key: "orders", href: "/admin/orders", ready: false },
  { key: "shipping", href: "/admin/shipping", ready: false },
  { key: "customers", href: "/admin/customers", ready: false },
  { key: "settings", href: "/admin/settings", ready: true },
];

export function AdminNav({ horizontal = false }: { horizontal?: boolean }) {
  const t = useTranslations("admin.nav");
  const tc = useTranslations("common");
  const pathname = usePathname();

  return (
    <nav className={horizontal ? "flex gap-1 overflow-x-auto p-2" : "flex flex-col gap-1 p-3"}>
      {ITEMS.map((item) => {
        const active = item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
        if (!item.ready) {
          return (
            <span key={item.key} className="flex items-center justify-between whitespace-nowrap rounded-lg px-3 py-2 text-sm text-neutral-400">
              {t(item.key)}
              {!horizontal && <span className="text-[10px]">{tc("soon")}</span>}
            </span>
          );
        }
        return (
          <Link
            key={item.key}
            href={item.href}
            className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm transition ${
              active ? "bg-primary text-white" : "text-neutral-700 hover:bg-neutral-100"
            }`}
          >
            {t(item.key)}
          </Link>
        );
      })}
    </nav>
  );
}
