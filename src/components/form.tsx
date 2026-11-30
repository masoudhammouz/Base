"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal, useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/use-t";
import { CONFIRM_WINDOW_MS, DOUBLE_TAP_GUARD_MS, TimeoutError, withTimeout } from "@/lib/with-timeout";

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

/**
 * A redirect() from a server action reaches the client as an error whose digest
 * is "NEXT_REDIRECT;<push|replace>;<url>;<status>;". Returns that target, or null.
 */
function redirectTarget(e: unknown): { url: string; replace: boolean } | null {
  const d = (e as { digest?: unknown } | null)?.digest;
  if (typeof d !== "string" || !d.startsWith("NEXT_REDIRECT;")) return null;
  const [, type, ...rest] = d.split(";");
  const url = rest.slice(0, -2).join(";"); // the URL itself may contain ";"
  return url ? { url, replace: type === "replace" } : null;
}

/** notFound() and other Next.js control-flow errors must bubble to the router. */
function isNextControlFlow(e: unknown) {
  const d = (e as { digest?: unknown } | null)?.digest;
  return typeof d === "string" && d.startsWith("NEXT_");
}

type Feedback = { ok: boolean; text: string; at: number } | null;

/**
 * A form posting to a plain server action `(fd) => void | ActionState`, with
 * the admin's standard feedback (same pattern as the product images manager):
 * - while saving, every control inside is disabled (no double taps) and a
 *   "Saving…" status shows;
 * - then "✓ Saved" (fades after a moment) or "⚠ <error>" (stays until the next try).
 * Redirects from the action (most admin actions redirect, also on errors with
 * ?error=…) navigate as before. Status is a fixed bar at the bottom, so tight
 * table-row forms keep their layout.
 */
export function ActionForm({
  action,
  children,
  className,
  id,
  confirmText,
  confirmLabel,
  successText,
}: {
  action: (fd: FormData) => unknown;
  children: ReactNode;
  className?: string;
  id?: string;
  /** Ask before submitting (deletes): the button turns into «تأكيد الحذف؟» for 4 s; this text is read to screen readers. */
  confirmText?: string;
  /** The armed button's label (default «تأكيد الحذف؟» / "Confirm delete?"). */
  confirmLabel?: string;
  /** Message after success (default "Saved"). */
  successText?: string;
}) {
  const t = useT();
  const router = useRouter();
  const saved = (): Feedback => ({ ok: true, text: successText ?? t("تم الحفظ", "Saved"), at: Date.now() });
  // Plain state, not useActionState/useTransition: Next runs a server action in its
  // own router transition, and React would hold back a transition update ("give
  // up after 15 s") until the request returns — on a lost mobile request, never.
  // Plain updates commit at once, so the timeout really frees the form.
  const [state, setState] = useState<Feedback>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const send = async (fd: FormData) => {
    busy.current = true;
    setPending(true);
    const result = await perform(fd);
    busy.current = false;
    setPending(false);
    setState(result);
  };
  const perform = async (fd: FormData): Promise<Feedback> => {
    try {
      // Never wait forever (lost mobile connection): after 15 s show ⚠ and re-enable the form.
      const res = (await withTimeout(Promise.resolve(action(fd)))) as ActionState | void;
      if (res && typeof res === "object" && "ok" in res && !res.ok) {
        return { ok: false, text: res.message ?? t("في حقول غير صحيحة، راجعها", "Some fields are invalid"), at: Date.now() };
      }
      if (res && typeof res === "object" && res.ok && res.message) return { ok: true, text: res.message, at: Date.now() };
      return saved();
    } catch (e) {
      // Most admin actions redirect — on success, and on errors with ?error=… (the
      // page then shows the details). Navigate ourselves so we can still report it.
      const to = redirectTarget(e);
      if (to) {
        if (to.replace) router.replace(to.url);
        else router.push(to.url);
        return /[?&]error=/.test(to.url)
          ? { ok: false, text: t("ما انحفظ — شوف الملاحظة بالصفحة", "Not saved — see the note on the page"), at: Date.now() }
          : saved();
      }
      if (isNextControlFlow(e)) {
        router.refresh(); // notFound() etc.: let the page show it
        return null;
      }
      if (e instanceof TimeoutError) {
        return {
          ok: false,
          text: t("ما وصل رد خلال 15 ثانية — تأكد من النت وحدّث الصفحة قبل ما تعيد", "No answer in 15 s — check your connection and reload before trying again"),
          at: Date.now(),
        };
      }
      return { ok: false, text: t("ما انحفظ — تأكد من النت وجرّب كمان مرة", "Not saved — check your connection and try again"), at: Date.now() };
    }
  };

  // While saving, disable every control of this form — including inputs placed
  // elsewhere with form="id" — and restore each one's own state afterwards.
  // (No wrapper element: that would break space-y-* / grid layouts of the form.)
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const form = ref.current;
    if (!form || !pending) return;
    const els = Array.from(form.elements).filter(
      (el): el is HTMLButtonElement | HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement => "disabled" in el && !(el as HTMLButtonElement).disabled,
    );
    els.forEach((el) => (el.disabled = true));
    return () => els.forEach((el) => (el.disabled = false));
  }, [pending]);

  // Two-step confirm instead of window.confirm (which can block or break the
  // pending state on iOS / Android): the first tap turns the button into
  // «تأكيد الحذف؟» for 4 s, a second tap submits. A second tap within 0.4 s is
  // a double tap, not a confirmation. The button comes from the caller, so it is
  // relabelled with data attributes + CSS (globals.css: [data-confirm-armed]).
  const armed = useRef<{ el: HTMLElement; at: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const [armedNow, setArmedNow] = useState(false);
  const disarm = () => {
    if (!armed.current) return;
    clearTimeout(armed.current.timer);
    delete armed.current.el.dataset.confirmArmed;
    armed.current.el.removeAttribute("data-confirm-label");
    armed.current = null;
    setArmedNow(false);
  };
  useEffect(() => disarm, []);

  return (
    <form
      ref={ref}
      id={id}
      className={className}
      aria-busy={pending || undefined}
      onSubmit={(e) => {
        e.preventDefault();
        if (busy.current) return; // already sending (double tap)
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | HTMLInputElement | null;
        const submit = () => {
          // Like a native submit: the form's fields + the button's name/value.
          const fd = new FormData(e.currentTarget);
          if (submitter?.name) fd.append(submitter.name, submitter.value);
          void send(fd);
        };
        if (!confirmText) return submit();
        const now = Date.now();
        const a = armed.current;
        if (a && now - a.at >= DOUBLE_TAP_GUARD_MS) {
          disarm(); // confirmed
          return submit();
        }
        if (a) return; // double tap right after arming: ignore
        const el = ((e.nativeEvent as SubmitEvent).submitter as HTMLElement | null) ?? e.currentTarget.querySelector<HTMLElement>("button[type=submit], button:not([type])");
        if (!el) return;
        el.dataset.confirmArmed = "";
        el.dataset.confirmLabel = confirmLabel ?? t("تأكيد الحذف؟", "Confirm delete?");
        armed.current = { el, at: now, timer: setTimeout(disarm, CONFIRM_WINDOW_MS) };
        setArmedNow(true);
      }}
    >
      {children}
      {armedNow && (
        <span role="alert" className="sr-only">
          {confirmText} {t("اكبس كمان مرة للتأكيد", "Tap again to confirm")}
        </span>
      )}
      <FormStatusBar pending={pending} state={state} />
    </form>
  );
}

/** Fixed status bar: "Saving…" → "✓ …" (auto-hides) or "⚠ …" (dismissable). */
function FormStatusBar({ pending, state }: { pending: boolean; state: Feedback }) {
  const t = useT();
  const [hiddenAt, setHiddenAt] = useState(0);
  useEffect(() => {
    if (!state?.ok) return;
    const id = setTimeout(() => setHiddenAt(state.at), 2500);
    return () => clearTimeout(id);
  }, [state]);
  const show = pending || (state && state.at !== hiddenAt);
  // Only ever shown after a user action (client side), so a portal is hydration-safe.
  if (!show || typeof document === "undefined") return null;
  const tone = pending ? "bg-neutral-900" : state!.ok ? "bg-green-700" : "bg-red-600";
  return createPortal(
    <div
      role="status"
      aria-live="polite"
      className={`fixed inset-x-3 bottom-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl px-4 py-2 text-base font-medium text-white shadow-lg ${tone} print:hidden`}
    >
      <span className="py-1.5">{pending ? t("جارٍ الحفظ…", "Saving…") : state!.ok ? `✓ ${state!.text}` : `⚠ ${state!.text}`}</span>
      {!pending && !state!.ok && (
        <button type="button" onClick={() => setHiddenAt(state!.at)} aria-label={t("إغلاق", "Close")} className="-me-2 min-h-11 min-w-11 text-xl">
          ×
        </button>
      )}
    </div>,
    document.body,
  );
}

/** A small form posting to a server action with a two-step confirm (deletes): tap, then «تأكيد الحذف؟». */
export function ConfirmForm({
  action,
  children,
  confirmText,
  className = "",
}: {
  action: (fd: FormData) => unknown;
  children: ReactNode;
  confirmText: string;
  className?: string;
}) {
  return (
    <ActionForm action={action} confirmText={confirmText} className={className}>
      {children}
    </ActionForm>
  );
}
