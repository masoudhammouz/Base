/**
 * Delivery-company integration contract.
 *
 * Every delivery company (its API) is wrapped in one "provider" that
 * implements this interface. The rest of the app only talks to this
 * interface, so switching companies = writing one new file + choosing it
 * in the admin settings. Nothing else changes.
 */

export type ShipmentInput = {
  orderNumber: number;
  customerName: string;
  phone: string;
  altPhone?: string | null;
  city?: string | null;
  address: string;
  /** The delivery company's own area code (shipping_zones.provider_zone_code). */
  zoneCode?: string | null;
  /** Cash the driver must collect from the customer (COD). */
  codAmount: string;
  itemsCount: number;
  description?: string;
  note?: string | null;
};

/** Normalized statuses we map every company's statuses onto. */
export type ShipmentStatus =
  | "created"
  | "picked_up"
  | "in_transit"
  | "out_for_delivery"
  | "delivered"
  | "returned"
  | "cancelled"
  | "unknown";

export type ShipmentResult = {
  trackingNumber: string | null;
  status: ShipmentStatus;
  labelUrl?: string | null;
  /** Raw provider response, stored in orders.shipment_payload for debugging. */
  raw?: unknown;
};

export type ProviderZone = { code: string; nameAr?: string; nameEn?: string; price?: string };

export interface ShippingProvider {
  id: string;
  name: string;
  /** Keys this provider needs in settings.shipping_provider_config (shown in admin). */
  configKeys: string[];
  createShipment(input: ShipmentInput): Promise<ShipmentResult>;
  getStatus?(trackingNumber: string): Promise<ShipmentStatus>;
  cancelShipment?(trackingNumber: string): Promise<void>;
  /** Import the company's areas so admin can map them to our shipping zones. */
  listZones?(): Promise<ProviderZone[]>;
}

export type ProviderFactory = (config: Record<string, string>) => ShippingProvider;
