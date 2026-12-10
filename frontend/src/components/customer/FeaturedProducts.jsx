import { useEffect, useState } from "react";
import { Heart, ArrowRight, Footprints, Star } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router";

import { getPublicFeaturedProducts } from "../../services/productService";
import { useAuth } from "../../context/AuthContext";
import { useWishlist } from "../../context/WishlistContext";
import { getDiscountPercentage } from "../../utils/pricing";

function FeaturedProducts() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [wishlistError, setWishlistError] = useState("");

  const navigate = useNavigate();
  const location = useLocation();

  const { user, isAuthenticated, isLoading: authLoading } = useAuth();

  const {
    isMutating,
    addProduct,
    removeItem,
    isInWishlist,
    items: wishlistItems,
  } = useWishlist();

  useEffect(() => {
    const fetchFeaturedProducts = async () => {
      try {
        setLoading(true);
        setError("");

        const data = await getPublicFeaturedProducts();

        setProducts(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error("Failed to fetch featured products:", err);
        setError("Unable to load featured products. Please try again.");
      } finally {
        setLoading(false);
      }
    };

    fetchFeaturedProducts();
  }, []);

  // Toggle wishlist
  const handleWishlistToggle = async (productId) => {
    if (authLoading || isMutating) return;

    if (!isAuthenticated) {
      navigate("/login", {
        state: {
          from: location,
        },
      });
      return;
    }

    if (user?.role !== "customer") return;

    try {
      setWishlistError("");

      const existingItem = wishlistItems.find(
        (item) => Number(item.product.id) === Number(productId),
      );

      if (existingItem) {
        await removeItem(existingItem.id);
      } else {
        await addProduct(productId);
      }
    } catch (err) {
      console.error("Featured product wishlist action failed:", err);

      setWishlistError(
        err.response?.data?.detail ||
          err.response?.data?.product_id?.[0] ||
          "Unable to update your wishlist. Please try again.",
      );
    }
  };

  return (
    <section className="bg-[#FFFAF3] px-5 py-14 sm:px-8 lg:px-12 lg:py-16">
      <div className="mx-auto max-w-[1440px]">
        {/* Section Heading */}
        <div className="mb-8 flex items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-[#F62440]">
              Handpicked for You
            </p>

            <h2 className="font-heading text-3xl font-extrabold tracking-tight text-[#171717] sm:text-4xl">
              Featured Sneakers
            </h2>

            <p className="mt-2 text-sm text-[#686868]">
              Discover our most loved styles and customer favourites.
            </p>
          </div>

          <Link
            to="/shop"
            className="hidden items-center gap-1.5 text-sm font-semibold text-[#171717] transition hover:text-[#F62440] sm:inline-flex"
          >
            View All Products
            <ArrowRight size={17} />
          </Link>
        </div>

        {/* Wishlist Error */}
        {wishlistError && (
          <p
            role="alert"
            className="mb-5 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600"
          >
            {wishlistError}
          </p>
        )}

        {/* Loading State */}
        {loading && (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="animate-pulse rounded-2xl border border-[#EAE4DC] bg-white p-2"
              >
                <div className="aspect-[4/5] rounded-xl bg-[#F3EEE7]" />

                <div className="space-y-3 px-2 pb-2 pt-4">
                  <div className="h-3 w-1/3 rounded bg-[#EAE4DC]" />
                  <div className="h-4 w-2/3 rounded bg-[#EAE4DC]" />
                  <div className="h-4 w-1/2 rounded bg-[#EAE4DC]" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Error State */}
        {!loading && error && (
          <div className="rounded-xl bg-white px-5 py-10 text-center">
            <p className="text-sm font-medium text-red-500">{error}</p>
          </div>
        )}

        {/* Empty State */}
        {!loading && !error && products.length === 0 && (
          <div className="rounded-xl bg-white px-5 py-10 text-center">
            <p className="text-sm text-[#686868]">
              No featured products available at the moment.
            </p>
          </div>
        )}

        {/* Dynamic Product Cards */}
        {!loading && !error && products.length > 0 && (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {products.map((product) => {
              const saved = isInWishlist(product.id);

              return (
                <article
                  key={product.id}
                  className="group min-w-0 overflow-hidden rounded-2xl border border-[#EAE4DC] bg-white p-2"
                >
                  {/* Product Image */}
                  <div className="relative aspect-[4/5] overflow-hidden rounded-xl bg-[#F3EEE7]">
                    <div className="absolute inset-0 flex items-center justify-center">
                      <Footprints size={48} className="text-[#686868]/40" />
                    </div>

                    <Link
                      to={`/shop/${product.id}`}
                      className="absolute inset-0 block"
                    >
                      {product.primary_image && (
                        <img
                          src={product.primary_image}
                          alt={product.name}
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                          className="relative h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                        />
                      )}
                    </Link>

                    {/* Product Tag */}
                    <span className="absolute left-3 top-3 rounded-full bg-white px-3 py-1.5 text-[9px] font-bold tracking-wider text-[#C8102E]">
                      FEATURED
                    </span>

                    {/* Wishlist Button */}
                    {user?.role !== "admin" && (
                      <button
                        type="button"
                        onClick={() => handleWishlistToggle(product.id)}
                        disabled={authLoading || isMutating}
                        aria-label={
                          saved
                            ? `Remove ${product.name} from wishlist`
                            : `Add ${product.name} to wishlist`
                        }
                        aria-pressed={saved}
                        title={
                          saved ? "Remove from Wishlist" : "Add to Wishlist"
                        }
                        className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-md transition hover:scale-105 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <Heart
                          size={19}
                          className={
                            saved
                              ? "fill-[#F62440] text-[#F62440]"
                              : "text-[#171717]"
                          }
                        />
                      </button>
                    )}
                  </div>

                  {/* Product Information */}
                  <div className="px-2 pb-2 pt-4">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-[#929292]">
                      {product.category_name}
                    </p>

                    <h3 className="mt-1 font-heading text-base font-bold text-[#171717]">
                      {product.name}
                    </h3>

                    {Number(product.review_count || 0) > 0 &&
                      product.average_rating !== null && (
                        <div className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-[#171717]">
                          <Star
                            size={13}
                            className="fill-[#F59E0B] text-[#F59E0B]"
                          />
                          <span>
                            {Number(product.average_rating).toFixed(2)}
                          </span>
                          <span className="font-normal text-[#686868]">
                            ({product.review_count})
                          </span>
                        </div>
                      )}

                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <p className="text-sm font-extrabold text-[#171717]">
                        ₹{Number(product.price).toLocaleString("en-IN")}
                      </p>
                      {(() => {
                        const pct = getDiscountPercentage(
                          product.price,
                          product.compare_at_price,
                        );
                        return pct ? (
                          <span className="rounded-full bg-[#FFF0F1] px-2 py-0.5 text-[10px] font-bold text-[#F62440]">
                            {pct}% OFF
                          </span>
                        ) : null;
                      })()}
                    </div>

                    {/* View Details */}
                    <Link
                      to={`/shop/${product.id}`}
                      className="mt-4 flex w-full items-center justify-center rounded-full bg-[#F62440] py-3 text-xs font-bold text-white transition hover:bg-[#D91D36]"
                    >
                      View Details
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

export default FeaturedProducts;
