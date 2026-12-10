/**
 * Compute integer discount percentage from authoritative selling price and compare-at price.
 * Returns null if no valid discount applies.
 */
export function getDiscountPercentage(price, compareAtPrice) {
  const selling = Number(price);
  const original = Number(compareAtPrice);

  if (
    !Number.isFinite(selling) ||
    !Number.isFinite(original) ||
    selling <= 0 ||
    original <= selling
  ) {
    return null;
  }

  const pct = Math.round(((original - selling) / original) * 100);
  if (pct <= 0 || pct >= 100) {
    return null;
  }

  return pct;
}
