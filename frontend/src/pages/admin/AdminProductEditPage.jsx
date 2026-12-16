import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import {
  ArrowLeft,
  Plus,
  Trash2,
  Upload,
  ImagePlus,
  Package,
  X,
  LoaderCircle,
  CheckCircle2,
  AlertCircle,
  Save,
  Crop,
} from "lucide-react";

import ImageCropModal from "../../components/admin/ImageCropModal";

import {
  getProduct,
  updateProduct,
  getProductVariants,
  createProductVariant,
  updateProductVariant,
  deleteProductVariant,
  getProductImages,
  uploadProductImage,
  updateProductImage,
  deleteProductImage,
} from "../../services/productService";

import { getCategories } from "../../services/categoryService";

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

const inputClass =
  "w-full rounded-xl border border-[#EAE4DC] bg-white px-4 py-3 text-sm text-[#171717] outline-none transition placeholder:text-[#A69A93] focus:border-[#F62440] focus:ring-2 focus:ring-[#F62440]/10 disabled:bg-[#F8F6F2] disabled:cursor-not-allowed";

const createEmptyVariant = () => ({
  localId: crypto.randomUUID(),
  isNew: true,
  sku: "",
  size: "",
  color: "",
  color_code: "#000000",
  stock_quantity: "0",
  low_stock_threshold: "5",
  is_active: true,
});

const getErrorMessage = (error) => {
  const data = error.response?.data;

  if (!data) {
    return error.message || "Something went wrong. Please try again.";
  }

  if (typeof data.detail === "string") return data.detail;

  return Object.entries(data)
    .map(([field, messages]) => {
      const message = Array.isArray(messages)
        ? messages.join(" ")
        : typeof messages === "object"
          ? JSON.stringify(messages)
          : String(messages);

      return `${field}: ${message}`;
    })
    .join("\n");
};

function SectionHeader({ number, title, description }) {
  return (
    <div className="mb-6 flex items-start gap-4">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFF0F1] text-sm font-bold text-[#F62440]">
        {number}
      </div>

      <div>
        <h3 className="font-heading text-lg font-bold text-[#171717]">
          {title}
        </h3>
        <p className="mt-1 text-sm text-[#686868]">{description}</p>
      </div>
    </div>
  );
}

function Field({ label, required, children, hint }) {
  return (
    <div>
      <label className="mb-2 block text-sm font-semibold text-[#171717]">
        {label} {required && <span className="text-[#F62440]">*</span>}
      </label>
      {children}
      {hint && <p className="mt-1.5 text-xs text-[#99918A]">{hint}</p>}
    </div>
  );
}

function AdminProductEditPage() {
  const { productId } = useParams();
  const navigate = useNavigate();

  const objectUrlsRef = useRef(new Set());

  const [product, setProduct] = useState(null);
  const [categories, setCategories] = useState([]);
  const [variants, setVariants] = useState([]);
  const [images, setImages] = useState([]);
  const [primaryImageKey, setPrimaryImageKey] = useState("");
  const [cropTargetImage, setCropTargetImage] = useState(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // -------------------------
  // Object URL management
  // -------------------------

  const clearObjectUrls = useCallback(() => {
    objectUrlsRef.current.forEach((url) => {
      URL.revokeObjectURL(url);
    });

    objectUrlsRef.current.clear();
  }, []);

  // -------------------------
  // Load product data
  // -------------------------

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const [productData, variantData, imageData, categoryData] =
        await Promise.all([
          getProduct(productId),
          getProductVariants(productId),
          getProductImages(productId),
          getCategories({ page_size: 50 }),
        ]);

      setProduct({
        name: productData.name || "",
        brand_name: productData.brand || "",
        category: String(productData.category || ""),
        gender: productData.gender || "men",
        price: String(productData.price ?? ""),
        compare_at_price:
          productData.compare_at_price == null
            ? ""
            : String(productData.compare_at_price),
        description: productData.description || "",
        highlightsText: Array.isArray(productData.highlights)
          ? productData.highlights.join("\n")
          : "",
        is_featured: Boolean(productData.is_featured),
        is_active: Boolean(productData.is_active),
      });

      setCategories(categoryData.results || []);

      // Load variants and provide a fallback for missing HEX values.
      setVariants(
        (variantData || []).map((variant) => ({
          ...variant,
          isNew: false,
          color_code: HEX_COLOR_REGEX.test(variant.color_code || "")
            ? variant.color_code.toUpperCase()
            : "#000000",
          stock_quantity: String(variant.stock_quantity),
          low_stock_threshold: String(variant.low_stock_threshold),
        })),
      );

      // Remove old temporary previews before replacing server data.
      clearObjectUrls();

      const loadedImages = (imageData || []).map((image) => ({
        ...image,
        isNew: false,
        remove: false,
        preview: image.image,
        altText: image.alt_text || "",
        color: image.color || "",
      }));

      setImages(loadedImages);

      const primary = loadedImages.find((image) => image.is_primary);
      setPrimaryImageKey(primary ? `existing-${primary.id}` : "");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [productId, clearObjectUrls]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Revoke remaining temporary previews only when the page unmounts.
  useEffect(() => {
    return () => {
      clearObjectUrls();
    };
  }, [clearObjectUrls]);

  // -------------------------
  // Product information
  // -------------------------

  const handleProductChange = (event) => {
    const { name, value, type, checked } = event.target;

    setProduct((previous) => ({
      ...previous,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  // -------------------------
  // Variant management
  // -------------------------

  const handleVariantChange = (localId, field, value) => {
    setVariants((previous) =>
      previous.map((variant) =>
        (variant.localId || variant.id) === localId
          ? { ...variant, [field]: value }
          : variant,
      ),
    );
  };

  const handleAddVariant = () => {
    setVariants((previous) => [...previous, createEmptyVariant()]);
  };

  const handleRemoveVariant = (variant) => {
    if (variant.isNew) {
      setVariants((previous) =>
        previous.filter((item) => item.localId !== variant.localId),
      );
      return;
    }

    setVariants((previous) =>
      previous.map((item) =>
        item.id === variant.id ? { ...item, is_active: false } : item,
      ),
    );
  };

  // -------------------------
  // Image management
  // -------------------------

  const handleAddImages = async (event) => {
    const files = Array.from(event.target.files || []);
    const newImages = [];
    const rejected = [];

    const readImageDimensions = (file) =>
      new Promise((resolve, reject) => {
        const objectUrl = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          URL.revokeObjectURL(objectUrl);
          resolve({ width: img.naturalWidth, height: img.naturalHeight });
        };
        img.onerror = () => {
          URL.revokeObjectURL(objectUrl);
          reject(new Error("Unreadable image"));
        };
        img.src = objectUrl;
      });

    for (const file of files) {
      if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
        rejected.push(`${file.name}: Only JPEG, PNG and WEBP are allowed.`);
        continue;
      }

      if (file.size > MAX_IMAGE_SIZE) {
        rejected.push(`${file.name}: Image must not exceed 5 MB.`);
        continue;
      }

      try {
        const { width, height } = await readImageDimensions(file);
        if (width < 200 || height < 200) {
          rejected.push(`${file.name}: Image must be at least 200x200 pixels.`);
          continue;
        }
        if (width > 6000 || height > 6000) {
          rejected.push(`${file.name}: Image dimensions cannot exceed 6000x6000 pixels.`);
          continue;
        }
      } catch {
        rejected.push(`${file.name}: Unable to read image file.`);
        continue;
      }

      const preview = URL.createObjectURL(file);
      objectUrlsRef.current.add(preview);

      newImages.push({
        localId: crypto.randomUUID(),
        isNew: true,
        remove: false,
        file,
        preview,
        altText: product?.name || file.name.replace(/\.[^/.]+$/, ""),
        color: "",
      });
    }

    if (rejected.length) setError(rejected.join("\n"));

    if (newImages.length) {
      setImages((previous) => [...previous, ...newImages]);

      if (!primaryImageKey) {
        setPrimaryImageKey(`new-${newImages[0].localId}`);
      }
    }

    event.target.value = "";
  };

  const handleRemoveImage = (image) => {
    if (image.isNew && image.preview) {
      URL.revokeObjectURL(image.preview);
      objectUrlsRef.current.delete(image.preview);
    }

    setImages((previous) =>
      previous.map((item) =>
        item.isNew
          ? item.localId === image.localId
            ? { ...item, remove: true }
            : item
          : item.id === image.id
            ? { ...item, remove: true }
            : item,
      ),
    );

    const imageKey = image.isNew
      ? `new-${image.localId}`
      : `existing-${image.id}`;

    if (primaryImageKey === imageKey) {
      const nextImage = images.find(
        (item) =>
          !item.remove &&
          (item.isNew ? item.localId !== image.localId : item.id !== image.id),
      );

      setPrimaryImageKey(
        nextImage
          ? nextImage.isNew
            ? `new-${nextImage.localId}`
            : `existing-${nextImage.id}`
          : "",
      );
    }
  };

  const handleImageAltText = (image, value) => {
    setImages((previous) =>
      previous.map((item) =>
        item.isNew
          ? item.localId === image.localId
            ? { ...item, altText: value }
            : item
          : item.id === image.id
            ? { ...item, altText: value }
            : item,
      ),
    );
  };

  const handleImageColor = (image, value) => {
    setImages((previous) =>
      previous.map((item) =>
        item.isNew
          ? item.localId === image.localId
            ? { ...item, color: value }
            : item
          : item.id === image.id
            ? { ...item, color: value }
            : item,
      ),
    );
  };

  // -------------------------
  // Form validation
  // -------------------------

  const validateForm = () => {
    if (!product.name.trim()) return "Product name is required.";
    if (!product.brand_name.trim()) return "Brand name is required.";
    if (!product.category) return "Please select a category.";

    if (!product.price || Number(product.price) <= 0) {
      return "Selling price must be greater than zero.";
    }

    if (
      product.compare_at_price &&
      Number(product.compare_at_price) <= Number(product.price)
    ) {
      return "Compare-at price must be greater than selling price.";
    }

    const activeImages = images.filter((image) => !image.remove);

    if (!activeImages.length) {
      return "At least one product image is required.";
    }

    if (
      !primaryImageKey ||
      !activeImages.some((image) => {
        const key = image.isNew
          ? `new-${image.localId}`
          : `existing-${image.id}`;
        return key === primaryImageKey;
      })
    ) {
      return "Please select a primary product image.";
    }

    const activeVariants = variants.filter(
      (variant) => variant.isNew || variant.is_active,
    );

    const activeVariantColors = new Set(
      activeVariants.map((variant) => variant.color.trim().toLowerCase()).filter(Boolean),
    );

    for (const image of activeImages) {
      if (image.color && !activeVariantColors.has(image.color.trim().toLowerCase())) {
        return `Image colour "${image.color}" does not match an active product variant.`;
      }
    }

    if (!activeVariants.length) {
      return "At least one active product variant is required.";
    }

    for (let index = 0; index < activeVariants.length; index += 1) {
      const variant = activeVariants[index];
      const number = index + 1;

      if (
        !variant.sku.trim() ||
        !variant.size.trim() ||
        !variant.color.trim()
      ) {
        return `Variant ${number}: SKU, size and color are required.`;
      }

      if (variant.isNew) {
        const stockStr = String(variant.stock_quantity ?? "").trim();
        if (
          stockStr === "" ||
          !Number.isInteger(Number(stockStr)) ||
          Number(stockStr) < 0
        ) {
          return `Variant ${number}: Stock must be a non-negative integer.`;
        }
      }

      const thresholdStr = String(variant.low_stock_threshold ?? "").trim();
      if (
        thresholdStr === "" ||
        !Number.isInteger(Number(thresholdStr)) ||
        Number(thresholdStr) < 0
      ) {
        return `Variant ${number}: Low-stock threshold must be a non-negative integer.`;
      }

      if (!HEX_COLOR_REGEX.test(variant.color_code || "")) {
        return `Variant ${number}: Enter a valid hexadecimal color code.`;
      }
    }

    const highlightLines = (product.highlightsText || "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    if (highlightLines.some((line) => line.length > 160)) {
      return "Each product highlight must not exceed 160 characters.";
    }

    const skus = activeVariants.map((item) => item.sku.trim().toLowerCase());

    if (new Set(skus).size !== skus.length) {
      return "Each variant must have a unique SKU.";
    }

    const combinations = activeVariants.map(
      (item) =>
        `${item.size.trim().toLowerCase()}-${item.color.trim().toLowerCase()}`,
    );

    if (new Set(combinations).size !== combinations.length) {
      return "Duplicate size and color combinations are not allowed.";
    }

    return "";
  };

  // -------------------------
  // Save product changes
  // -------------------------

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setSuccess("");

    const validationError = validateForm();

    if (validationError) {
      setError(validationError);
      return;
    }

    setSaving(true);

    try {
      // 1. Update product information.
      const highlights = (product.highlightsText || "")
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 10);

      const updatePayload = {
        ...product,
        name: product.name.trim(),
        brand_name: product.brand_name.trim(),
        category: Number(product.category),
        price: String(product.price),
        compare_at_price: product.compare_at_price
          ? String(product.compare_at_price)
          : null,
        highlights,
      };
      delete updatePayload.highlightsText;

      await updateProduct(productId, updatePayload);

      // 2. Update or create variants. Deactivate removed variants.
      const originalVariants = await getProductVariants(productId);

      for (const variant of variants) {
        if (variant.isNew) {
          await createProductVariant(productId, {
            sku: variant.sku.trim(),
            size: variant.size.trim(),
            color: variant.color.trim(),
            color_code: variant.color_code.toUpperCase(),
            stock_quantity: Number(variant.stock_quantity),
            low_stock_threshold: Number(variant.low_stock_threshold),
            is_active: variant.is_active,
          });
        } else if (!variant.is_active) {
          const current = originalVariants.find(
            (item) => item.id === variant.id,
          );

          if (current?.is_active) {
            await deleteProductVariant(productId, variant.id);
          }
        } else {
          await updateProductVariant(productId, variant.id, {
            sku: variant.sku.trim(),
            size: variant.size.trim(),
            color: variant.color.trim(),
            color_code: variant.color_code.toUpperCase(),
            low_stock_threshold: Number(variant.low_stock_threshold),
            is_active: true,
          });
        }
      }

      // 3. Delete images marked for removal.
      for (const image of images.filter((item) => !item.isNew && item.remove)) {
        await deleteProductImage(productId, image.id);
      }

      // 4. Update existing image metadata.
      for (const image of images.filter(
        (item) => !item.isNew && !item.remove,
      )) {
        const formData = new FormData();
        formData.append("alt_text", image.altText || "");
        formData.append("color", image.color || "");

        await updateProductImage(productId, image.id, formData);
      }

      // 5. Upload new images as non-primary first.
      const uploadedImages = [];

      for (const image of images.filter((item) => item.isNew && !item.remove)) {
        const formData = new FormData();
        formData.append("image", image.file);
        formData.append("alt_text", image.altText || "");
        formData.append("color", image.color || "");
        formData.append("is_primary", "false");
        formData.append("display_order", String(images.indexOf(image)));

        const uploaded = await uploadProductImage(productId, formData);

        uploadedImages.push({
          localId: image.localId,
          id: uploaded.id,
        });
      }

      // 6. Change the primary image after uploads and deletions.
      const currentImages = await getProductImages(productId);
      const currentPrimary = currentImages.find((image) => image.is_primary);

      const selectedNewImage = uploadedImages.find(
        (item) => `new-${item.localId}` === primaryImageKey,
      );

      const selectedExistingImage = images.find(
        (image) =>
          !image.isNew &&
          !image.remove &&
          `existing-${image.id}` === primaryImageKey,
      );

      const targetImageId = selectedNewImage?.id || selectedExistingImage?.id;

      if (!targetImageId) {
        throw new Error("Could not identify the selected primary image.");
      }

      if (currentPrimary && currentPrimary.id !== targetImageId) {
        const unsetPrimary = new FormData();
        unsetPrimary.append("is_primary", "false");

        await updateProductImage(productId, currentPrimary.id, unsetPrimary);
      }

      if (!currentPrimary || currentPrimary.id !== targetImageId) {
        const setPrimary = new FormData();
        setPrimary.append("is_primary", "true");

        await updateProductImage(productId, targetImageId, setPrimary);
      }

      await loadData();
      setSuccess("Product updated successfully!");
    } catch (err) {
      const message = getErrorMessage(err);

      // Reload persisted data so retrying won't duplicate completed work.
      await loadData();

      setError(
        `Some changes may already have been saved. The latest server data has been reloaded. Please review it and retry if needed.\n${message}`,
      );
    } finally {
      setSaving(false);
    }
  };

  // -------------------------
  // Loading and error states
  // -------------------------

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center gap-3 text-sm font-medium text-[#686868]">
        <LoaderCircle size={20} className="animate-spin text-[#F62440]" />
        Loading product details...
      </div>
    );
  }

  if (!product) {
    return (
      <div className="rounded-2xl border border-[#EAE4DC] bg-white p-8 text-center">
        <AlertCircle className="mx-auto text-red-500" size={28} />
        <p className="mt-3 font-semibold text-[#171717]">
          Product could not be loaded.
        </p>
        <button
          type="button"
          onClick={() => navigate("/admin/products")}
          className="mt-5 rounded-xl bg-[#F62440] px-5 py-3 text-sm font-bold text-white"
        >
          Back to Products
        </button>
      </div>
    );
  }

  const visibleImages = images.filter((image) => !image.remove);

  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-7 pb-10">
      {/* Header */}
      <section>
        <button
          type="button"
          onClick={() => navigate("/admin/products")}
          className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-[#686868] transition hover:text-[#F62440]"
        >
          <ArrowLeft size={17} />
          Back to Products
        </button>

        <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-[#FFF0F1] px-3 py-1.5">
          <Package size={13} className="text-[#F62440]" />
          <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#F62440]">
            Catalog Management
          </span>
        </div>

        <h2 className="font-heading text-3xl font-extrabold tracking-tight text-[#171717] sm:text-[34px]">
          Edit Product
        </h2>

        <p className="mt-2 text-sm text-[#686868]">
          Update product information, images, variants and inventory.
        </p>
      </section>

      {/* Error */}
      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4">
          <AlertCircle size={19} className="mt-0.5 shrink-0 text-red-600" />
          <p className="whitespace-pre-line text-sm leading-6 text-red-700">
            {error}
          </p>
        </div>
      )}

      {/* Success */}
      {success && (
        <div className="flex items-center gap-3 rounded-xl border border-green-200 bg-green-50 p-4 text-sm font-medium text-green-700">
          <CheckCircle2 size={19} />
          {success}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Basic Information */}
        <section className="rounded-2xl border border-[#EAE4DC] bg-white p-5 sm:p-7">
          <SectionHeader
            number="01"
            title="Basic Information"
            description="Update the main details of your sneaker product."
          />

          <div className="space-y-5">
            <Field label="Product Name" required>
              <input
                name="name"
                value={product.name}
                onChange={handleProductChange}
                maxLength={200}
                required
                className={inputClass}
              />
            </Field>

            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Brand" required>
                <input
                  name="brand_name"
                  value={product.brand_name}
                  onChange={handleProductChange}
                  maxLength={100}
                  required
                  className={inputClass}
                />
              </Field>

              <Field label="Category" required>
                <select
                  name="category"
                  value={product.category}
                  onChange={handleProductChange}
                  required
                  className={inputClass}
                >
                  <option value="">Select category</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <Field label="Gender" required>
              <select
                name="gender"
                value={product.gender}
                onChange={handleProductChange}
                className={inputClass}
              >
                <option value="men">Men</option>
                <option value="women">Women</option>
                <option value="unisex">Unisex</option>
              </select>
            </Field>

            <Field label="Description">
              <textarea
                name="description"
                value={product.description}
                onChange={handleProductChange}
                rows={5}
                className={`${inputClass} resize-y`}
              />
            </Field>

            <Field label="Product Highlights (one per line, optional)">
              <textarea
                name="highlightsText"
                value={product.highlightsText || ""}
                onChange={handleProductChange}
                rows={4}
                placeholder={"Breathable mesh upper\nResponsive foam cushioning"}
                className={`${inputClass} resize-y`}
              />
            </Field>
          </div>
        </section>

        {/* Pricing */}
        <section className="rounded-2xl border border-[#EAE4DC] bg-white p-5 sm:p-7">
          <SectionHeader
            number="02"
            title="Pricing"
            description="Update the selling price and original price."
          />

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Selling Price (₹)" required>
              <input
                type="number"
                name="price"
                value={product.price}
                onChange={handleProductChange}
                min="0.01"
                step="0.01"
                required
                className={inputClass}
              />
            </Field>

            <Field label="Compare-at Price (₹)">
              <input
                type="number"
                name="compare_at_price"
                value={product.compare_at_price}
                onChange={handleProductChange}
                min="0.01"
                step="0.01"
                className={inputClass}
              />
            </Field>
          </div>
        </section>

        {/* Images */}
        <section className="rounded-2xl border border-[#EAE4DC] bg-white p-5 sm:p-7">
          <SectionHeader
            number="03"
            title="Product Images"
            description="Manage existing images, upload new images and select the primary image."
          />

          <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#EAE4DC] bg-[#FFFCF8] px-5 py-10 text-center transition hover:border-[#F62440] hover:bg-[#FFF8F7]">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#FFF0F1] text-[#F62440]">
              <Upload size={22} />
            </div>
            <p className="mt-4 text-sm font-bold text-[#171717]">
              Click to upload more images
            </p>
            <p className="mt-1 text-xs text-[#99918A]">
              JPEG, PNG or WEBP · Maximum 5 MB per image
            </p>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={handleAddImages}
              className="hidden"
            />
          </label>

          {visibleImages.length ? (
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {visibleImages.map((image) => {
                const key = image.isNew
                  ? `new-${image.localId}`
                  : `existing-${image.id}`;

                return (
                  <div
                    key={key}
                    className={`overflow-hidden rounded-xl border ${
                      primaryImageKey === key
                        ? "border-[#F62440] ring-2 ring-[#F62440]/10"
                        : "border-[#EAE4DC]"
                    }`}
                  >
                    <div className="relative aspect-[4/3] bg-[#F8F5F0]">
                      <img
                        src={image.preview}
                        alt={image.altText}
                        className="h-full w-full object-contain"
                      />

                      {primaryImageKey === key && (
                        <span className="absolute left-3 top-3 rounded-full bg-[#F62440] px-3 py-1 text-[10px] font-bold text-white">
                          PRIMARY IMAGE
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => handleRemoveImage(image)}
                        className="absolute right-3 top-3 rounded-lg bg-white p-2 text-red-500 shadow-sm hover:bg-red-50"
                        aria-label="Remove image"
                      >
                        <X size={16} />
                      </button>
                    </div>

                    <div className="space-y-3 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-semibold text-[#686868]">
                          {image.isNew ? image.file.name : `Image #${image.id}`}
                        </p>
                        {image.isNew && (
                          <button
                            type="button"
                            onClick={() => setCropTargetImage(image)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#EAE4DC] px-2 py-1 text-[11px] font-semibold text-[#171717] hover:border-[#F62440] hover:text-[#F62440]"
                          >
                            <Crop size={12} />
                            Crop
                          </button>
                        )}
                      </div>

                      <input
                        type="text"
                        value={image.altText}
                        onChange={(event) =>
                          handleImageAltText(image, event.target.value)
                        }
                        placeholder="Image alt text"
                        className="w-full rounded-lg border border-[#EAE4DC] px-3 py-2 text-xs outline-none focus:border-[#F62440]"
                      />

                      <select
                        value={image.color || ""}
                        onChange={(event) =>
                          handleImageColor(image, event.target.value)
                        }
                        className="w-full rounded-lg border border-[#EAE4DC] bg-white px-3 py-2 text-xs text-[#171717] outline-none focus:border-[#F62440]"
                      >
                        <option value="">Common Image (No Colour)</option>
                        {[
                          ...new Set(
                            variants
                              .filter(
                                (variant) => variant.isNew || variant.is_active,
                              )
                              .map((variant) => variant.color.trim())
                              .filter(Boolean),
                          ),
                        ].map((color) => (
                          <option key={color} value={color}>
                            {color}
                          </option>
                        ))}
                      </select>

                      <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#171717]">
                        <input
                          type="radio"
                          name="primaryImage"
                          checked={primaryImageKey === key}
                          onChange={() => setPrimaryImageKey(key)}
                          className="accent-[#F62440]"
                        />
                        Set as primary image
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="mt-5 flex items-center justify-center gap-2 rounded-xl bg-[#F8F5F0] py-8 text-sm text-[#99918A]">
              <ImagePlus size={18} />
              No product images.
            </div>
          )}
        </section>

        {/* Variants */}
        <section className="rounded-2xl border border-[#EAE4DC] bg-white p-5 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <SectionHeader
              number="04"
              title="Product Variants"
              description="Update sizes, colors, SKUs and stock details."
            />

            <button
              type="button"
              onClick={handleAddVariant}
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-[#FFF0F1] px-4 text-xs font-bold text-[#F62440] hover:bg-[#FFE4E7]"
            >
              <Plus size={16} />
              Add Variant
            </button>
          </div>

          <div className="space-y-5">
            {variants.length === 0 && (
              <div className="rounded-xl border border-dashed border-[#EAE4DC] bg-[#FFFCF8] px-5 py-10 text-center">
                <Package size={27} className="mx-auto text-[#C4B9B0]" />
                <p className="mt-3 text-sm font-semibold text-[#686868]">
                  No variants available
                </p>
              </div>
            )}

            {variants.map((variant, index) => {
              const key = variant.localId || variant.id;

              return (
                <div
                  key={key}
                  className="rounded-xl border border-[#EAE4DC] bg-[#FFFCF8] p-4 sm:p-5"
                >
                  <div className="mb-5 flex items-center justify-between">
                    <div>
                      <p className="text-sm font-bold text-[#171717]">
                        Variant {index + 1}
                      </p>
                      <p className="mt-1 text-xs text-[#99918A]">
                        {variant.isNew
                          ? "New variant"
                          : `Variant ID: ${variant.id}`}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemoveVariant(variant)}
                      className="rounded-lg p-2 text-red-500 hover:bg-red-50"
                      aria-label="Deactivate variant"
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>

                  {!variant.is_active && !variant.isNew && (
                    <p className="mb-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
                      This variant is marked inactive. Save changes to
                      deactivate it.
                    </p>
                  )}

                  <fieldset
                    disabled={!variant.is_active && !variant.isNew}
                    className="grid gap-4 sm:grid-cols-2"
                  >
                    <Field label="SKU" required>
                      <input
                        value={variant.sku}
                        onChange={(event) =>
                          handleVariantChange(key, "sku", event.target.value)
                        }
                        className={inputClass}
                      />
                    </Field>

                    <Field label="Size" required>
                      <input
                        value={variant.size}
                        onChange={(event) =>
                          handleVariantChange(key, "size", event.target.value)
                        }
                        className={inputClass}
                      />
                    </Field>

                    <Field label="Color" required>
                      <input
                        value={variant.color}
                        onChange={(event) =>
                          handleVariantChange(key, "color", event.target.value)
                        }
                        className={inputClass}
                      />
                    </Field>

                    <Field
                      label="Color Code"
                      hint="Choose a colour or enter its HEX code."
                    >
                      <div className="flex gap-3">
                        <input
                          type="color"
                          value={
                            HEX_COLOR_REGEX.test(variant.color_code || "")
                              ? variant.color_code
                              : "#000000"
                          }
                          onChange={(event) =>
                            handleVariantChange(
                              key,
                              "color_code",
                              event.target.value.toUpperCase(),
                            )
                          }
                          className="h-[46px] w-14 cursor-pointer rounded-lg border border-[#EAE4DC] bg-white p-1"
                          aria-label="Choose variant colour"
                        />

                        <input
                          value={variant.color_code || ""}
                          onChange={(event) =>
                            handleVariantChange(
                              key,
                              "color_code",
                              event.target.value.toUpperCase(),
                            )
                          }
                          maxLength={7}
                          placeholder="#000000"
                          className={inputClass}
                        />
                      </div>

                      {variant.color_code &&
                        !HEX_COLOR_REGEX.test(variant.color_code) && (
                          <p className="mt-1 text-xs text-red-600">
                            Enter a valid HEX code, e.g. #000000.
                          </p>
                        )}
                    </Field>

                    <Field
                      label="Stock Quantity"
                      required={variant.isNew}
                      hint={
                        variant.isNew
                          ? "Enter the initial available stock quantity."
                          : "Stock is managed through Inventory Stock Adjustments."
                      }
                    >
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={variant.stock_quantity}
                        readOnly={!variant.isNew}
                        disabled={!variant.isNew}
                        onChange={(event) => {
                          if (!variant.isNew) return;
                          handleVariantChange(
                            key,
                            "stock_quantity",
                            event.target.value,
                          );
                        }}
                        className={`${inputClass} ${
                          !variant.isNew
                            ? "cursor-not-allowed bg-[#F8F5F0] text-[#686868]"
                            : ""
                        }`}
                      />
                    </Field>

                    <Field label="Low Stock Threshold" required>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={variant.low_stock_threshold}
                        onChange={(event) =>
                          handleVariantChange(
                            key,
                            "low_stock_threshold",
                            event.target.value,
                          )
                        }
                        className={inputClass}
                      />
                    </Field>
                  </fieldset>

                  <label className="mt-5 flex items-center gap-2 text-sm font-medium text-[#171717]">
                    <input
                      type="checkbox"
                      checked={variant.is_active}
                      onChange={(event) =>
                        handleVariantChange(
                          key,
                          "is_active",
                          event.target.checked,
                        )
                      }
                      className="h-4 w-4 accent-[#F62440]"
                    />
                    Variant is active
                  </label>
                </div>
              );
            })}
          </div>
        </section>

        {/* Product Settings */}
        <section className="rounded-2xl border border-[#EAE4DC] bg-white p-5 sm:p-7">
          <SectionHeader
            number="05"
            title="Product Settings"
            description="Control product visibility and featured status."
          />

          <div className="flex flex-wrap gap-8">
            <label className="flex cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                name="is_featured"
                checked={product.is_featured}
                onChange={handleProductChange}
                className="h-4 w-4 accent-[#F62440]"
              />
              <span>
                <span className="block text-sm font-semibold text-[#171717]">
                  Featured Product
                </span>
                <span className="mt-1 block text-xs text-[#99918A]">
                  Highlight this product on the store.
                </span>
              </span>
            </label>

            <label className="flex cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                name="is_active"
                checked={product.is_active}
                onChange={handleProductChange}
                className="h-4 w-4 accent-[#F62440]"
              />
              <span>
                <span className="block text-sm font-semibold text-[#171717]">
                  Active Product
                </span>
                <span className="mt-1 block text-xs text-[#99918A]">
                  Make this product available.
                </span>
              </span>
            </label>
          </div>
        </section>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-end gap-3 rounded-2xl border border-[#EAE4DC] bg-white p-5">
          <button
            type="button"
            onClick={() => navigate("/admin/products")}
            disabled={saving}
            className="rounded-xl border border-[#EAE4DC] px-5 py-3 text-sm font-semibold text-[#686868] hover:bg-[#F8F5F0] disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-w-[180px] items-center justify-center gap-2 rounded-xl bg-[#F62440] px-6 py-3 text-sm font-bold text-white transition hover:bg-[#D91D36] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? (
              <>
                <LoaderCircle size={17} className="animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Save size={17} />
                Save Changes
              </>
            )}
          </button>
        </div>
      </form>

      <ImageCropModal
        imageItem={cropTargetImage}
        onCancel={() => setCropTargetImage(null)}
        onApply={(targetItem, croppedFile, previewUrl) => {
          objectUrlsRef.current.add(previewUrl);
          setImages((prev) =>
            prev.map((img) =>
              img.localId === targetItem.localId
                ? { ...img, file: croppedFile, preview: previewUrl }
                : img
            )
          );
          setCropTargetImage(null);
        }}
      />
    </div>
  );
}

export default AdminProductEditPage;
