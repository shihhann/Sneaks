import { useRef, useState } from "react";
import { Crop, X } from "lucide-react";

const ASPECT_OPTIONS = [
  { key: "1:1", label: "Square (1:1)", ratio: 1 },
  { key: "4:5", label: "Portrait (4:5)", ratio: 4 / 5 },
  { key: "free", label: "Original", ratio: null },
];

function ImageCropModal({ imageItem, onCancel, onApply }) {
  const [aspectKey, setAspectKey] = useState("1:1");
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [naturalSize, setNaturalSize] = useState({ width: 0, height: 0 });
  const [processing, setProcessing] = useState(false);

  const imgRef = useRef(null);

  if (!imageItem) return null;

  const handleImageLoad = (e) => {
    setNaturalSize({
      width: e.currentTarget.naturalWidth,
      height: e.currentTarget.naturalHeight,
    });
  };

  const handleApplyCrop = async () => {
    const img = imgRef.current;
    if (!img || !naturalSize.width || !naturalSize.height || processing) return;

    try {
      setProcessing(true);

      const selectedAspect = ASPECT_OPTIONS.find((a) => a.key === aspectKey);
      const targetRatio =
        selectedAspect?.ratio || naturalSize.width / naturalSize.height;

      // Base crop box in natural image coordinates
      let cropW = naturalSize.width;
      let cropH = cropW / targetRatio;
      if (cropH > naturalSize.height) {
        cropH = naturalSize.height;
        cropW = cropH * targetRatio;
      }

      cropW = cropW / zoom;
      cropH = cropH / zoom;

      const maxShiftX = Math.max(0, (naturalSize.width - cropW) / 2);
      const maxShiftY = Math.max(0, (naturalSize.height - cropH) / 2);

      const sx = Math.max(
        0,
        Math.min(
          naturalSize.width - cropW,
          (naturalSize.width - cropW) / 2 + (offsetX / 100) * maxShiftX
        )
      );
      const sy = Math.max(
        0,
        Math.min(
          naturalSize.height - cropH,
          (naturalSize.height - cropH) / 2 + (offsetY / 100) * maxShiftY
        )
      );

      // Resize output to max 1200px on longest edge while preserving aspect ratio
      const maxOutputDim = 1200;
      const scale = Math.min(1, maxOutputDim / Math.max(cropW, cropH));
      const outW = Math.max(200, Math.round(cropW * scale));
      const outH = Math.max(200, Math.round(cropH * scale));

      const canvas = document.createElement("canvas");
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, outW, outH);

      const mimeType =
        imageItem.file?.type === "image/png"
          ? "image/png"
          : imageItem.file?.type === "image/webp"
            ? "image/webp"
            : "image/jpeg";

      const blob = await new Promise((resolve) =>
        canvas.toBlob(resolve, mimeType, 0.9)
      );
      if (!blob) return;

      const fileName = imageItem.file?.name || "cropped-product.jpg";
      const croppedFile = new File([blob], fileName, { type: mimeType });
      const previewUrl = URL.createObjectURL(croppedFile);

      onApply(imageItem, croppedFile, previewUrl);
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="crop-image-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[#EAE4DC] bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Crop size={18} className="text-[#F62440]" />
            <h3
              id="crop-image-title"
              className="font-heading text-lg font-bold text-[#171717]"
            >
              Crop & Resize Image
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close cropper"
            className="rounded-full p-1.5 text-[#686868] hover:bg-[#F3EEE7]"
          >
            <X size={18} />
          </button>
        </div>

        <div className="relative flex h-64 items-center justify-center overflow-hidden rounded-xl border border-[#EAE4DC] bg-[#F3EEE7]">
          <img
            ref={imgRef}
            src={imageItem.preview}
            alt="Crop preview"
            onLoad={handleImageLoad}
            style={{
              transform: `scale(${zoom}) translate(${-offsetX * 0.25}%, ${-offsetY * 0.25}%)`,
            }}
            className="max-h-full max-w-full object-contain transition-transform duration-150"
          />
        </div>

        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            {ASPECT_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setAspectKey(opt.key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  aspectKey === opt.key
                    ? "bg-[#F62440] text-white"
                    : "border border-[#EAE4DC] bg-[#FFFAF3] text-[#171717] hover:border-[#F62440]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div>
            <label className="flex items-center justify-between text-xs font-semibold text-[#686868]">
              <span>Zoom</span>
              <span>{zoom.toFixed(1)}x</span>
            </label>
            <input
              type="range"
              min="1"
              max="2.5"
              step="0.1"
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="mt-1 w-full accent-[#F62440]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#686868]">
                Horizontal Pan
              </label>
              <input
                type="range"
                min="-100"
                max="100"
                step="5"
                value={offsetX}
                onChange={(e) => setOffsetX(Number(e.target.value))}
                className="mt-1 w-full accent-[#F62440]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#686868]">
                Vertical Pan
              </label>
              <input
                type="range"
                min="-100"
                max="100"
                step="5"
                value={offsetY}
                onChange={(e) => setOffsetY(Number(e.target.value))}
                className="mt-1 w-full accent-[#F62440]"
              />
            </div>
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={processing}
            className="rounded-lg border border-[#EAE4DC] px-4 py-2 text-sm font-semibold text-[#686868] hover:bg-[#F3EEE7]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApplyCrop}
            disabled={processing}
            className="rounded-lg bg-[#F62440] px-5 py-2 text-sm font-semibold text-white hover:bg-[#D91D36] disabled:opacity-50"
          >
            {processing ? "Processing..." : "Apply Crop"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default ImageCropModal;
