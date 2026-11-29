"use client";

import { useState } from "react";
import { AdminNav } from "./admin-nav";

export function MobileAdminMenu({ role, storeName }: { role: "owner" | "admin" | "staff"; storeName: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="lg:hidden">
      <button type="button" aria-label="Menu" onClick={() => setOpen(true)} className="inline-flex items-center justify-center rounded-lg border p-2">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M3 6h18M3 12h18M3 18h18" />
        </svg>
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div className="relative h-full w-72 overflow-y-auto bg-white shadow-xl">
            <div className="flex items-center justify-between border-b px-5 py-4">
              <p className="font-bold text-primary">{storeName}</p>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="inline-flex items-center justify-center text-xl">
                ×
              </button>
            </div>
            <AdminNav role={role} onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}
    </div>
  );
}
