function ProductQuantitySelector({
  quantity,
  onQuantityChange,
  maxQuantity = 1,
}) {
  const canDecrease = quantity > 1;
  const canIncrease = quantity < maxQuantity;

  const handleDecrease = () => {
    if (canDecrease) {
      onQuantityChange(quantity - 1);
    }
  };

  const handleIncrease = () => {
    if (canIncrease) {
      onQuantityChange(quantity + 1);
    }
  };

  return (
    <section className="mt-7">
      <h3 className="mb-3 text-sm font-semibold text-[#171717]">Quantity</h3>

      <div className="flex h-11 w-fit items-center overflow-hidden rounded-lg border border-[#EAE4DC] bg-white">
        <button
          type="button"
          onClick={handleDecrease}
          disabled={!canDecrease}
          aria-label="Decrease quantity"
          className="flex h-full w-11 items-center justify-center text-lg text-[#171717] transition hover:bg-[#F3EEE7] disabled:cursor-not-allowed disabled:text-[#C5C0BA]"
        >
          −
        </button>

        <span
          className="flex h-full min-w-12 items-center justify-center text-sm font-semibold text-[#171717]"
          aria-live="polite"
        >
          {quantity}
        </span>

        <button
          type="button"
          onClick={handleIncrease}
          disabled={!canIncrease}
          aria-label="Increase quantity"
          className="flex h-full w-11 items-center justify-center text-lg text-[#171717] transition hover:bg-[#F3EEE7] disabled:cursor-not-allowed disabled:text-[#C5C0BA]"
        >
          +
        </button>
      </div>
    </section>
  );
}

export default ProductQuantitySelector;
