"use client";

import { useActionState, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { useLocale } from "next-intl";
import { useT } from "@/lib/use-t";
import { ActionForm, FormMessage, SubmitButton } from "@/components/form";
import { closeSessionAction, startSessionAction, undoLast } from "./actions";

export function StartSessionForm({ defaultName }: { defaultName: string }) {
  const t = useT();
  const locale = useLocale();
  const [state, action] = useActionState(startSessionAction, undefined);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="locale" value={locale} />
      <label className="block space-y-1">
        <span className="text-sm font-medium">{t("اسم الجرد", "Stocktake name")}</span>
        <input name="name" defaultValue={defaultName} maxLength={120} className="input min-h-12 text-base" />
      </label>
      <SubmitButton className="min-h-14 w-full text-base">{t("ابدأ جرد جديد", "Start a new stocktake")}</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function UndoButton({ sessionId }: { sessionId: number }) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={busy}
        className="btn-secondary min-h-12"
        onClick={async () => {
          setBusy(true);
          const res = await undoLast(sessionId);
          setBusy(false);
          if (!res.ok) return setMsg({ text: res.message, error: true });
          const d = res.delta > 0 ? `+${res.delta}` : `−${Math.abs(res.delta)}`;
          setMsg({ text: `${t("تم التراجع", "Undone")}: ${d} · ${t(res.nameAr, res.nameEn)}${res.labelAr ? ` — ${t(res.labelAr, res.labelEn)}` : ""}` });
          router.refresh();
        }}
      >
        ↶ {t("تراجع عن آخر تغيير", "Undo last change")}
      </button>
      {msg && (
        <span role="status" className={`text-xs ${msg.error ? "text-red-600" : "text-green-700"}`}>
          {msg.text}
        </span>
      )}
    </div>
  );
}

export function CloseSessionForm({ sessionId }: { sessionId: number }) {
  const t = useT();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-danger min-h-12">
        {t("إنهاء الجرد", "Finish stocktake")}
      </button>
    );
  // Two-step confirm + 15 s timeout (ActionForm), no window.confirm: it can freeze phones.
  return (
    <ActionForm
      action={(fd) => closeSessionAction(undefined, fd)}
      confirmText={t("أكيد بدك تسكّر الجرد؟", "Close this stocktake?")}
      confirmLabel={t("تأكيد الإنهاء؟", "Confirm finish?")}
      successText={t("انسكّر الجرد", "Stocktake closed")}
      className="w-full space-y-2 rounded-xl border bg-white p-3"
    >
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="sessionId" value={sessionId} />
      <textarea name="note" rows={2} maxLength={500} placeholder={t("ملاحظة (اختياري)", "Note (optional)")} className="input" />
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className="btn-danger min-h-12">
          {t("إنهاء الجرد", "Finish stocktake")}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="btn-secondary min-h-12">
          {t("إلغاء", "Cancel")}
        </button>
      </div>
    </ActionForm>
  );
}
