import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { Heart, ShoppingBag } from "lucide-react";

import CustomerNavbar from "../../components/customer/CustomerNavbar";
import CustomerFooter from "../../components/customer/CustomerFooter";

import { useWishlist } from "../../context/WishlistContext";

function WishlistPage() {
  const navigate = useNavigate();

  const { items, isLoading, isMutating, error, removeItem } = useWishlist();

  const [actionError, setActionError] = useState("");

  const handleRemove = async (itemId) => {
    try {
      setActionError("");
      await removeItem(itemId);
    } catch (err) {
      console.error("Failed to remove wishlist item:", err);

      setActionError(
        err.response?.data?.detail ||
          "Unable to remove this item. Please try again.",
      );
    }
  };

  // Open Product Details with the exact saved variant
  const handleViewDetails = (productId, variantId) => {
    navigate(`/shop/${productId}?variant=${variantId}`, {
      state: { fromWishlist: true },
    });
  };

  return (
    <div className="min-h-screen bg-[#FFFAF3]">
      <CustomerNavbar />

      <main className="mx-auto min-h-[60vh] max-w-[1440px] px-5 py-10 sm:px-8 lg:px-12">
        {/* Page Heading */}
        <div className="mb-9 flex flex-wrap items-center justify-between gap-4">
          <h1 className="font-heading text-3xl font-bold text-[#171717]">
            My Wishlist
          </h1>

          <Link
            to="/shop"
            className="inline-flex items-center gap-2 rounded-lg border border-[#EAE4DC] bg-white px-5 py-3 text-sm font-semibold text-[#171717] transition hover:border-[#F62440] hover:text-[#F62440]"
          >
            <ShoppingBag size={17} />
            Continue Shopping
          </Link>
        </div>

        {/* Loading State */}
        {isLoading && (
          <div className="flex min-h-[300px] items-center justify-center">
            <p className="text-sm text-[#686868]">Loading your wishlist...</p>
          </div>
        )}

        {/* Error State */}
        {!isLoading && error && items.length === 0 && (
          <div className="flex min-h-[300px] flex-col items-center justify-center text-center">
            <p className="text-sm text-red-600">{error}</p>

            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 rounded-lg bg-[#F62440] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#D91D36]"
            >
              Try Again
            </button>
          </div>
        )}

        {/* Empty Wishlist */}
        {!isLoading && !error && items.length === 0 && (
          <div className="flex min-h-[350px] flex-col items-center justify-center rounded-xl border border-[#EAE4DC] bg-white px-5 text-center">
            <Heart size={45} strokeWidth={1.5} className="text-[#F62440]" />

            <h2 className="mt-5 font-heading text-xl font-semibold text-[#171717]">
              Your Wishlist is Empty
            </h2>

            <p className="mt-2 max-w-sm text-sm leading-6 text-[#686868]">
              You haven't saved any products yet. Explore our collection and
              save your favourites here.
            </p>

            <Link
              to="/shop"
              className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#F62440] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#D91D36]"
            >
              <ShoppingBag size={17} />
              Explore Sneakers
            </Link>
          </div>
        )}

        {/* Wishlist Products */}
        {!isLoading && items.length > 0 && (
          <>
            <div className="mb-5">
              <p className="text-sm text-[#686868]">
                {items.length}{" "}
                {items.length === 1 ? "item saved" : "items saved"}
              </p>
            </div>

            {/* Action Error */}
            {actionError && (
              <p
                role="alert"
                className="mb-5 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600"
              >
                {actionError}
              </p>
            )}

            {/* Product Grid */}
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {items.map((item) => {
                const variant = item.product_variant;
                const product = variant?.product;

                if (!product) return null;

                return (
                  <article
                    key={item.id}
                    className="overflow-hidden rounded-xl border border-[#EAE4DC] bg-white p-2.5 transition duration-300 hover:shadow-md"
                  >
                    {/* Product Image and Wishlist Button */}
                    <div className="relative overflow-hidden rounded-lg bg-[#F3EEE7]">
                      <button
                        type="button"
                        onClick={() =>
                          handleViewDetails(product.id, variant.id)
                        }
                        className="block aspect-[4/5] w-full"
                        aria-label={`View ${product.name}, ${variant.color || ""}, size ${variant.size || ""}`}
                      >
                        {product.primary_image ? (
                          <img
                            src={product.primary_image}
                            alt={`${product.name} - ${variant.color || "Selected colour"}`}
                            loading="lazy"
                            className="h-full w-full object-cover transition duration-300 hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-sm text-[#929292]">
                            No image available
                          </div>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRemove(item.id)}
                        disabled={isMutating}
                        aria-label={`Remove ${product.name} from wishlist`}
                        title="Remove from Wishlist"
                        className="absolute right-2.5 top-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-md transition hover:scale-105 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <Heart
                          size={19}
                          className="fill-[#F62440] text-[#F62440]"
                        />
                      </button>
                    </div>

                    {/* Product Information */}
                    <div className="px-2 pb-1 pt-3 text-center">
                      <button
                        type="button"
                        onClick={() =>
                          handleViewDetails(product.id, variant.id)
                        }
                        className="w-full"
                      >
                        <h2 className="line-clamp-2 min-h-6 font-heading text-base font-semibold text-[#171717] transition hover:text-[#F62440]">
                          {product.name}
                        </h2>
                      </button>

                      <p className="mt-1.5 text-sm font-semibold text-[#F62440]">
                        ₹{Number(product.price).toLocaleString("en-IN")}
                      </p>

                      {/* Selected Variant Information */}
                      <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-sm text-[#686868]">
                        {variant.color && (
                          <div className="flex items-center gap-1.5">
                            {variant.color_code && (
                              <span
                                className="h-4 w-4 rounded-full border border-[#D8D8D8]"
                                style={{
                                  backgroundColor: variant.color_code,
                                }}
                              />
                            )}

                            <span>{variant.color}</span>
                          </div>
                        )}

                        {variant.size && (
                          <span>
                            Size:{" "}
                            <span className="font-semibold text-[#171717]">
                              {variant.size}
                            </span>
                          </span>
                        )}
                      </div>

                      {/* View Exact Variant Details */}
                      <button
                        type="button"
                        onClick={() =>
                          handleViewDetails(product.id, variant.id)
                        }
                        className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-[#F62440] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#D91D36]"
                        title="View this saved colour and size"
                      >
                        <ShoppingBag size={16} />
                        View Details
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </main>

      <CustomerFooter />
    </div>
  );
}

export default WishlistPage;
