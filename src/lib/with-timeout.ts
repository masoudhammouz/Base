/**
 * Give up waiting for a request after `ms` (default 15 s), so an admin button
 * can never stay disabled forever on a lost / stalled mobile connection. The
 * request itself may still finish on the server — the UI just stops waiting
 * and says so (⚠), and the buttons work again.
 */
export class TimeoutError extends Error {
  constructor() {
    super("timeout");
    this.name = "TimeoutError";
  }
}

export const REQUEST_TIMEOUT_MS = 15_000;

export function withTimeout<T>(p: Promise<T>, ms = REQUEST_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    p.finally(() => clearTimeout(timer)),
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new TimeoutError()), ms);
    }),
  ]);
}

/** How long a delete button stays in «تأكيد الحذف؟» mode, and the double-tap guard. */
export const CONFIRM_WINDOW_MS = 4_000;
export const DOUBLE_TAP_GUARD_MS = 400;
