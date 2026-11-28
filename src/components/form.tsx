"use client";

import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";
import { useT } from "@/lib/use-t";

import type { ActionState } from "@/lib/action-types";
export type { ActionState };

export function SubmitButton({ children, className = "", variant = "primary" }: { children?: ReactNode; className?: string; variant?: "primary" | "secondary" | "danger" }) {
  const { pending } = useFormStatus();
  const t = useT();
  const cls = variant === "primary" ? "btn-primary" : variant === "danger" ? "btn-danger" : "btn-secondary";
  return (
    <button type="submit" disabled={pending} className={`${cls} ${className}`}>
      {pending ? t("جارٍ الحفظ…", "Saving…") : (children ?? t("حفظ", "Save"))}
    </button>
  );
}

export function FormMessage({ state }: { state: ActionState }) {
  const t = useT();
  if (!state) return null;
  if (state.ok)
    return <span className="text-sm text-green-700">✓ {state.message ?? t("تم الحفظ", "Saved")}</span>;
  return (
    <span role="alert" className="text-sm text-red-600">
      {state.message ?? t("في حقول غير صحيحة، راجعها", "Some fields are invalid")}
    </span>
  );
}

export function FieldError({ state, name }: { state: ActionState; name: string }) {
  const msg = state && !state.ok ? state.errors?.[name] : undefined;
  return msg ? <span className="block text-xs text-red-600">{msg}</span> : null;
}

/** A small form posting to a server action with a confirm() prompt. */
export function ConfirmForm({
  action,
  children,
  confirmText,
  className = "",
}: {
  action: (fd: FormData) => void | Promise<void>;
  children: ReactNode;
  confirmText: string;
  className?: string;
}) {
  return (
    <form
      action={action}
      className={className}
      onSubmit={(e) => {
        if (!window.confirm(confirmText)) e.preventDefault();
      }}
    >
      {children}
    </form>
  );
}
