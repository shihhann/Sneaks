import { useEffect, useMemo, useState } from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router";
import {
  CheckCircle2,
  ChevronRight,
  Heart,
  ShoppingBag,
  Star,
} from "lucide-react";

import { getDiscountPercentage } from "../../utils/pricing";

const MAX_CART_ITEM_QUANTITY = 10;

import CustomerNavbar from "../../components/customer/CustomerNavbar";
import CustomerFooter from "../../components/customer/CustomerFooter";

import ProductGallery from "../../components/customer/product/ProductGallery";
import ProductColorSelector from "../../components/customer/product/ProductColorSelector";
import ProductSizeSelector from "../../components/customer/product/ProductSizeSelector";
import ProductQuantitySelector from "../../components/customer/product/ProductQuantitySelector";
import ProductRecommendations from "../../components/customer/product/ProductRecommendations";
import ProductReviewsSection from "../../components/customer/product/ProductReviewsSection";

import { getPublicProductDetails } from "../../services/productService";
import { addToCart } from "../../services/cartService";
import { useAuth } from "../../context/AuthContext";
import { useWishlist } from "../../context/WishlistContext";

function ProductDetailsPage() {
  const { productId } = useParams();

  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const requestedVariantId = searchParams.get("variant");

  const { user, isAuthenticated, isLoading: authLoading } = useAuth();

  const {
    isLoading: wishlistLoading,
    isMutating: wishlistMutating,
    addVariant,
    removeItem,
    refreshWishlist,
    items: wishlistItems,
    isVariantInWishlist,
  } = useWishlist();

  const [product, setProduct] = useState(null);
  const [selectedColor, setSelectedColor] = useState("");
  const [selectedSize, setSelectedSize] = useState("");
  const [quantity, setQuantity] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [cartLoading, setCartLoading] = useState(false);
  const [cartMessage, setCartMessage] = useState("");
  const [cartError, setCartError] = useState("");

  const [wishlistMessage, setWishlistMessage] = useState("");
  const [wishlistError, setWishlistError] = useState("");

  // Fetch product details
  useEffect(() => {
    let isMounted = true;

    const fetchProductDetails = async () => {
      try {
        setLoading(true);
        setError("");
        setProduct(null);
        setSelectedColor("");
        setSelectedSize("");
        setQuantity(1);
        setCartMessage("");
        setCartError("");
        setWishlistMessage("");
        setWishlistError("");

        const data = await getPublicProductDetails(productId);

        if (!isMounted) return;

        setProduct(data);
        setSelectedColor(data.available_colors?.[0] || "");
      } catch (err) {
        if (!isMounted) return;

        console.error("Failed to fetch product details:", err);

        if (err.response?.status === 404) {
          setError("Product not found or no longer available.");
        } else {
          setError("Unable to load product details. Please try again.");
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    if (productId) {
      fetchProductDetails();
    } else {
      setError("Invalid product ID.");
      setLoading(false);
    }

    return () => {
      isMounted = false;
    };
  }, [productId]);

  // Automatically select the exact variant passed from Wishlist
  useEffect(() => {
    if (!product || !requestedVariantId) return;

    const requestedVariant = product.variants?.find(
      (variant) => Number(variant.id) === Number(requestedVariantId),
    );

    // Only select a variant belonging to this product
    if (!requestedVariant) return;

    setSelectedColor(requestedVariant.color);
    setSelectedSize(requestedVariant.size);
    setQuantity(1);
    setCartMessage("");
    setCartError("");
    setWishlistMessage("");
    setWishlistError("");
  }, [product, requestedVariantId]);

  // Get unique colour options and colour codes
  const availableColors = useMemo(() => {
    if (!product?.variants) return [];

    const colorMap = new Map();

    product.variants.forEach((variant) => {
      if (!colorMap.has(variant.color)) {
        colorMap.set(variant.color, {
          color: variant.color,
          color_code: variant.color_code,
        });
      }
    });

    return Array.from(colorMap.values());
  }, [product]);

  // Get variants for selected colour
  const selectedColorVariants = useMemo(() => {
    if (!product?.variants || !selectedColor) return [];

    return product.variants.filter(
      (variant) => variant.color === selectedColor,
    );
  }, [product, selectedColor]);

  // Find selected variant
  const selectedVariant = selectedColorVariants.find(
    (variant) => variant.size === selectedSize,
  );

  // Check whether the selected variant is already in wishlist
  const isInWishlist = selectedVariant
    ? isVariantInWishlist(selectedVariant.id)
    : false;

  // Find the exact wishlist item for the selected variant
  const wishlistItem = selectedVariant
    ? wishlistItems.find(
        (item) =>
          Number(item.product_variant?.id) === Number(selectedVariant.id),
      )
    : null;

  // Change colour and reset size and quantity
  const handleColorChange = (color) => {
    if (color === selectedColor) return;

    setSelectedColor(color);
    setSelectedSize("");
    setQuantity(1);
    setCartMessage("");
    setCartError("");
    setWishlistMessage("");
    setWishlistError("");
  };

  // Change size and reset quantity
  const handleSizeChange = (size) => {
    setSelectedSize(size);
    setQuantity(1);
    setCartMessage("");
    setCartError("");
    setWishlistMessage("");
    setWishlistError("");
  };

  // Handle quantity changes with stock and per-item limit validation
  const handleQuantityChange = (newQuantity) => {
    if (!selectedVariant) return;

    const maxAllowed = Math.min(
      selectedVariant.available_stock,
      MAX_CART_ITEM_QUANTITY,
    );

    if (
      Number.isInteger(newQuantity) &&
      newQuantity >= 1 &&
      newQuantity <= maxAllowed
    ) {
      setQuantity(newQuantity);
      setCartMessage("");
      setCartError("");
    }
  };

  const canSelectQuantity =
    selectedVariant?.is_available && selectedVariant?.available_stock > 0;

  // Toggle selected variant in wishlist
  const handleWishlistToggle = async () => {
    if (authLoading || wishlistLoading || wishlistMutating || !product) {
      return;
    }

    // Guest user: redirect to login and preserve current page
    if (!isAuthenticated) {
      navigate("/login", {
        state: {
          from: location,
        },
      });
      return;
    }

    // Only customers can use wishlist
    if (user?.role !== "customer") {
      setWishlistError("Only customers can use the wishlist.");
      return;
    }

    // Require colour and size selection
    if (!selectedVariant) {
      setWishlistError("Please select a colour and size first.");
      setWishlistMessage("");
      return;
    }

    try {
      setWishlistError("");
      setWishlistMessage("");

      if (isInWishlist && wishlistItem) {
        await removeItem(wishlistItem.id);
        setWishlistMessage("Product variant removed from your wishlist.");
      } else {
        await addVariant(selectedVariant.id);
        setWishlistMessage("Product variant added to your wishlist.");
      }
    } catch (err) {
      console.error("Wishlist action failed:", err);

      const errorData = err.response?.data;

      setWishlistError(
        errorData?.variant_id?.[0] ||
          errorData?.detail ||
          "Unable to update your wishlist. Please try again.",
      );
    }
  };

  // Add selected variant to cart
  const handleAddToCart = async () => {
    if (authLoading || cartLoading) return;

    // Guest user: redirect to login and preserve current page
    if (!isAuthenticated) {
      navigate("/login", {
        state: {
          from: location,
        },
      });
      return;
    }

    // Only customers can use the cart
    if (user?.role !== "customer") {
      setCartError("Only customers can add products to their cart.");
      return;
    }

    // Validate selected variant and quantity
    if (!selectedVariant || !canSelectQuantity) {
      setCartError("Please select an available colour and size.");
      return;
    }

    if (
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > selectedVariant.available_stock
    ) {
      setCartError("Please select a valid quantity.");
      return;
    }

    try {
      setCartLoading(true);
      setCartError("");
      setCartMessage("");

      await addToCart(selectedVariant.id, quantity);

      try {
        await refreshWishlist();
      } catch (refreshErr) {
        console.error(
          "Failed to refresh wishlist after adding to cart:",
          refreshErr,
        );
      }

      setCartMessage("Product successfully added to your cart.");
    } catch (err) {
      console.error("Failed to add product to cart:", err);

      const errorData = err.response?.data;

      setCartError(
        errorData?.quantity?.[0] ||
          errorData?.variant_id?.[0] ||
          errorData?.detail ||
          "Unable to add this product to your cart. Please try again.",
      );
    } finally {
      setCartLoading(false);
    }
  };

  const isAdmin = isAuthenticated && user?.role === "admin";

  return (
    <div className="min-h-screen bg-[#FFFAF3]">
      <CustomerNavbar />

      <main className="min-h-[60vh]">
        {/* Loading State */}
        {loading && (
          <div className="flex min-h-[60vh] items-center justify-center px-5">
            <p className="text-sm text-[#686868]">Loading product details...</p>
          </div>
        )}

        {/* Error State */}
        {!loading && error && (
          <div className="flex min-h-[60vh] flex-col items-center justify-center px-5 text-center">
            <h1 className="font-heading text-2xl font-bold text-[#171717]">
              Product Unavailable
            </h1>

            <p className="mt-3 max-w-md text-sm text-[#686868]">{error}</p>
          </div>
        )}

        {/* Product Details */}
        {!loading && !error && product && (
          <div className="mx-auto max-w-[1440px] px-5 py-10 sm:px-8 lg:px-12">
            {/* Breadcrumbs */}
            <nav
              aria-label="Breadcrumb"
              className="mb-6 flex flex-wrap items-center gap-1.5 text-xs font-medium text-[#686868]"
            >
              <Link to="/" className="transition hover:text-[#F62440]">
                Home
              </Link>

              <ChevronRight size={14} className="text-[#929292]" />

              {product.category_name && product.category_id ? (
                <>
                  <Link
                    to={`/shop?category=${product.category_id}`}
                    className="transition hover:text-[#F62440]"
                  >
                    {product.category_name}
                  </Link>

                  <ChevronRight size={14} className="text-[#929292]" />
                </>
              ) : null}

              <span className="truncate font-semibold text-[#171717]">
                {product.name}
              </span>
            </nav>

            {/* Product Gallery and Information */}
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-2 lg:gap-16">
              {/* Product Gallery */}
              <ProductGallery
                images={product.images || []}
                selectedColor={selectedColor}
                onColorChange={handleColorChange}
              />

              {/* Product Information */}
              <div>
                <p className="text-sm font-medium text-[#686868]">
                  {product.brand_name}
                </p>

                <h1 className="mt-2 font-heading text-3xl font-bold text-[#171717]">
                  {product.name}
                </h1>

                {Number(product.review_count || 0) > 0 &&
                  product.average_rating !== null && (
                    <a
                      href="#product-reviews"
                      className="mt-2.5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#171717] transition hover:text-[#F62440]"
                    >
                      <Star
                        size={15}
                        className="fill-[#F59E0B] text-[#F59E0B]"
                      />

                      <span>{Number(product.average_rating).toFixed(2)}</span>

                      <span className="text-xs font-normal text-[#686868]">
                        ({product.review_count}{" "}
                        {product.review_count === 1 ? "review" : "reviews"})
                      </span>
                    </a>
                  )}

                {/* Price */}
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <p className="text-2xl font-bold text-[#171717]">
                    ₹{Number(product.price).toLocaleString("en-IN")}
                  </p>

                  {product.compare_at_price &&
                    Number(product.compare_at_price) >
                      Number(product.price) && (
                      <>
                        <p className="text-sm text-[#929292] line-through">
                          ₹
                          {Number(product.compare_at_price).toLocaleString(
                            "en-IN",
                          )}
                        </p>

                        {(() => {
                          const discountPct = getDiscountPercentage(
                            product.price,
                            product.compare_at_price,
                          );

                          return discountPct ? (
                            <span className="rounded-full bg-[#FFF0F1] px-2.5 py-0.5 text-xs font-bold text-[#F62440]">
                              {discountPct}% OFF
                            </span>
                          ) : null;
                        })()}
                      </>
                    )}
                </div>

                {/* Colour Selector */}
                <ProductColorSelector
                  colors={availableColors}
                  selectedColor={selectedColor}
                  onColorChange={handleColorChange}
                />

                {/* Size Selector */}
                <ProductSizeSelector
                  variants={selectedColorVariants}
                  selectedSize={selectedSize}
                  onSizeChange={handleSizeChange}
                />

                {/* Quantity Selector */}
                <ProductQuantitySelector
                  quantity={quantity}
                  onQuantityChange={handleQuantityChange}
                  maxQuantity={
                    canSelectQuantity
                      ? Math.min(selectedVariant.available_stock, MAX_CART_ITEM_QUANTITY)
                      : 1
                  }
                />

                {/* Purchase Actions */}
                <div className="mt-7 flex flex-col gap-3">
                  {/* Cart Success Message */}
                  {cartMessage && (
                    <p
                      role="status"
                      aria-live="polite"
                      className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700"
                    >
                      {cartMessage}
                    </p>
                  )}

                  {/* Cart Error Message */}
                  {cartError && (
                    <p
                      role="alert"
                      aria-live="assertive"
                      className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600"
                    >
                      {cartError}
                    </p>
                  )}

                  {/* Wishlist Success Message */}
                  {wishlistMessage && (
                    <p
                      role="status"
                      aria-live="polite"
                      className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700"
                    >
                      {wishlistMessage}
                    </p>
                  )}

                  {/* Wishlist Error Message */}
                  {wishlistError && (
                    <p
                      role="alert"
                      aria-live="assertive"
                      className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600"
                    >
                      {wishlistError}
                    </p>
                  )}

                  {/* Add to Cart */}
                  <button
                    type="button"
                    onClick={handleAddToCart}
                    disabled={
                      authLoading ||
                      cartLoading ||
                      loading ||
                      !selectedVariant ||
                      !canSelectQuantity ||
                      isAdmin
                    }
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#F62440] px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#dc1d36] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <ShoppingBag size={18} />

                    {cartLoading
                      ? "Adding to Cart..."
                      : isAdmin
                        ? "Customer Access Only"
                        : !selectedVariant
                          ? "Select Colour and Size"
                          : !canSelectQuantity
                            ? "Currently Unavailable"
                            : "Add to Cart"}
                  </button>

                  {/* Functional Wishlist Button */}
                  <button
                    type="button"
                    onClick={handleWishlistToggle}
                    disabled={
                      authLoading ||
                      wishlistLoading ||
                      wishlistMutating ||
                      loading ||
                      isAdmin
                    }
                    aria-pressed={isInWishlist}
                    className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#F62440] bg-transparent px-6 py-3.5 text-sm font-semibold text-[#171717] transition-colors hover:bg-[#F62440]/5 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Heart
                      size={19}
                      className={
                        isInWishlist
                          ? "fill-[#F62440] text-[#F62440]"
                          : "text-[#F62440]"
                      }
                    />

                    {wishlistMutating
                      ? "Updating Wishlist..."
                      : isAdmin
                        ? "Customer Access Only"
                        : isInWishlist
                          ? "Remove from Wishlist"
                          : "Add to Wishlist"}
                  </button>
                </div>
              </div>
            </div>

            {/* Product Description - Full Width */}
            <section className="mt-10 lg:mt-12">
              <h2 className="font-heading text-xl font-semibold text-[#171717]">
                Product Description
              </h2>

              <p className="mt-4 max-w-5xl text-sm leading-7 text-[#686868]">
                {product.description}
              </p>

              {Array.isArray(product.highlights) &&
                product.highlights.length > 0 && (
                  <div className="mt-8 rounded-2xl border border-[#EAE4DC] bg-white p-6">
                    <h3 className="font-heading text-base font-bold text-[#171717]">
                      Product Highlights
                    </h3>

                    <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {product.highlights.map((highlight, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2.5 text-sm text-[#171717]"
                        >
                          <CheckCircle2
                            size={16}
                            className="mt-0.5 shrink-0 text-[#F62440]"
                          />

                          <span>{highlight}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
            </section>

            {/* Customer Reviews */}
            <ProductReviewsSection productId={product.id} />

            {/* You May Also Like - Product Recommendations */}
            <ProductRecommendations productId={product.id} />
          </div>
        )}
      </main>

      <CustomerFooter />
    </div>
  );
}

export default ProductDetailsPage;
