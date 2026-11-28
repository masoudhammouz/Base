import { createNavigation } from "next-intl/navigation";
import { routing } from "./routing";

// Locale-aware versions of Link / redirect / router.
export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);
