"use client";

import { useActionState, useState } from "react";
import { useLocale } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useT } from "@/lib/use-t";
import { normalizePhone, phoneError } from "@/lib/utils";
import { SubmitButton } from "@/components/form";
import { loginCustomer, registerCustomer } from "../actions";

export function LoginForm() {
  const t = useT();
  const locale = useLocale();
  const next = useSearchParams().get("next") ?? "";
  const [state, action] = useActionState(loginCustomer, undefined);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="next" value={next} />
      <label className="block space-y-1 text-sm">
        <span className="font-medium">{t("رقم الهاتف أو الإيميل", "Phone or email")}</span>
        <input name="login" required dir="ltr" autoComplete="username" className="input" />
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">{t("كلمة المرور", "Password")}</span>
        <input name="password" type="password" required autoComplete="current-password" className="input" />
      </label>
      {state && !state.ok && (
        <p role="alert" className="text-sm text-red-600">
          {state.message === "rate" ? t("محاولات كثيرة، جرّب بعد شوي", "Too many attempts, try again later") : t("المعلومات غير صحيحة", "Wrong login details")}
        </p>
      )}
      <SubmitButton className="w-full">{t("دخول", "Log in")}</SubmitButton>
    </form>
  );
}

export function RegisterForm() {
  const t = useT();
  const locale = useLocale();
  const next = useSearchParams().get("next") ?? "";
  const [state, action] = useActionState(registerCustomer, undefined);
  // Browser check of the phone (the server checks again with the same rule).
  const [phoneBad, setPhoneBad] = useState(false);
  const err = (k: string) => {
    const e = k === "phone" && phoneBad ? "invalid" : state && !state.ok ? state.errors?.[k] : undefined;
    if (!e) return null;
    return (
      <span className="text-xs text-red-600">
        {k === "phone" ? phoneError(t) : t("قيمة غير صحيحة", "Invalid value")}
      </span>
    );
  };
  return (
    <form
      action={action}
      onSubmit={(e) => {
        const bad = !normalizePhone(String(new FormData(e.currentTarget).get("phone") ?? ""));
        setPhoneBad(bad);
        if (bad) e.preventDefault();
      }}
      className="space-y-4"
    >
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="next" value={next} />
      <label className="block space-y-1 text-sm">
        <span className="font-medium">{t("الاسم", "Name")}</span>
        <input name="name" required minLength={2} autoComplete="name" className="input" />
        {err("name")}
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">{t("رقم الهاتف", "Phone")}</span>
        <input name="phone" required type="tel" dir="ltr" autoComplete="tel" placeholder="059xxxxxxx" className="input" onChange={() => setPhoneBad(false)} />
        {err("phone")}
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">{t("الإيميل (اختياري، للإشعارات)", "Email (optional, for notifications)")}</span>
        <input name="email" type="email" dir="ltr" autoComplete="email" className="input" />
        {err("email")}
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">{t("كلمة المرور (6 أحرف أو أكثر)", "Password (6+ characters)")}</span>
        <input name="password" type="password" required minLength={6} autoComplete="new-password" className="input" />
        {err("password")}
      </label>
      {state && !state.ok && state.message && (
        <p role="alert" className="text-sm text-red-600">
          {state.message === "exists"
            ? t("ما قدرنا ننشئ الحساب بهالمعلومات. إذا عندك حساب، سجّل دخول.", "We couldn't create an account with these details. If you already have an account, log in.")
            : t("محاولات كثيرة، جرّب بعد شوي", "Too many attempts, try again later")}
        </p>
      )}
      <SubmitButton className="w-full">{t("إنشاء الحساب", "Create account")}</SubmitButton>
    </form>
  );
}
