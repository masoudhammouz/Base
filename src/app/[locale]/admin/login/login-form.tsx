"use client";

import { useActionState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useT } from "@/lib/use-t";
import { useSearchParams } from "next/navigation";
import { login } from "./actions";

export function LoginForm() {
  const t = useTranslations("admin.login");
  const locale = useLocale();
  const next = useSearchParams().get("next") ?? "";
  const [state, action, pending] = useActionState(login, undefined);
  const tt = useT();

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="next" value={next} />
      <label className="block space-y-1">
        <span className="text-sm font-medium">{t("email")}</span>
        <input name="email" type="email" defaultValue={state?.email} required autoComplete="username" dir="ltr" className="input" />
      </label>
      <label className="block space-y-1">
        <span className="text-sm font-medium">{t("password")}</span>
        <input name="password" type="password" required autoComplete="current-password" dir="ltr" className="input" />
      </label>
      {state?.error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {t(state.error)}
        </p>
      )}
      <button type="submit" disabled={pending} className="btn-primary w-full">
        {pending ? tt("جارٍ الدخول…", "Logging in…") : t("submit")}
      </button>
    </form>
  );
}
