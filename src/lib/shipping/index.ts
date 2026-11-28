import "server-only";
import { getSettings } from "@/lib/settings";
import { manualProvider } from "./manual";
import type { ProviderFactory, ShippingProvider } from "./types";

/**
 * Register delivery-company adapters here.
 * To add a company: create ./<company>.ts implementing ShippingProvider,
 * then add it to this map. It will appear in the admin shipping settings.
 */
export const providers: Record<string, ProviderFactory> = {
  manual: manualProvider,
};

export async function getShippingProvider(): Promise<ShippingProvider> {
  const s = await getSettings();
  const factory = providers[s.shippingProvider] ?? providers.manual;
  return factory(s.shippingProviderConfig ?? {});
}

export type * from "./types";
