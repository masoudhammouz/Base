import type { ProviderFactory } from "./types";

/**
 * Default provider: no API. The admin hands the order to the driver and
 * (optionally) types the tracking number by hand on the order page.
 */
export const manualProvider: ProviderFactory = () => ({
  id: "manual",
  name: "Manual / يدوي",
  configKeys: [],
  async createShipment() {
    return { trackingNumber: null, status: "created" };
  },
});
