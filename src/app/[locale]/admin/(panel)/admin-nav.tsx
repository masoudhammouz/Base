"use client";

import { Link, usePathname } from "@/i18n/navigation";
import { useT } from "@/lib/use-t";

type Role = "owner" | "admin" | "staff";
type Item = { href: string; ar: string; en: string; min?: Role };
type Group = { ar: string; en: string; items: Item[] };

const GROUPS: Group[] = [
  {
    ar: "",
    en: "",
    items: [
      { href: "/admin", ar: "الرئيسية", en: "Dashboard" },
      { href: "/admin/orders", ar: "الطلبات", en: "Orders" },
      { href: "/admin/customers", ar: "الزبائن", en: "Customers" },
    ],
  },
  {
    ar: "الكتالوج",
    en: "Catalog",
    items: [
      { href: "/admin/products", ar: "المنتجات", en: "Products", min: "admin" },
      { href: "/admin/categories", ar: "التصنيفات", en: "Categories", min: "admin" },
      { href: "/admin/collections", ar: "المجموعات", en: "Collections", min: "admin" },
      { href: "/admin/attributes", ar: "المقاسات والألوان", en: "Sizes & colors", min: "admin" },
    ],
  },
  {
    ar: "المخزن",
    en: "Warehouse",
    items: [
      { href: "/admin/inventory", ar: "الكميات", en: "Stock" },
      { href: "/admin/stocktake", ar: "الجرد", en: "Stocktake" },
      { href: "/admin/purchases", ar: "استلام بضاعة", en: "Purchases" },
      { href: "/admin/suppliers", ar: "الموردين", en: "Suppliers" },
      { href: "/admin/back-in-stock", ar: "طلبات التوفر", en: "Restock requests" },
    ],
  },
  {
    ar: "التسويق والمحتوى",
    en: "Marketing & content",
    items: [
      { href: "/admin/sales", ar: "التخفيضات", en: "Sales", min: "admin" },
      { href: "/admin/coupons", ar: "الكوبونات", en: "Coupons", min: "admin" },
      { href: "/admin/home", ar: "الصفحة الرئيسية", en: "Home page", min: "admin" },
      { href: "/admin/banners", ar: "البنرات", en: "Banners", min: "admin" },
      { href: "/admin/pages", ar: "الصفحات", en: "Pages", min: "admin" },
    ],
  },
  {
    ar: "الإدارة",
    en: "Management",
    items: [
      { href: "/admin/reports", ar: "التقارير", en: "Reports", min: "admin" },
      { href: "/admin/shipping", ar: "مناطق التوصيل", en: "Shipping zones", min: "admin" },
      { href: "/admin/users", ar: "المستخدمين", en: "Users", min: "owner" },
      { href: "/admin/settings", ar: "الإعدادات", en: "Settings", min: "admin" },
    ],
  },
];

const rank: Record<Role, number> = { staff: 1, admin: 2, owner: 3 };

export function AdminNav({ role, horizontal = false, onNavigate }: { role: Role; horizontal?: boolean; onNavigate?: () => void }) {
  const t = useT();
  const pathname = usePathname();

  return (
    <nav className={horizontal ? "flex gap-1 overflow-x-auto p-2" : "flex flex-col gap-4 p-3"}>
      {GROUPS.map((g, gi) => {
        const items = g.items.filter((i) => rank[role] >= rank[i.min ?? "staff"]);
        if (!items.length) return null;
        return (
          <div key={gi} className={horizontal ? "flex gap-1" : "flex flex-col gap-0.5"}>
            {!horizontal && g.ar && <p className="px-3 pb-1 text-[11px] font-semibold uppercase text-neutral-400">{t(g.ar, g.en)}</p>}
            {items.map((item) => {
              const active = item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm transition ${
                    active ? "bg-primary text-white" : "text-neutral-700 hover:bg-neutral-100"
                  }`}
                >
                  {t(item.ar, item.en)}
                </Link>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}
