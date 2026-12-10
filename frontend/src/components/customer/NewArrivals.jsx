import { useEffect, useState } from "react";
import { Heart, ArrowRight, Footprints, Star } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router";
import { getPublicNewArrivals } from "../../services/productService";
import { useAuth } from "../../context/AuthContext";
import { useWishlist } from "../../context/WishlistContext";
import { getDiscountPercentage } from "../../utils/pricing";

function NewArrivals() {
  const [newProducts, setNewProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [wishlistError, setWishlistError] = useState("");

  const navigate = useNavigate();
  const location = useLocation();

  const { user, isAuthenticated, isLoading: authLoading } = useAuth();

  const {
    items: wishlistItems,
    isLoading: wishlistLoading,
    isMutating: wishlistMutating,
    addProduct,
    removeItem,
  } = useWishlist();

  const isAdmin = user?.role === "admin";

  useEffect(() => {
    const fetchNewArrivals = async () => {
      try {
        setLoading(true);
        setError(false);

        const data = await getPublicNewArrivals();
        setNewProducts(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error("Failed to load new arrivals:", err);
        setError(true);
      } finally {
        setLoading(false);
      }
    };

    fetchNewArrivals();
  }, []);

  const handleWishlistToggle = async (productId, productName) => {
    setWishlistError("");

    if (authLoading || wishlistLoading || wishlistMutating) {
      return;
    }

    if (!isAuthenticated) {
      navigate("/login", {
        state: { from: location },
      });
      return;
    }

    if (isAdmin) {
      return;
    }

    try {
      const existingItem = wishlistItems.find(
        (item) => Number(item.product.id) === Number(productId),
      );

      if (existingItem) {
        await removeItem(existingItem.id);
      } else {
        await addProduct(productId);
      }
    } catch (err) {
      console.error("Wishlist update failed:", err);
      setWishlistError(
        err?.response?.data?.detail ||
          "Unable to update wishlist. Please try again.",
      );
    }
  };

  const isInWishlist = (productId) => {
    return wishlistItems.some(
      (item) => Number(item.product.id) === Number(productId),
    );
  };

  return (
    <section className="bg-[#F3EEE7] px-5 py-14 sm:px-8 lg:px-12 lg:py-16">
      <div className="mx-auto max-w-[1440px]">
        {/* Section Heading */}
        <div className="mb-8 flex items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-[#F62440]">
              Fresh Off the Shelf
            </p>

            <h2 className="font-heading text-3xl font-extrabold tracking-tight text-[#171717] sm:text-4xl">
              New Arrivals
            </h2>

            <p className="mt-2 text-sm text-[#686868]">
              Fresh styles. New favorites. Just landed.
            </p>
          </div>

          <Link
            to="/shop"
            className="hidden items-center gap-1.5 text-sm font-semibold text-[#171717] transition hover:text-[#F62440] sm:inline-flex"
          >
            View All Sneakers
            <ArrowRight size={17} />
          </Link>
        </div>

        {/* Wishlist Error */}
        {wishlistError && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-red-200 bg-white px-4 py-3 text-sm text-[#F62440]"
          >
            {wishlistError}
          </div>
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
                  <div className="h-3 w-1/3 rounded bg-[#F3EEE7]" />
                  <div className="h-4 w-3/4 rounded bg-[#F3EEE7]" />
                  <div className="h-4 w-1/4 rounded bg-[#F3EEE7]" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Error State */}
        {!loading && error && (
          <div className="rounded-2xl bg-white px-5 py-12 text-center text-sm text-[#F62440]">
            Unable to load new arrivals. Please try again.
          </div>
        )}

        {/* Empty State */}
        {!loading && !error && newProducts.length === 0 && (
          <div className="rounded-2xl bg-white px-5 py-12 text-center text-sm text-[#686868]">
            No new arrivals available right now.
          </div>
        )}

        {/* Product Cards */}
        {!loading && !error && newProducts.length > 0 && (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {newProducts.map((product) => {
              const saved = isInWishlist(product.id);

              return (
                <article
                  key={product.id}
                  className="group min-w-0 overflow-hidden rounded-2xl border border-[#EAE4DC] bg-white p-2"
                >
                  {/* Product Image */}
                  <div className="relative aspect-[4/5] overflow-hidden rounded-xl bg-[#F3EEE7]">
                    {product.primary_image ? (
                      <img
                        src={product.primary_image}
                        alt={product.name}
                        loading="lazy"
                        onError={(e) => {
                          e.currentTarget.style.display = "none";
                        }}
                        className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[#929292]">
                        <Footprints size={64} strokeWidth={1} />
                      </div>
                    )}

                    {/* New Badge */}
                    <span className="absolute left-3 top-3 rounded-full bg-[#F62440] px-3 py-1.5 text-[9px] font-bold tracking-wider text-white">
                      NEW
                    </span>

                    {/* Wishlist Button */}
                    {!isAdmin && (
                      <button
                        type="button"
                        aria-label={
                          saved
                            ? `Remove ${product.name} from wishlist`
                            : `Add ${product.name} to wishlist`
                        }
                        aria-pressed={saved}
                        disabled={
                          authLoading || wishlistLoading || wishlistMutating
                        }
                        onClick={() =>
                          handleWishlistToggle(product.id, product.name)
                        }
                        className={`absolute right-2.5 top-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-md transition hover:scale-105 disabled:cursor-not-allowed disabled:opacity-60 ${
                          saved
                            ? "text-[#F62440]"
                            : "text-[#171717] hover:text-[#F62440]"
                        }`}
                      >
                        <Heart
                          size={19}
                          strokeWidth={1.8}
                          className={
                            saved ? "fill-[#F62440] text-[#F62440]" : ""
                          }
                        />
                      </button>
                    )}
                  </div>

                  {/* Product Information */}
                  <div className="px-2 pb-2 pt-4">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-[#929292]">
                      {product.category_name || "Sneakers"}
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

                    {/* View Details Button */}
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

        {/* Mobile View All */}
        <div className="mt-6 text-center sm:hidden">
          <Link
            to="/shop"
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#F62440]"
          >
            View All Sneakers
            <ArrowRight size={17} />
          </Link>
        </div>
      </div>
    </section>
  );
}

export default NewArrivals;
