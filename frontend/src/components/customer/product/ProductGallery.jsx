import { useEffect, useState } from "react";
import { Footprints, X, ZoomIn, ZoomOut } from "lucide-react";

function ProductGallery({ images = [], selectedColor, onColorChange }) {
  const [selectedImage, setSelectedImage] = useState(null);
  const [isHoverZoom, setIsHoverZoom] = useState(false);
  const [zoomOrigin, setZoomOrigin] = useState({ x: 50, y: 50 });
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [lightboxZoomed, setLightboxZoomed] = useState(false);

  // Filter images for selected colour.
  // Common images (color: null) remain available.
  const normalizedSelectedColor = (selectedColor || "").trim().toLowerCase();
  const filteredImages = images.filter(
    (image) =>
      !image.color ||
      image.color.trim().toLowerCase() === normalizedSelectedColor,
  );

  // If selected colour has no image, use common images.
  const galleryImages =
    filteredImages.length > 0
      ? filteredImages
      : images.filter((image) => !image.color);

  useEffect(() => {
    const primaryImage =
      galleryImages.find((image) => image.is_primary) ||
      galleryImages[0] ||
      null;

    setSelectedImage(primaryImage);
  }, [selectedColor, images]);

  const handleThumbnailClick = (image) => {
    setSelectedImage(image);

    if (
      image.color &&
      image.color.trim().toLowerCase() !== normalizedSelectedColor
    ) {
      onColorChange?.(image.color);
    }
  };

  const handleMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    setZoomOrigin({ x, y });
  };

  return (
    <section className="w-full">
      {/* Main Product Image */}
      <div
        className="group relative aspect-square overflow-hidden rounded-2xl bg-[#F3EEE7]"
        onMouseEnter={() => selectedImage?.image && setIsHoverZoom(true)}
        onMouseLeave={() => setIsHoverZoom(false)}
        onMouseMove={handleMouseMove}
      >
        {selectedImage?.image ? (
          <>
            <img
              src={selectedImage.image}
              alt={selectedImage.alt_text || "Product image"}
              onClick={() => {
                setLightboxZoomed(false);
                setIsLightboxOpen(true);
              }}
              style={{
                transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%`,
                transform: isHoverZoom ? "scale(1.75)" : "scale(1)",
              }}
              className="h-full w-full cursor-zoom-in object-cover transition-transform duration-150 ease-out"
            />

            <button
              type="button"
              onClick={() => {
                setLightboxZoomed(false);
                setIsLightboxOpen(true);
              }}
              aria-label="Zoom product image"
              className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-xs font-semibold text-[#171717] shadow-sm backdrop-blur-sm transition hover:bg-white"
            >
              <ZoomIn size={14} />
              Zoom
            </button>
          </>
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <Footprints size={80} strokeWidth={1} className="text-[#929292]" />
          </div>
        )}
      </div>

      {/* Thumbnail Gallery */}
      {images.length > 1 && (
        <div className="mt-4 flex gap-3 overflow-x-auto pb-2">
          {images.map((image) => (
            <button
              key={image.id}
              type="button"
              onClick={() => handleThumbnailClick(image)}
              aria-label={`View ${image.color || "product"} image`}
              aria-pressed={selectedImage?.id === image.id}
              className={`size-20 shrink-0 overflow-hidden rounded-lg border-2 bg-[#F3EEE7] transition ${
                selectedImage?.id === image.id
                  ? "border-[#F62440]"
                  : "border-[#EAE4DC] hover:border-[#686868]"
              }`}
            >
              <img
                src={image.image}
                alt={image.alt_text || "Product thumbnail"}
                className="h-full w-full object-cover"
              />
            </button>
          ))}
        </div>
      )}

      {/* Lightbox Modal for Mobile Tap & Fullscreen Zoom */}
      {isLightboxOpen && selectedImage?.image && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Product image zoom view"
          onClick={() => setIsLightboxOpen(false)}
        >
          <div
            className="relative max-h-[90vh] max-w-4xl overflow-auto rounded-2xl bg-[#F3EEE7]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="absolute right-3 top-3 z-10 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLightboxZoomed((prev) => !prev)}
                aria-label={lightboxZoomed ? "Zoom out" : "Zoom in"}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/95 px-3 text-xs font-semibold text-[#171717] shadow"
              >
                {lightboxZoomed ? <ZoomOut size={15} /> : <ZoomIn size={15} />}
                {lightboxZoomed ? "Reset" : "Zoom In"}
              </button>

              <button
                type="button"
                onClick={() => setIsLightboxOpen(false)}
                aria-label="Close zoom modal"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/95 text-[#171717] shadow"
              >
                <X size={18} />
              </button>
            </div>

            <img
              src={selectedImage.image}
              alt={selectedImage.alt_text || "Zoomed product image"}
              onClick={() => setLightboxZoomed((prev) => !prev)}
              className={`max-h-[85vh] w-auto object-contain transition-transform duration-200 ${
                lightboxZoomed ? "scale-150 cursor-zoom-out" : "scale-100 cursor-zoom-in"
              }`}
            />
          </div>
        </div>
      )}
    </section>
  );
}

export default ProductGallery;
