import { registerHebrew } from "@/lib/t";
import heUi from "../messages/he-ui.json";

/** Runs once per server instance, before any request: the Hebrew UI dictionary for tr() (src/lib/t.ts). */
export function register() {
  registerHebrew(heUi);
}
