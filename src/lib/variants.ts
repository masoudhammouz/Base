type Opt = {
  value: {
    valueAr: string;
    valueEn: string;
    colorHex?: string | null;
    sortOrder?: number;
    attribute: { code: string; sortOrder: number; type?: string };
  };
};

/** "أسود / L" — values ordered by attribute order. */
export function variantLabel(options: Opt[], locale: string): string {
  return [...options]
    .sort((a, b) => a.value.attribute.sortOrder - b.value.attribute.sortOrder)
    .map((o) => (locale !== "en" ? o.value.valueAr : o.value.valueEn)) // Hebrew: Arabic
    .join(" / ");
}

export function variantLabels(options: Opt[]) {
  return { ar: variantLabel(options, "ar"), en: variantLabel(options, "en") };
}

/** Effective selling price of a variant. */
export function variantPrice(v: { price: string | null }, p: { price: string }): string {
  return v.price ?? p.price;
}

export function variantCost(v: { costPrice: string | null }, p: { costPrice: string | null }): string | null {
  return v.costPrice ?? p.costPrice;
}
