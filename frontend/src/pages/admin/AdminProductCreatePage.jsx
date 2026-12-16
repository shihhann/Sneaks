import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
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
  Crop,
} from "lucide-react";

import ImageCropModal from "../../components/admin/ImageCropModal";

import {
  createProduct,
  createProductVariant,
  uploadProductImage,
} from "../../services/productService";

import { getCategories } from "../../services/categoryService";

const initialProduct = {
  name: "",
  brand_name: "",
  category: "",
  gender: "men",
  price: "",
  compare_at_price: "",
  description: "",
  highlightsText: "",
  is_featured: false,
  is_active: true,
};

const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

const createEmptyVariant = (size = "", color = "", colorCode = "#000000") => ({
  sku: "",
  size,
  color,
  color_code: colorCode.toUpperCase(),
  stock_quantity: "0",
  low_stock_threshold: "5",
  is_active: true,
});

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

function getErrorMessage(error) {
  const data = error.response?.data;

  if (!data) {
    return error.message || "Something went wrong. Please try again.";
  }

  if (typeof data.detail === "string") {
    return data.detail;
  }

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
}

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

const inputClass =
  "w-full rounded-xl border border-[#EAE4DC] bg-white px-4 py-3 text-sm text-[#171717] outline-none transition placeholder:text-[#A69A93] focus:border-[#F62440] focus:ring-2 focus:ring-[#F62440]/10 disabled:bg-[#F8F6F2] disabled:cursor-not-allowed";

function getVariantKey(color, size) {
  return `${color.trim().toLowerCase()}::${size.trim().toLowerCase()}`;
}

function createSku(productId, color, size) {
  const colorToken = color
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 35);

  const normalizedSize = size.trim().toUpperCase();
  const ukSizeMatch = normalizedSize.match(/^UK\s*(\d+(?:\.\d+)?)$/);

  const sizeToken = ukSizeMatch
    ? `UK${ukSizeMatch[1].replace(".", "").padStart(2, "0")}`
    : normalizedSize.replace(/[^A-Z0-9]+/g, "").slice(0, 20);

  return `SNK-${productId}-${colorToken}-${sizeToken}`;
}

function AdminProductCreatePage() {
  const navigate = useNavigate();

  const [product, setProduct] = useState(initialProduct);
  const [categories, setCategories] = useState([]);

  const [variants, setVariants] = useState([]);
  const [images, setImages] = useState([]);
  const [primaryImageIndex, setPrimaryImageIndex] = useState(0);
  const [cropTargetIndex, setCropTargetIndex] = useState(null);

  const [colorInput, setColorInput] = useState("");
  const [colorCodeInput, setColorCodeInput] = useState("#000000");
  const [sizeInput, setSizeInput] = useState("");

  const [availableColors, setAvailableColors] = useState([]);
  const [availableSizes, setAvailableSizes] = useState([]);
  const [excludedVariantKeys, setExcludedVariantKeys] = useState([]);

  const [savedVariantIndexes, setSavedVariantIndexes] = useState([]);
  const [uploadedImageIndexes, setUploadedImageIndexes] = useState([]);

  const [createdProductId, setCreatedProductId] = useState(null);

  const [loadingCategories, setLoadingCategories] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const isLocked = Boolean(createdProductId);

  useEffect(() => {
    const loadCategories = async () => {
      try {
        const response = await getCategories({ page_size: 50 });
        setCategories(response.results || []);
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setLoadingCategories(false);
      }
    };

    loadCategories();
  }, []);

  useEffect(() => {
    return () => {
      images.forEach((item) => URL.revokeObjectURL(item.preview));
    };
  }, [images]);

  const handleProductChange = (event) => {
    const { name, value, type, checked } = event.target;

    setProduct((previous) => ({
      ...previous,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  // Product images

  const handleAddImages = async (event) => {
    const selectedFiles = Array.from(event.target.files || []);
    const newImages = [];
    const rejectedFiles = [];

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

    for (const file of selectedFiles) {
      if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
        rejectedFiles.push(`${file.name}: Only JPEG, PNG and WEBP allowed.`);
        continue;
      }

      if (file.size > MAX_IMAGE_SIZE) {
        rejectedFiles.push(`${file.name}: Image must be below 5 MB.`);
        continue;
      }

      try {
        const { width, height } = await readImageDimensions(file);
        if (width < 200 || height < 200) {
          rejectedFiles.push(`${file.name}: Image must be at least 200x200 pixels.`);
          continue;
        }
        if (width > 6000 || height > 6000) {
          rejectedFiles.push(`${file.name}: Image dimensions cannot exceed 6000x6000 pixels.`);
          continue;
        }
      } catch {
        rejectedFiles.push(`${file.name}: Unable to read image file.`);
        continue;
      }

      newImages.push({
        file,
        preview: URL.createObjectURL(file),
        altText: product.name.trim() || file.name.replace(/\.[^/.]+$/, ""),
        color: "",
      });
    }

    if (rejectedFiles.length) {
      setError(rejectedFiles.join("\n"));
    } else {
      setError("");
    }

    if (newImages.length) {
      setImages((previous) => {
        const combined = [...previous, ...newImages];

        if (previous.length === 0) {
          setPrimaryImageIndex(0);
        }

        return combined;
      });
    }

    event.target.value = "";
  };

  const handleRemoveImage = (index) => {
    setImages((previous) => {
      const removed = previous[index];

      if (removed) {
        URL.revokeObjectURL(removed.preview);
      }

      const updated = previous.filter((_, itemIndex) => itemIndex !== index);

      setPrimaryImageIndex((current) => {
        if (updated.length === 0) return 0;
        if (current === index) return 0;
        if (current > index) return current - 1;
        return current;
      });

      return updated;
    });

    setUploadedImageIndexes((previous) =>
      previous
        .filter((itemIndex) => itemIndex !== index)
        .map((itemIndex) => (itemIndex > index ? itemIndex - 1 : itemIndex)),
    );
  };

  const handleImageAltText = (index, value) => {
    setImages((previous) =>
      previous.map((item, itemIndex) =>
        itemIndex === index ? { ...item, altText: value } : item,
      ),
    );
  };

  const handleImageColor = (index, value) => {
    setImages((previous) =>
      previous.map((item, itemIndex) =>
        itemIndex === index ? { ...item, color: value } : item,
      ),
    );
  };

  // Colour management

  const handleAddColor = () => {
    const name = colorInput.trim();
    const code = colorCodeInput.trim().toUpperCase();

    if (!name) {
      setError("Please enter a colour name.");
      return;
    }

    if (name.length > 50) {
      setError("Colour name cannot exceed 50 characters.");
      return;
    }

    if (!HEX_COLOR_REGEX.test(code)) {
      setError("Please enter a valid HEX colour code, e.g. #000000.");
      return;
    }

    if (
      availableColors.some(
        (item) => item.name.toLowerCase() === name.toLowerCase(),
      )
    ) {
      setError("This colour already exists.");
      return;
    }

    setAvailableColors((previous) => [...previous, { name, code }]);
    setColorInput("");
    setColorCodeInput("#000000");
    setError("");
  };

  const handleRemoveColor = (colorToRemove) => {
    setAvailableColors((previous) =>
      previous.filter((color) => color.name !== colorToRemove),
    );

    setImages((previous) =>
      previous.map((image) =>
        image.color === colorToRemove ? { ...image, color: "" } : image,
      ),
    );
  };

  // Size management

  const handleAddSize = () => {
    const size = sizeInput.trim();

    if (!size) return;

    if (
      availableSizes.some((item) => item.toLowerCase() === size.toLowerCase())
    ) {
      setError("This size already exists.");
      return;
    }

    if (size.length > 20) {
      setError("Size cannot exceed 20 characters.");
      return;
    }

    setAvailableSizes((previous) => [...previous, size]);
    setSizeInput("");
    setError("");
  };

  const handleRemoveSize = (sizeToRemove) => {
    setAvailableSizes((previous) =>
      previous.filter((size) => size !== sizeToRemove),
    );
  };

  // Generate variants

  const handleGenerateVariants = () => {
    if (availableColors.length === 0 || availableSizes.length === 0) {
      setError("Please add at least one colour and one size.");
      return;
    }

    const existingVariants = new Map(
      variants.map((variant) => [
        getVariantKey(variant.color, variant.size),
        variant,
      ]),
    );

    const generatedVariants = availableColors.flatMap((color) =>
      availableSizes
        .filter((size) => {
          const key = getVariantKey(color.name, size);
          return !excludedVariantKeys.includes(key);
        })
        .map((size) => {
          const key = getVariantKey(color.name, size);
          const existingVariant = existingVariants.get(key);

          if (existingVariant) {
            return {
              ...existingVariant,
              color_code: color.code,
            };
          }

          return createEmptyVariant(size, color.name, color.code);
        }),
    );

    if (generatedVariants.length === 0) {
      setError("No available combinations to generate.");
      return;
    }

    setVariants(generatedVariants);
    setSavedVariantIndexes([]);
    setError("");
  };

  const handleVariantChange = (index, field, value) => {
    setVariants((previous) =>
      previous.map((variant, itemIndex) =>
        itemIndex === index ? { ...variant, [field]: value } : variant,
      ),
    );
  };

  const handleRemoveVariant = (index) => {
    const variantToRemove = variants[index];

    if (variantToRemove) {
      const key = getVariantKey(variantToRemove.color, variantToRemove.size);

      setExcludedVariantKeys((previous) =>
        previous.includes(key) ? previous : [...previous, key],
      );
    }

    setVariants((previous) =>
      previous.filter((_, itemIndex) => itemIndex !== index),
    );
  };

  // Form validation

  const validateForm = () => {
    if (!product.name.trim()) {
      return "Product name is required.";
    }

    if (!product.brand_name.trim()) {
      return "Brand name is required.";
    }

    if (!product.category) {
      return "Please select a category.";
    }

    if (!product.price || Number(product.price) <= 0) {
      return "Selling price must be greater than zero.";
    }

    if (
      product.compare_at_price &&
      Number(product.compare_at_price) <= Number(product.price)
    ) {
      return "Compare-at price must be greater than selling price.";
    }

    if (images.length === 0) {
      return "Please upload at least one product image.";
    }

    if (variants.length === 0) {
      return "Please generate at least one product variant.";
    }

    for (let index = 0; index < variants.length; index += 1) {
      const variant = variants[index];

      if (!variant.size.trim() || !variant.color.trim()) {
        return `Variant ${index + 1}: Size and colour are required.`;
      }

      if (!HEX_COLOR_REGEX.test(variant.color_code || "")) {
        return `Variant ${index + 1}: Please provide a valid HEX colour code.`;
      }

      const stockStr = String(variant.stock_quantity ?? "").trim();
      if (
        stockStr === "" ||
        !Number.isInteger(Number(stockStr)) ||
        Number(stockStr) < 0
      ) {
        return `Variant ${index + 1}: Stock must be a valid non-negative number.`;
      }

      const thresholdStr = String(variant.low_stock_threshold ?? "").trim();
      if (
        thresholdStr === "" ||
        !Number.isInteger(Number(thresholdStr)) ||
        Number(thresholdStr) < 0
      ) {
        return `Variant ${index + 1}: Low-stock threshold must be a valid non-negative number.`;
      }
    }

    const highlightLines = (product.highlightsText || "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    if (highlightLines.some((line) => line.length > 160)) {
      return "Each product highlight must not exceed 160 characters.";
    }

    const combinations = variants.map((item) =>
      getVariantKey(item.color, item.size),
    );

    if (new Set(combinations).size !== combinations.length) {
      return "Duplicate size and colour combinations are not allowed.";
    }

    const generatedSkus = variants.map((variant) =>
      createSku("PRODUCT_ID", variant.color, variant.size).toLowerCase(),
    );

    if (new Set(generatedSkus).size !== generatedSkus.length) {
      return "Two or more variants generate the same SKU. Check their colour and size names.";
    }

    for (let index = 0; index < images.length; index += 1) {
      const imageColor = images[index].color;

      if (
        imageColor &&
        !availableColors.some(
          (color) => color.name.toLowerCase() === imageColor.toLowerCase(),
        )
      ) {
        return `Image ${index + 1}: Selected colour is not available.`;
      }
    }

    return "";
  };

  // Submit product

  const handleSubmit = async (event) => {
    event.preventDefault();

    setError("");
    setSuccess("");

    if (!createdProductId) {
      const validationError = validateForm();

      if (validationError) {
        setError(validationError);
        return;
      }
    }

    setSaving(true);

    try {
      let productId = createdProductId;

      // Step 1: Create product.
      if (!productId) {
        const highlights = (product.highlightsText || "")
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean)
          .slice(0, 10);

        const payload = {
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
        delete payload.highlightsText;

        const createdProduct = await createProduct(payload);

        productId = createdProduct.id;
        setCreatedProductId(productId);
      }

      // Step 2: Create variants.
      for (let index = 0; index < variants.length; index += 1) {
        if (savedVariantIndexes.includes(index)) continue;

        const variant = variants[index];
        const sku = createSku(productId, variant.color, variant.size);

        await createProductVariant(productId, {
          sku,
          size: variant.size.trim(),
          color: variant.color.trim(),
          color_code: variant.color_code.trim().toUpperCase(),
          stock_quantity: Number(variant.stock_quantity),
          low_stock_threshold: Number(variant.low_stock_threshold),
          is_active: variant.is_active,
        });

        setSavedVariantIndexes((previous) => [...previous, index]);
      }

      // Step 3: Upload images with their selected colours.
      for (let index = 0; index < images.length; index += 1) {
        if (uploadedImageIndexes.includes(index)) continue;

        const item = images[index];
        const formData = new FormData();

        formData.append("image", item.file);
        formData.append("alt_text", item.altText.trim());
        formData.append("color", item.color || "");
        formData.append("is_primary", String(index === primaryImageIndex));
        formData.append("display_order", String(index));

        await uploadProductImage(productId, formData);

        setUploadedImageIndexes((previous) => [...previous, index]);
      }

      setSuccess("Product, variants and images saved successfully!");

      setTimeout(() => {
        navigate("/admin/products");
      }, 1200);
    } catch (err) {
      setError(
        createdProductId
          ? `Product setup is partially complete. Your product has been created. Retry to finish the remaining items.\n${getErrorMessage(err)}`
          : getErrorMessage(err),
      );
    } finally {
      setSaving(false);
    }
  };

  const completedVariantCount = savedVariantIndexes.length;
  const completedImageCount = uploadedImageIndexes.length;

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

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-[#FFF0F1] px-3 py-1.5">
              <Package size={13} className="text-[#F62440]" />
              <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#F62440]">
                Catalog Management
              </span>
            </div>

            <h2 className="font-heading text-3xl font-extrabold tracking-tight text-[#171717] sm:text-[34px]">
              Add New Product
            </h2>

            <p className="mt-2 text-sm text-[#686868]">
              Set up product information, images, variants and inventory.
            </p>
          </div>
        </div>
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

      {isLocked && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-800">
          Product created (ID: {createdProductId}). The form is locked while the
          remaining variants and images are being saved. Use Retry if any upload
          failed.
          <p className="mt-2 font-semibold">
            Variants: {completedVariantCount}/{variants.length} · Images:{" "}
            {completedImageCount}/{images.length}
          </p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Basic Information */}
        <section className="rounded-2xl border border-[#EAE4DC] bg-white p-5 sm:p-7">
          <SectionHeader
            number="01"
            title="Basic Information"
            description="Enter the main details of your sneaker product."
          />

          <fieldset disabled={isLocked} className="space-y-5">
            <Field label="Product Name" required>
              <input
                name="name"
                value={product.name}
                onChange={handleProductChange}
                maxLength={200}
                required
                placeholder="e.g. Nike Air Max 270"
                className={inputClass}
              />
            </Field>

            <div className="grid gap-5 sm:grid-cols-2">
              <Field
                label="Brand"
                required
                hint="Existing active brand reuse cheyyum; illenkil backend create cheyyum."
              >
                <input
                  name="brand_name"
                  value={product.brand_name}
                  onChange={handleProductChange}
                  maxLength={100}
                  required
                  placeholder="e.g. Nike"
                  className={inputClass}
                />
              </Field>

              <Field label="Category" required>
                <select
                  name="category"
                  value={product.category}
                  onChange={handleProductChange}
                  required
                  disabled={loadingCategories}
                  className={inputClass}
                >
                  <option value="">
                    {loadingCategories
                      ? "Loading categories..."
                      : "Select category"}
                  </option>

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
                placeholder="Describe the product, materials, features and details..."
                className={`${inputClass} resize-y`}
              />
            </Field>

            <Field label="Product Highlights (one per line, optional)">
              <textarea
                name="highlightsText"
                value={product.highlightsText || ""}
                onChange={handleProductChange}
                rows={4}
                placeholder={"Breathable mesh upper\nResponsive foam cushioning\nDurable rubber outsole"}
                className={`${inputClass} resize-y`}
              />
            </Field>
          </fieldset>
        </section>

        {/* Pricing */}
        <section className="rounded-2xl border border-[#EAE4DC] bg-white p-5 sm:p-7">
          <SectionHeader
            number="02"
            title="Pricing"
            description="Set the selling price and original price."
          />

          <fieldset disabled={isLocked} className="grid gap-5 sm:grid-cols-2">
            <Field label="Selling Price (₹)" required>
              <input
                type="number"
                name="price"
                value={product.price}
                onChange={handleProductChange}
                min="0.01"
                step="0.01"
                required
                placeholder="2999"
                className={inputClass}
              />
            </Field>

            <Field
              label="Compare-at Price (₹)"
              hint="Original price; must be higher than selling price."
            >
              <input
                type="number"
                name="compare_at_price"
                value={product.compare_at_price}
                onChange={handleProductChange}
                min="0.01"
                step="0.01"
                placeholder="3999"
                className={inputClass}
              />
            </Field>
          </fieldset>
        </section>

        {/* Images */}
        <section className="rounded-2xl border border-[#EAE4DC] bg-white p-5 sm:p-7">
          <SectionHeader
            number="03"
            title="Product Images"
            description="Upload multiple product images, assign a colour to each image and select the main display image."
          />

          <fieldset disabled={isLocked}>
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#EAE4DC] bg-[#FFFCF8] px-5 py-10 text-center transition hover:border-[#F62440] hover:bg-[#FFF8F7]">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#FFF0F1] text-[#F62440]">
                <Upload size={22} />
              </div>

              <p className="mt-4 text-sm font-bold text-[#171717]">
                Click to upload product images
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

            {images.length > 0 ? (
              <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {images.map((item, index) => (
                  <div
                    key={`${item.file.name}-${index}`}
                    className={`overflow-hidden rounded-xl border ${
                      primaryImageIndex === index
                        ? "border-[#F62440] ring-2 ring-[#F62440]/10"
                        : "border-[#EAE4DC]"
                    }`}
                  >
                    <div className="relative aspect-[4/3] bg-[#F8F5F0]">
                      <img
                        src={item.preview}
                        alt={item.altText}
                        className="h-full w-full object-contain"
                      />

                      {primaryImageIndex === index && (
                        <span className="absolute left-3 top-3 rounded-full bg-[#F62440] px-3 py-1 text-[10px] font-bold text-white">
                          PRIMARY IMAGE
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => handleRemoveImage(index)}
                        className="absolute right-3 top-3 rounded-lg bg-white p-2 text-red-500 shadow-sm transition hover:bg-red-50"
                        aria-label="Remove image"
                      >
                        <X size={16} />
                      </button>
                    </div>

                    <div className="space-y-3 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-semibold text-[#686868]">
                          {item.file.name}
                        </p>
                        <button
                          type="button"
                          onClick={() => setCropTargetIndex(index)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#EAE4DC] px-2 py-1 text-[11px] font-semibold text-[#171717] hover:border-[#F62440] hover:text-[#F62440]"
                        >
                          <Crop size={12} />
                          Crop
                        </button>
                      </div>

                      <input
                        type="text"
                        value={item.altText}
                        onChange={(event) =>
                          handleImageAltText(index, event.target.value)
                        }
                        placeholder="Image alt text"
                        className="w-full rounded-lg border border-[#EAE4DC] px-3 py-2 text-xs outline-none focus:border-[#F62440]"
                      />

                      <div>
                        <label className="mb-2 block text-xs font-semibold text-[#686868]">
                          Image Colour
                        </label>

                        <select
                          value={item.color}
                          onChange={(event) =>
                            handleImageColor(index, event.target.value)
                          }
                          className="w-full rounded-lg border border-[#EAE4DC] bg-white px-3 py-2 text-xs outline-none focus:border-[#F62440]"
                        >
                          <option value="">Common Image (No Colour)</option>

                          {availableColors.map((color) => (
                            <option key={color.name} value={color.name}>
                              {color.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#171717]">
                        <input
                          type="radio"
                          name="primaryImage"
                          checked={primaryImageIndex === index}
                          onChange={() => setPrimaryImageIndex(index)}
                          className="accent-[#F62440]"
                        />
                        Set as primary image
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-5 flex items-center justify-center gap-2 rounded-xl bg-[#F8F5F0] py-8 text-sm text-[#99918A]">
                <ImagePlus size={18} />
                No images selected yet.
              </div>
            )}
          </fieldset>
        </section>

        {/* Variants */}
        <section className="rounded-2xl border border-[#EAE4DC] bg-white p-5 sm:p-7">
          <SectionHeader
            number="04"
            title="Product Variants"
            description="Add colours and sizes. Generate combinations and manage stock individually."
          />

          <fieldset disabled={isLocked} className="space-y-6">
            <div className="rounded-xl border border-[#EAE4DC] bg-[#FFFCF8] p-4 sm:p-5">
              <Field
                label="Available Colours"
                hint="Enter a colour name and choose its HEX colour. Each generated size variant will inherit this colour."
              >
                <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                  <input
                    value={colorInput}
                    onChange={(event) => setColorInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        handleAddColor();
                      }
                    }}
                    maxLength={50}
                    placeholder="e.g. Black / White"
                    className={inputClass}
                  />

                  <button
                    type="button"
                    onClick={handleAddColor}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FFF0F1] px-5 py-3 text-sm font-bold text-[#F62440] transition hover:bg-[#FFE4E7]"
                  >
                    <Plus size={17} />
                    Add Colour
                  </button>
                </div>

                <div className="mt-3 flex flex-wrap items-end gap-4">
                  <div>
                    <label className="mb-2 block text-xs font-semibold text-[#686868]">
                      Choose colour
                    </label>
                    <input
                      type="color"
                      value={colorCodeInput}
                      onChange={(event) =>
                        setColorCodeInput(event.target.value.toUpperCase())
                      }
                      className="h-12 w-16 cursor-pointer rounded-lg border border-[#EAE4DC] bg-white p-1"
                      aria-label="Choose colour"
                    />
                  </div>

                  <div className="min-w-[160px] flex-1">
                    <label className="mb-2 block text-xs font-semibold text-[#686868]">
                      HEX Code
                    </label>
                    <input
                      type="text"
                      value={colorCodeInput}
                      onChange={(event) =>
                        setColorCodeInput(event.target.value.toUpperCase())
                      }
                      maxLength={7}
                      placeholder="#000000"
                      className={inputClass}
                    />
                  </div>
                </div>
              </Field>

              {availableColors.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-3">
                  {availableColors.map((color) => (
                    <div
                      key={color.name}
                      className="inline-flex items-center gap-3 rounded-xl border border-[#EAE4DC] bg-white px-3 py-2"
                    >
                      <span
                        className="h-7 w-7 shrink-0 rounded-full border border-black/10"
                        style={{ backgroundColor: color.code }}
                        aria-label={`${color.name} colour swatch`}
                      />

                      <div>
                        <p className="text-xs font-semibold text-[#171717]">
                          {color.name}
                        </p>
                        <p className="text-[10px] text-[#99918A]">
                          {color.code}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemoveColor(color.name)}
                        className="ml-1 text-[#99918A] transition hover:text-red-500"
                        aria-label={`Remove ${color.name}`}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Size input */}
            <div className="rounded-xl border border-[#EAE4DC] bg-[#FFFCF8] p-4 sm:p-5">
              <Field
                label="Available Sizes"
                hint="Type a size and add it. Example: UK 7, UK 8, UK 9."
              >
                <div className="flex flex-col gap-3 sm:flex-row">
                  <input
                    value={sizeInput}
                    onChange={(event) => setSizeInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        handleAddSize();
                      }
                    }}
                    maxLength={20}
                    placeholder="e.g. UK 8"
                    className={inputClass}
                  />

                  <button
                    type="button"
                    onClick={handleAddSize}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#FFF0F1] px-5 py-3 text-sm font-bold text-[#F62440] transition hover:bg-[#FFE4E7]"
                  >
                    <Plus size={17} />
                    Add Size
                  </button>
                </div>
              </Field>

              {availableSizes.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {availableSizes.map((size) => (
                    <span
                      key={size}
                      className="inline-flex items-center gap-2 rounded-lg border border-[#EAE4DC] bg-white px-3 py-2 text-xs font-semibold text-[#171717]"
                    >
                      {size}
                      <button
                        type="button"
                        onClick={() => handleRemoveSize(size)}
                        className="text-[#99918A] transition hover:text-red-500"
                        aria-label={`Remove ${size}`}
                      >
                        <X size={14} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Generate button */}
            <div className="flex flex-col gap-3 rounded-xl border border-dashed border-[#F6B5BE] bg-[#FFF8F7] p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-bold text-[#171717]">
                  Generate Size × Colour Variants
                </p>
                <p className="mt-1 text-xs text-[#686868]">
                  {availableColors.length} colours × {availableSizes.length}{" "}
                  sizes
                </p>
              </div>

              <button
                type="button"
                onClick={handleGenerateVariants}
                disabled={!availableColors.length || !availableSizes.length}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#F62440] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#D91D36] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Package size={17} />
                Generate Variants
              </button>
            </div>

            {/* Generated variants */}
            {variants.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#EAE4DC] bg-[#FFFCF8] px-5 py-10 text-center">
                <Package size={27} className="mx-auto text-[#C4B9B0]" />
                <p className="mt-3 text-sm font-semibold text-[#686868]">
                  No variants generated yet
                </p>
                <p className="mt-1 text-xs text-[#99918A]">
                  Add colours and sizes, then click Generate Variants.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-[#171717]">
                    Generated Variants ({variants.length})
                  </h4>
                  <p className="text-xs text-[#686868]">
                    Remove combinations that are unavailable.
                  </p>
                </div>

                {variants.map((variant, index) => (
                  <div
                    key={getVariantKey(variant.color, variant.size)}
                    className="rounded-xl border border-[#EAE4DC] bg-[#FFFCF8] p-4 sm:p-5"
                  >
                    <div className="mb-5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span
                          className="h-9 w-9 shrink-0 rounded-full border border-black/10"
                          style={{ backgroundColor: variant.color_code }}
                          aria-label={`${variant.color} swatch`}
                        />

                        <div>
                          <p className="text-sm font-bold text-[#171717]">
                            {variant.color} / {variant.size}
                          </p>
                          <p className="mt-1 text-xs text-[#99918A]">
                            Variant {index + 1} · {variant.color_code}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemoveVariant(index)}
                        className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-red-500 transition hover:bg-red-50"
                      >
                        <Trash2 size={15} />
                        Remove
                      </button>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Colour">
                        <input
                          value={variant.color}
                          disabled
                          className={inputClass}
                        />
                      </Field>

                      <Field label="Size">
                        <input
                          value={variant.size}
                          disabled
                          className={inputClass}
                        />
                      </Field>

                      <Field label="Colour HEX">
                        <div className="flex items-center gap-3 rounded-xl border border-[#EAE4DC] bg-white px-3 py-2">
                          <span
                            className="h-8 w-8 shrink-0 rounded-lg border border-black/10"
                            style={{ backgroundColor: variant.color_code }}
                          />
                          <span className="text-sm font-semibold text-[#686868]">
                            {variant.color_code}
                          </span>
                        </div>
                      </Field>

                      <Field label="SKU">
                        <div className="rounded-xl border border-[#EAE4DC] bg-[#F8F6F2] px-4 py-3 text-xs text-[#686868]">
                          Automatically generated after product creation
                        </div>
                      </Field>

                      <Field label="Stock Quantity" required>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={variant.stock_quantity}
                          onChange={(event) =>
                            handleVariantChange(
                              index,
                              "stock_quantity",
                              event.target.value,
                            )
                          }
                          className={inputClass}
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
                              index,
                              "low_stock_threshold",
                              event.target.value,
                            )
                          }
                          className={inputClass}
                        />
                      </Field>
                    </div>

                    <label className="mt-5 flex items-center gap-2 text-sm font-medium text-[#171717]">
                      <input
                        type="checkbox"
                        checked={variant.is_active}
                        onChange={(event) =>
                          handleVariantChange(
                            index,
                            "is_active",
                            event.target.checked,
                          )
                        }
                        className="h-4 w-4 accent-[#F62440]"
                      />
                      Variant is active
                    </label>
                  </div>
                ))}
              </div>
            )}
          </fieldset>
        </section>

        {/* Product Settings */}
        <section className="rounded-2xl border border-[#EAE4DC] bg-white p-5 sm:p-7">
          <SectionHeader
            number="05"
            title="Product Settings"
            description="Control product visibility and featured status."
          />

          <fieldset disabled={isLocked} className="flex flex-wrap gap-8">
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
          </fieldset>
        </section>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-end gap-3 rounded-2xl border border-[#EAE4DC] bg-white p-5">
          <button
            type="button"
            onClick={() => navigate("/admin/products")}
            disabled={saving}
            className="rounded-xl border border-[#EAE4DC] px-5 py-3 text-sm font-semibold text-[#686868] transition hover:bg-[#F8F5F0] disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="submit"
            disabled={saving || Boolean(success)}
            className="inline-flex min-w-[180px] items-center justify-center gap-2 rounded-xl bg-[#F62440] px-6 py-3 text-sm font-bold text-white transition hover:bg-[#D91D36] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? (
              <>
                <LoaderCircle size={17} className="animate-spin" />
                Saving...
              </>
            ) : createdProductId ? (
              <>
                <CheckCircle2 size={17} />
                Retry Remaining Setup
              </>
            ) : (
              <>
                <Plus size={17} />
                Create Product
              </>
            )}
          </button>
        </div>
      </form>

      <ImageCropModal
        imageItem={cropTargetIndex !== null ? images[cropTargetIndex] : null}
        onCancel={() => setCropTargetIndex(null)}
        onApply={(_item, croppedFile, previewUrl) => {
          setImages((prev) =>
            prev.map((img, idx) =>
              idx === cropTargetIndex
                ? { ...img, file: croppedFile, preview: previewUrl }
                : img
            )
          );
          setCropTargetIndex(null);
        }}
      />
    </div>
  );
}

export default AdminProductCreatePage;
