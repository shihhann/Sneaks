function ProductColorSelector({ colors = [], selectedColor, onColorChange }) {
  if (!colors.length) {
    return null;
  }

  return (
    <section className="mt-7">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[#171717]">Colour</h3>

        <span className="text-sm text-[#686868]">{selectedColor}</span>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {colors.map((color) => {
          const isSelected = selectedColor === color.color;

          return (
            <button
              key={color.color}
              type="button"
              onClick={() => onColorChange(color.color)}
              aria-label={`Select ${color.color}`}
              aria-pressed={isSelected}
              className={`flex size-11 items-center justify-center rounded-full border-2 transition ${
                isSelected
                  ? "border-[#F62440] ring-2 ring-[#F62440]/20"
                  : "border-[#EAE4DC] hover:border-[#686868]"
              }`}
            >
              <span
                className="size-7 rounded-full border border-black/10"
                style={{ backgroundColor: color.color_code }}
              />
            </button>
          );
        })}
      </div>
    </section>
  );
}

export default ProductColorSelector;
