import { getLocale } from "next-intl/server";
import { NotFound as NotFoundSlot } from "@/custom/NotFound";

export default async function NotFound() {
  return <NotFoundSlot locale={await getLocale()} />;
}
