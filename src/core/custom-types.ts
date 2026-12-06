/**
 * Props contracts for the storefront slots in `src/custom/`.
 *
 * Core (the template) fetches all data and passes it in, already localized
 * where that makes sense. A custom slot never queries the database and never
 * computes prices: it only renders what it gets. These types belong to core —
 * import them in your custom files, never redefine them there.
 *
 * Slot files (each has a default that renders the Base look):
 *   fonts.ts · theme.css · Header · AnnouncementBar · Footer · HomePage ·
 *   ProductCard · CategoryHeader · ProductHeroExtras · VariantPicker ·
 *   AddToCartFeedback · EmptyCart · NotFound · Loader · ThemeToggle · SizeAssistant
 * Store hooks with a safe default: home-extra.tsx · options.ts (on/off settings).
 *
 * Server slots (Header, AnnouncementBar, Footer, HomePage, ProductCard,
 * CategoryHeader, NotFound) are Server Components: no hooks unless you
 * render a client component of your own inside.
 * Client slots (ProductHeroExtras, VariantPicker, AddToCartFeedback,
 * EmptyCart, Loader, SizeAssistant) render inside client components: hooks are fine.
 */
import type { ReactNode } from "react";
import type { CategoryNode, ProductDetail } from "@/lib/catalog";
import type { PublicSettings } from "@/lib/settings";
import type { DisplayPrice } from "@/lib/display-price";
import type { LowStockHint } from "@/lib/low-stock";
import type { ResolvedCountdown, ResolvedHero } from "@/lib/home-content";
import type { HomeSectionKey } from "@/lib/theme";
import type { CartItem } from "@/components/store/cart";
import type { SizeChart } from "@/db/schema";
import type { Fit, SizeAdvice, SizeProfile } from "@/lib/size-assistant";

export type { Fit, SizeAdvice, SizeProfile };

export type Locale = "ar" | "en" | "he" | (string & {});

/** Store settings safe for the browser (no provider secrets). */
export type StoreSettings = PublicSettings;

/* ───────────── fonts.ts ───────────── */

export type StoreFonts = {
  /** Class names put on <html> — e.g. the `.variable` of each next/font you load. */
  className: string;
  /**
   * Optional CSS font-family for body text. When set it replaces the font chosen
   * in admin → Settings (e.g. "var(--font-display), sans-serif").
   */
  bodyFamily?: string | null;
};

/* ───────────── Layout ───────────── */

export type HeaderProps = {
  locale: Locale;
  storeName: string;
  /** Logo URL from settings (raw; pass through `img()` from "@/lib/images" for a resized copy). */
  logoUrl: string | null;
  /** Visible categories (top level, with visible children). */
  categories: CategoryNode[];
  /** True while at least one automatic sale is running (show a "Sale" link). */
  showSale: boolean;
  settings: StoreSettings;
  /**
   * The ThemeToggle slot, ready to place (src/custom/ThemeToggle.tsx), or null when
   * the toggle is off in admin → Settings → Look & colors (the Base default).
   */
  themeToggle: ReactNode;
};

/** One store-defined on/off setting (src/custom/options.ts). */
export type CustomOption = {
  /** Stable id, e.g. "pitch-layout". */
  key: string;
  /** Admin checkbox label [Arabic, English]. */
  label: [string, string];
  /** Value until the admin saves it. */
  default: boolean;
};

/**
 * ThemeToggle (client-rendered button). <html> carries data-theme="light|dark" on
 * the storefront (never on /admin); define both palettes in theme.css under
 * [data-theme="light"] and [data-theme="dark"]. `dark:` utilities follow it too.
 */
export type ThemeToggleProps = {
  locale: Locale;
  /** Replaces the button's default classes. */
  className?: string;
};

export type AnnouncementBarProps = {
  locale: Locale;
  /** Messages in the current language (never empty — the bar isn't rendered without messages). */
  messages: string[];
  settings: StoreSettings;
};

export type FooterPage = { slug: string; title: string };

/** An active delivery zone (admin → Shipping), in the admin's order. */
export type ShippingZoneInfo = {
  id: number;
  /** Localized name. */
  name: string;
  nameAr: string;
  nameEn: string;
  price: number;
  /** Order subtotal from which delivery to this zone is free (null = never). */
  freeShippingThreshold: number | null;
  estimatedDaysMin: number | null;
  estimatedDaysMax: number | null;
};

export type FooterProps = {
  locale: Locale;
  storeName: string;
  tagline: string;
  categories: CategoryNode[];
  /** Static pages marked "show in footer". */
  pages: FooterPage[];
  /** Active delivery zones with prices. */
  zones: ShippingZoneInfo[];
  /** Days after delivery during which an exchange can be requested (settings). */
  exchangeDays: number;
  settings: StoreSettings;
};

/* ───────────── Product card ───────────── */

export type CardAttribute = {
  code: string;
  name: string;
  /** Values with at least one in-stock variant, in admin order. */
  values: { id: number; value: string; colorHex: string | null }[];
};

/** A collection the product is in (season, drop, campaign…), localized. Only active ones. */
export type CollectionInfo = {
  id: number;
  slug: string;
  name: string;
  nameAr: string;
  nameEn: string;
  /** Locale-less link ("/collections/slug") — use with Link from "@/i18n/navigation". */
  href: string;
  accentColor: string | null;
};

export type ProductCardData = {
  id: number;
  slug: string;
  /** Localized name. */
  name: string;
  nameAr: string;
  nameEn: string;
  /** Link target, locale-less ("/products/slug") — use with Link from "@/i18n/navigation". */
  href: string;
  image1: string | null;
  image2: string | null;
  /** Final prices, from the same helper the product page uses (= checkout). */
  pricing: DisplayPrice;
  currency: string;
  /** Total stock over all active variants. */
  stock: number;
  inStock: boolean;
  /** In stock, and at or below the store's low-stock threshold. */
  lowStock: boolean;
  isNew: boolean;
  categoryId: number | null;
  categorySlug: string | null;
  /** Parent of the product's category (null when the category is top level). */
  parentCategorySlug: string | null;
  colors: { hex: string; name: string }[];
  /** Every variant attribute with its in-stock values (sizes, colors, players…). */
  attributes: CardAttribute[];
  /** Collections the product is in, in admin order ([] when none). */
  collections: CollectionInfo[];
  /** A long-sleeve variant is in stock (e.g. «كم طويل متوفر»). Products without the sleeve attribute are short sleeve. */
  longSleeve: boolean;
};

export type ProductCardProps = {
  product: ProductCardData;
  locale: Locale;
  /** Above the fold: load the image eagerly with high priority. */
  priority?: boolean;
};

/* ───────────── Home ───────────── */

export type HomeBanner = {
  id: number;
  title: string;
  subtitle: string;
  imageDesktop: string;
  imageMobile: string | null;
  /** Ready-to-use href (locale added to internal links) or null. */
  href: string | null;
};

export type HomeCategory = {
  id: number;
  slug: string;
  name: string;
  imageUrl: string | null;
  accentColor: string | null;
  /** Published products in this category and its sub-categories. */
  productCount: number;
};

/** Sale on one home category card (its products + those of its active sub-categories, like productCount). */
export type CategorySale = {
  /** Lowest price after the running sale (what "from" shows). */
  salePrice: number;
  /** Regular price of that same product (struck through). */
  regularPrice: number;
  /** Biggest discount in the category, whole percent rounded down. */
  maxDiscount: number;
  /** True when the products on sale have different discounts ("Up to -X%"). */
  mixed: boolean;
  /** Ready badge text: "-37%" or "Up to -58%" (localized). */
  badge: string;
  /** Products on sale in the category. */
  count: number;
};

/** Admin → Home page → Sale campaign, resolved. null = switched off or nothing on sale. */
export type HomeSaleCampaign = {
  /** Campaign name (the admin's, else "عروض" / "Sale" / "מבצע"). */
  name: string;
  /** Short subtitle, "" = hide it. */
  subtitle: string;
  /** The sale page (use with the locale-aware Link). */
  href: "/sale";
  /** Keyed by category id; categories without a product on sale are absent. */
  categories: Record<number, CategorySale>;
};

export type HomePageProps = {
  locale: Locale;
  settings: StoreSettings;
  storeName: string;
  tagline: string;
  /** Enabled home sections in the admin's order (admin → Settings → Look & colors). */
  sections: HomeSectionKey[];
  /** Admin → Home page → Hero. null = not set. */
  hero: ResolvedHero | null;
  /** Admin → Home page → Event countdown. null = not set or already passed. */
  countdown: ResolvedCountdown | null;
  banners: HomeBanner[];
  /** Hand-picked categories (admin → Home page), else all top-level categories. */
  categories: HomeCategory[];
  /** True when `categories` is the admin's hand-picked list. */
  categoriesPicked: boolean;
  /**
   * The full visible category tree (top level → children), each node with
   * productCount — the same tree the Header and Footer get. Names are nameAr/nameEn.
   */
  categoryTree: CategoryNode[];
  newArrivals: ProductCardData[];
  /** Hand-picked products (admin → Home page), else products flagged "featured". */
  featured: ProductCardData[];
  featuredPicked: boolean;
  bestSellers: ProductCardData[];
  /** Cheapest delivery zone price (null = no zones). */
  minDeliveryFee: number | null;
  /** Active delivery zones with prices. */
  zones: ShippingZoneInfo[];
  /** Days after delivery during which an exchange can be requested (settings). */
  exchangeDays: number;
  /** Sale badge/price for category cards + campaign banner. null = off, or no product on sale. */
  saleCampaign: HomeSaleCampaign | null;
  /** `src/custom/home-extra.tsx`, already rendered. Place it wherever you like. */
  extra: ReactNode;
};

/* ───────────── Category page ───────────── */

export type CategoryHeaderProps = {
  locale: Locale;
  category: {
    id: number;
    slug: string;
    name: string;
    description: string;
    imageUrl: string | null;
    accentColor: string | null;
    parent: { id: number; slug: string; name: string } | null;
    /** Published products in this category and its sub-categories. */
    productCount: number;
  };
  /**
   * The full visible category tree (top level → children, with productCount) —
   * the same one Header/Footer/HomePage get. Lets a header link related
   * categories (e.g. the same team under other parents). Names are nameAr/nameEn.
   */
  categoryTree: CategoryNode[];
};

/* ───────────── Product page ───────────── */

export type ProductVariantInfo = {
  id: number;
  sku: string;
  stock: number;
  /** attribute code → value id, e.g. { size: 12, color: 30 }. */
  values: Record<string, number>;
  pricing: DisplayPrice;
};

export type ProductHeroExtrasProps = {
  locale: Locale;
  product: ProductDetail;
  /** Every active variant with its attribute values, stock and final price. */
  variants: ProductVariantInfo[];
  /** The variant matching the current selection (null until every attribute is chosen). */
  selectedVariant: ProductVariantInfo | null;
  /** Current selection, attribute code → { id, value (localized) }. Updates live. */
  selected: Record<string, { id: number; value: string }>;
  currency: string;
  /**
   * "Only N left" for the selected variant (null when not low). Core already
   * shows it under the pickers as `[data-stock-hint]`; use this to show it
   * your own way (and hide core's with CSS). For other stock numbers, use
   * useLowStock() from "@/lib/use-low-stock" with `lowStockThreshold`.
   */
  stockHint: LowStockHint | null;
  lowStockThreshold: number;
  /** Size assistant result from the visitor's saved height/weight/fit (null = not used / no chart). */
  sizeAdvice: SizeAdvice | null;
  /** Collections the product is in (seasons, drops…), in admin order ([] when none). */
  collections: CollectionInfo[];
};

export type PickerValue = {
  id: number;
  /** Localized label. */
  label: string;
  colorHex: string | null;
  selected: boolean;
  /** Can be bought with the other current selections (else show crossed out / faded). */
  available: boolean;
};

export type PickerAttribute = {
  id: number;
  code: string;
  name: string;
  /** "color" renders as swatches in the default picker. */
  type: string;
  values: PickerValue[];
  /** Localized label of the selected value, or "". */
  selectedLabel: string;
  /** Set on the size attribute when a size chart exists. */
  sizeHelp: {
    /** Open the size chart. */
    guide: () => void;
    /** Open the size assistant (null when it's off or the chart has no height/weight ranges). */
    assistant: (() => void) | null;
    /** The assistant's answer for the saved profile (null until the visitor used it). Show it next to the sizes. */
    advice: SizeAdvice | null;
  } | null;
};

export type VariantPickerProps = {
  locale: Locale;
  attributes: PickerAttribute[];
  /** Core validates and applies the selection. */
  onSelect: (attributeId: number, valueId: number) => void;
};

export type AddToCartFeedbackProps = {
  locale: Locale;
  /** The line just added (and the quantity of this add). */
  item: Omit<CartItem, "qty">;
  qty: number;
  /** Screen rect of the element the add came from (product image), for animations. */
  sourceRect: DOMRect | null;
  /** The cart icon in the header (`[data-cart-icon]`), if one is visible. */
  cartIcon: HTMLElement | null;
  /** Call when done to unmount (the default toast hides itself after a few seconds). */
  onDone: () => void;
};

/* ───────────── Misc ───────────── */

export type EmptyCartProps = { locale: Locale };
export type NotFoundProps = { locale: Locale };
export type LoaderProps = {
  locale: Locale;
  /** Height hint for the placeholder: "sm" (cart), "md" (checkout). */
  size?: "sm" | "md";
};

/* ───────────── SizeAssistant ───────────── */

/**
 * The size assistant + size chart sheet (product page). Core renders it only
 * while open, computes `advice` (adviseSize in src/lib/size-assistant.ts) from
 * the profile and keeps the profile in localStorage. The slot renders inputs,
 * calls onProfileChange as they change, and onPick to select a size.
 */
export type SizeAssistantProps = {
  locale: Locale;
  /** What to show first. */
  view: "assistant" | "guide";
  /** False when the store turned the assistant off or the chart has no body ranges: show the chart only. */
  assistantEnabled: boolean;
  chart: SizeChart;
  /** The chart asks for height / weight (kids charts: height only). */
  needsHeight: boolean;
  needsWeight: boolean;
  /** Current inputs (from localStorage on later visits). */
  profile: SizeProfile;
  onProfileChange: (p: SizeProfile) => void;
  /** Result for `profile` with this product's sizes and stock (null = nothing to say yet). */
  advice: SizeAdvice | null;
  /** The chart note in the visitor's language (e.g. "Player version is slim fit…"). */
  note: string | null;
  /** WhatsApp link to ask the store (out-of-range answers), or null. */
  whatsappHref: string | null;
  /** Select a size in the picker (core closes the sheet). */
  onPick: (size: string) => void;
  onClose: () => void;
};
