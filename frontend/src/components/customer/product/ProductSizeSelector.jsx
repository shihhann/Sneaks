function ProductSizeSelector({ variants = [], selectedSize, onSizeChange }) {
  if (!variants.length) {
    return (
      <section className="mt-7">
        <h3 className="text-sm font-semibold text-[#171717]">
          Select Size (UK)
        </h3>
        <p className="mt-3 text-sm text-[#686868]">
          No sizes available for this colour.
        </p>
      </section>
    );
  }

  const sortedVariants = [...variants].sort((a, b) => {
    const sizeA = Number(a.size.replace(/\D/g, ""));
    const sizeB = Number(b.size.replace(/\D/g, ""));
    return sizeA - sizeB;
  });

  const selectedVariant = sortedVariants.find(
    (variant) => variant.size === selectedSize,
  );

  const isSelectedAvailable =
    selectedVariant?.is_available && selectedVariant?.available_stock > 0;

  const isLowStock =
    isSelectedAvailable && selectedVariant.available_stock <= 5;

  return (
    <section className="mt-7">
      <h3 className="text-sm font-semibold text-[#171717]">Select Size (UK)</h3>

      <div className="mt-4 flex flex-wrap gap-3">
        {sortedVariants.map((variant) => {
          const isSelected = selectedSize === variant.size;

          const isAvailable =
            variant.is_available && variant.available_stock > 0;

          return (
            <button
              key={variant.id}
              type="button"
              disabled={!isAvailable}
              onClick={() => onSizeChange(variant.size)}
              aria-label={`${variant.size}, ${
                isAvailable ? "In stock" : "Out of stock"
              }`}
              aria-pressed={isSelected}
              className={`relative flex h-11 min-w-12 items-center justify-center rounded-lg border px-3 text-sm font-medium transition ${
                !isAvailable
                  ? "cursor-not-allowed border-[#EAE4DC] bg-[#F3EEE7] text-[#B5B0AA] line-through"
                  : isSelected
                    ? "border-[#F62440] bg-[#F62440] text-white"
                    : "border-[#EAE4DC] bg-white text-[#171717] hover:border-[#F62440]"
              }`}
            >
              {variant.size}
            </button>
          );
        })}
      </div>

      {selectedVariant && (
        <p
          className={`mt-3 text-xs font-medium ${
            !isSelectedAvailable
              ? "text-[#929292]"
              : isLowStock
                ? "text-[#D97706]"
                : "text-[#686868]"
          }`}
          aria-live="polite"
        >
          {!isSelectedAvailable
            ? "Out of stock"
            : isLowStock
              ? "Only a few left!"
              : ""}
        </p>
      )}
    </section>
  );
}

export default ProductSizeSelector;
