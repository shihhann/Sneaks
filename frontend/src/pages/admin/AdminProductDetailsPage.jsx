import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import {
  ArrowLeft,
  Pencil,
  Package,
  ImageIcon,
  LoaderCircle,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Star,
  CalendarDays,
  Tag,
  Boxes,
} from "lucide-react";

import {
  getProduct,
  getProductVariants,
  getProductImages,
} from "../../services/productService";

const formatPrice = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));

const formatDate = (value) => {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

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

function StatusBadge({ active, label }) {
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${
        active ? "bg-[#EAF5EE] text-[#27804A]" : "bg-[#FFF0F1] text-[#D94B5B]"
      }`}
    >
      {active ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
      {label}
    </span>
  );
}

function InfoItem({ label, value }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-[#99918A]">{label}</p>
      <p className="mt-1.5 break-words text-sm font-semibold text-[#171717]">
        {value ?? "—"}
      </p>
    </div>
  );
}

function Section({ title, description, icon: Icon, children }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-[#EAE4DC] bg-white">
      <div className="flex items-center gap-3 border-b border-[#EAE4DC] px-5 py-5 sm:px-6">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFF0F1] text-[#F62440]">
          <Icon size={19} />
        </div>
        <div>
          <h3 className="font-heading text-base font-bold text-[#171717]">
            {title}
          </h3>
          {description && (
            <p className="mt-1 text-xs text-[#99918A]">{description}</p>
          )}
        </div>
      </div>
      <div className="p-5 sm:p-6">{children}</div>
    </section>
  );
}

function AdminProductDetailsPage() {
  const { productId } = useParams();
  const navigate = useNavigate();

  const [product, setProduct] = useState(null);
  const [variants, setVariants] = useState([]);
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const [productData, variantData, imageData] = await Promise.all([
        getProduct(productId),
        getProductVariants(productId),
        getProductImages(productId),
      ]);

      setProduct(productData);
      setVariants(Array.isArray(variantData) ? variantData : []);
      setImages(Array.isArray(imageData) ? imageData : []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center gap-3 text-sm font-medium text-[#686868]">
        <LoaderCircle size={21} className="animate-spin text-[#F62440]" />
        Loading product details...
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="rounded-2xl border border-[#EAE4DC] bg-white p-8 text-center">
        <AlertCircle size={30} className="mx-auto text-red-500" />
        <h3 className="mt-4 font-heading text-lg font-bold text-[#171717]">
          Product details unavailable
        </h3>
        <p className="mt-2 whitespace-pre-line text-sm text-[#686868]">
          {error || "Product could not be found."}
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <button
            type="button"
            onClick={loadData}
            className="rounded-xl border border-[#EAE4DC] px-5 py-3 text-sm font-semibold text-[#686868] hover:bg-[#F8F5F0]"
          >
            Retry
          </button>
          <button
            type="button"
            onClick={() => navigate("/admin/products")}
            className="rounded-xl bg-[#F62440] px-5 py-3 text-sm font-bold text-white hover:bg-[#D91D36]"
          >
            Back to Products
          </button>
        </div>
      </div>
    );
  }

  const activeVariants = variants.filter((variant) => variant.is_active);

  const totalStock = variants.reduce(
    (sum, variant) => sum + Number(variant.stock_quantity || 0),
    0,
  );

  const availableStock = totalStock;

  const activeImages = images.filter((image) => image.image);
  const primaryImage = activeImages.find((image) => image.is_primary);

  return (
    <div className="mx-auto w-full max-w-[1200px] space-y-7 pb-10">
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
          <div className="min-w-0">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-[#FFF0F1] px-3 py-1.5">
              <Package size={13} className="text-[#F62440]" />
              <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#F62440]">
                Catalog Management
              </span>
            </div>

            <h2 className="break-words font-heading text-3xl font-extrabold tracking-tight text-[#171717] sm:text-[34px]">
              Product Details
            </h2>

            <p className="mt-2 text-sm text-[#686868]">
              View product information, images, variants and inventory.
            </p>
          </div>

          <button
            type="button"
            onClick={() => navigate(`/admin/products/${productId}/edit`)}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#F62440] px-5 text-sm font-bold text-white transition hover:bg-[#D91D36]"
          >
            <Pencil size={16} />
            Edit Product
          </button>
        </div>
      </section>

      {/* Product Summary */}
      <section className="overflow-hidden rounded-2xl border border-[#EAE4DC] bg-white">
        <div className="grid gap-6 p-5 sm:grid-cols-[220px_1fr] sm:p-7">
          <div className="aspect-square overflow-hidden rounded-2xl border border-[#EAE4DC] bg-[#F8F5F0]">
            {primaryImage ? (
              <img
                src={primaryImage.image}
                alt={primaryImage.alt_text || product.name}
                className="h-full w-full object-contain"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-[#C4B9B0]">
                <Package size={48} />
              </div>
            )}
          </div>

          <div className="flex min-w-0 flex-col justify-center">
            <p className="text-xs font-bold uppercase tracking-wider text-[#F62440]">
              {product.brand || "Unbranded"}
            </p>

            <h1 className="mt-2 break-words font-heading text-2xl font-extrabold text-[#171717] sm:text-3xl">
              {product.name}
            </h1>

            <p className="mt-2 text-sm text-[#686868]">
              {product.category_name || "Uncategorized"} ·{" "}
              {product.gender || "—"}
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <StatusBadge
                active={product.is_active}
                label={product.is_active ? "Active" : "Inactive"}
              />

              {product.is_featured && (
                <span className="inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700">
                  <Star size={13} />
                  Featured
                </span>
              )}
            </div>

            <div className="mt-6 flex flex-wrap items-baseline gap-3">
              <span className="font-heading text-2xl font-extrabold text-[#171717]">
                {formatPrice(product.price)}
              </span>

              {product.compare_at_price && (
                <span className="text-sm text-[#99918A] line-through">
                  {formatPrice(product.compare_at_price)}
                </span>
              )}
            </div>

            <p className="mt-3 text-xs text-[#99918A]">
              Product ID: {product.id}
            </p>
          </div>
        </div>
      </section>

      {/* Inventory Summary */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Total Variants", value: variants.length },
          { label: "Active Variants", value: activeVariants.length },
          { label: "Total Stock", value: totalStock },
          { label: "Available Stock", value: availableStock },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-2xl border border-[#EAE4DC] bg-white p-5"
          >
            <p className="text-sm font-medium text-[#686868]">{item.label}</p>
            <p className="mt-3 font-heading text-3xl font-extrabold text-[#171717]">
              {item.value}
            </p>
          </div>
        ))}
      </section>

      {/* Basic Information */}
      <Section
        title="Basic Information"
        description="Product identity and classification"
        icon={Tag}
      >
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <InfoItem label="Product Name" value={product.name} />
          <InfoItem label="Brand" value={product.brand} />
          <InfoItem label="Category" value={product.category_name} />
          <InfoItem
            label="Gender"
            value={
              product.gender
                ? product.gender.charAt(0).toUpperCase() +
                  product.gender.slice(1)
                : "—"
            }
          />
          <InfoItem label="Slug" value={product.slug} />
          <InfoItem label="Product ID" value={product.id} />
        </div>

        <div className="mt-6 border-t border-[#F3EEE7] pt-5">
          <p className="text-xs font-medium text-[#99918A]">Description</p>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-[#686868]">
            {product.description || "No description provided."}
          </p>
        </div>
      </Section>

      {/* Pricing */}
      <Section
        title="Pricing Information"
        description="Product selling and comparison prices"
        icon={Tag}
      >
        <div className="grid gap-6 sm:grid-cols-3">
          <InfoItem label="Selling Price" value={formatPrice(product.price)} />
          <InfoItem
            label="Compare-at Price"
            value={
              product.compare_at_price
                ? formatPrice(product.compare_at_price)
                : "Not set"
            }
          />
          <InfoItem
            label="Price Difference"
            value={
              product.compare_at_price &&
              Number(product.compare_at_price) > Number(product.price)
                ? formatPrice(
                    Number(product.compare_at_price) - Number(product.price),
                  )
                : "—"
            }
          />
        </div>
      </Section>

      {/* Images */}
      <Section
        title="Product Images"
        description={`${activeImages.length} image(s) associated with this product`}
        icon={ImageIcon}
      >
        {activeImages.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {activeImages.map((image) => (
              <div
                key={image.id}
                className={`overflow-hidden rounded-xl border ${
                  image.is_primary
                    ? "border-[#F62440] ring-2 ring-[#F62440]/10"
                    : "border-[#EAE4DC]"
                }`}
              >
                <div className="relative aspect-[4/3] bg-[#F8F5F0]">
                  <img
                    src={image.image}
                    alt={image.alt_text || product.name}
                    className="h-full w-full object-contain"
                  />

                  {image.is_primary && (
                    <span className="absolute left-3 top-3 rounded-full bg-[#F62440] px-3 py-1.5 text-[10px] font-bold text-white">
                      PRIMARY IMAGE
                    </span>
                  )}
                </div>

                <div className="space-y-1 p-3">
                  <p className="text-xs font-semibold text-[#171717]">
                    Image #{image.id}
                  </p>
                  <p className="text-xs text-[#99918A]">
                    {image.alt_text || "No alt text"}
                  </p>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="py-8 text-center text-sm text-[#99918A]">
            No product images available.
          </p>
        )}
      </Section>

      {/* Variants */}
      <Section
        title="Product Variants"
        description="Sizes, colours, SKUs and stock information"
        icon={Boxes}
      >
        {variants.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[750px] text-left">
              <thead>
                <tr className="bg-[#FAF8F4] text-[10px] font-bold uppercase tracking-wider text-[#99918A]">
                  <th className="px-4 py-4">SKU</th>
                  <th className="px-4 py-4">Size</th>
                  <th className="px-4 py-4">Colour</th>
                  <th className="px-4 py-4">Stock</th>
                  <th className="px-4 py-4">Available</th>
                  <th className="px-4 py-4">Status</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[#F3EEE7]">
                {variants.map((variant) => {
                  const stock = Number(variant.stock_quantity || 0);
                  const available = stock;

                  return (
                    <tr key={variant.id}>
                      <td className="px-4 py-4 text-sm font-semibold text-[#171717]">
                        {variant.sku}
                      </td>

                      <td className="px-4 py-4 text-sm text-[#686868]">
                        {variant.size}
                      </td>

                      <td className="px-4 py-4">
                        <div className="flex items-center gap-2 text-sm text-[#686868]">
                          <span
                            className="h-5 w-5 rounded-full border border-[#EAE4DC]"
                            style={{
                              backgroundColor: variant.color_code || "#FFFFFF",
                            }}
                          />
                          {variant.color || "—"}
                        </div>
                      </td>

                      <td className="px-4 py-4 text-sm font-semibold text-[#171717]">
                        {stock}
                      </td>

                      <td className="px-4 py-4 text-sm font-semibold text-[#27804A]">
                        {available}
                      </td>

                      <td className="px-4 py-4">
                        <StatusBadge
                          active={variant.is_active}
                          label={variant.is_active ? "Active" : "Inactive"}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="py-8 text-center text-sm text-[#99918A]">
            No variants available.
          </p>
        )}

        <div className="mt-5 grid gap-4 border-t border-[#F3EEE7] pt-5 sm:grid-cols-2">
          <InfoItem label="Total Stock" value={totalStock} />
          <InfoItem label="Total Available Stock" value={availableStock} />
        </div>
      </Section>

      {/* Product Settings */}
      <Section
        title="Product Settings"
        description="Visibility and product status"
        icon={Package}
      >
        <div className="flex flex-wrap gap-3">
          <StatusBadge
            active={product.is_active}
            label={product.is_active ? "Product Active" : "Product Inactive"}
          />

          <StatusBadge
            active={product.is_featured}
            label={product.is_featured ? "Featured Product" : "Not Featured"}
          />
        </div>

        <div className="mt-6 grid gap-6 border-t border-[#F3EEE7] pt-5 sm:grid-cols-2">
          <InfoItem label="Created At" value={formatDate(product.created_at)} />
          <InfoItem
            label="Last Updated"
            value={formatDate(product.updated_at)}
          />
        </div>
      </Section>

      {/* Inventory Details */}
      <Section
        title="Inventory Overview"
        description="Stock allocation across all variants"
        icon={CalendarDays}
      >
        <div className="grid gap-6 sm:grid-cols-2">
          <InfoItem label="Total Stock" value={totalStock} />
          <InfoItem label="Available Stock" value={availableStock} />
        </div>
      </Section>

      {/* Bottom Action */}
      <div className="flex flex-wrap justify-end gap-3">
        <button
          type="button"
          onClick={() => navigate("/admin/products")}
          className="rounded-xl border border-[#EAE4DC] px-5 py-3 text-sm font-semibold text-[#686868] transition hover:bg-[#F8F5F0]"
        >
          Back to Products
        </button>

        <button
          type="button"
          onClick={() => navigate(`/admin/products/${productId}/edit`)}
          className="inline-flex items-center gap-2 rounded-xl bg-[#F62440] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#D91D36]"
        >
          <Pencil size={16} />
          Edit Product
        </button>
      </div>
    </div>
  );
}

export default AdminProductDetailsPage;
