import { useCallback, useEffect, useState } from "react";
import { Heart, Search, SlidersHorizontal, Star, X } from "lucide-react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";

import CustomerNavbar from "../../components/customer/CustomerNavbar";
import CustomerFooter from "../../components/customer/CustomerFooter";

import { getPublicCategories } from "../../services/categoryService";
import { getDiscountPercentage } from "../../utils/pricing";
import {
  getPublicProducts,
  getPublicBrands,
} from "../../services/productService";

import { useAuth } from "../../context/AuthContext";
import { useWishlist } from "../../context/WishlistContext";

function ShopPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const urlSearch = (searchParams.get("search") || "").trim();
  const urlCategory = (searchParams.get("category") || "").trim();
  const initialCategory = /^\d+$/.test(urlCategory) ? urlCategory : "all";

  const { user, isAuthenticated, isLoading: authLoading } = useAuth();

  const {
    items: wishlistItems,
    isMutating,
    addProduct,
    removeItem,
    isInWishlist,
  } = useWishlist();

  const [wishlistError, setWishlistError] = useState("");

  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [products, setProducts] = useState([]);

  const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearch);
  const [prevUrlCategory, setPrevUrlCategory] = useState(urlCategory);

  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [selectedBrand, setSelectedBrand] = useState("all");
  const [sortBy, setSortBy] = useState("newest");

  const [search, setSearch] = useState(urlSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(urlSearch);

  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [appliedMinPrice, setAppliedMinPrice] = useState("");
  const [appliedMaxPrice, setAppliedMaxPrice] = useState("");
  const [priceError, setPriceError] = useState("");

  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalProducts, setTotalProducts] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [isFilterOpen, setIsFilterOpen] = useState(false);

  // Add or remove a product from the customer's wishlist
  const handleWishlistToggle = async (productId) => {
    if (authLoading || isMutating) return;

    // Guest users must sign in before using the wishlist.
    if (!isAuthenticated) {
      navigate("/login", {
        state: {
          from: location,
        },
      });
      return;
    }

    // Wishlist is available only to customer accounts.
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
      console.error("Wishlist action failed:", err);

      setWishlistError(
        err.response?.data?.detail ||
          err.response?.data?.product_id?.[0] ||
          "Unable to update your wishlist. Please try again.",
      );
    }
  };

  // Sync URL query parameters (e.g., navbar search or category links)
  if (urlSearch !== prevUrlSearch) {
    setPrevUrlSearch(urlSearch);
    setSearch(urlSearch);
    setDebouncedSearch(urlSearch);
    setPage(1);
  }

  if (urlCategory !== prevUrlCategory) {
    setPrevUrlCategory(urlCategory);
    if (!urlCategory) {
      setSelectedCategory("all");
    } else if (/^\d+$/.test(urlCategory)) {
      setSelectedCategory(urlCategory);
    } else if (categories.length > 0) {
      const matched = categories.find(
        (category) => category.slug === urlCategory,
      );
      setSelectedCategory(matched ? String(matched.id) : "all");
    } else {
      setSelectedCategory("all");
    }
    setPage(1);
  }

  // If URL had a slug category on initial mount before categories loaded,
  // resolve it against categories once loaded.
  const effectiveCategory =
    urlCategory &&
    !/^\d+$/.test(urlCategory) &&
    selectedCategory === "all" &&
    categories.length > 0
      ? String(
          categories.find((category) => category.slug === urlCategory)?.id ||
            "all",
        )
      : selectedCategory;

  // Debounce search
  useEffect(() => {
    const timeout = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 400);

    return () => clearTimeout(timeout);
  }, [search]);

  // Fetch categories and brands
  useEffect(() => {
    const fetchFilters = async () => {
      try {
        const [categoryData, brandData] = await Promise.all([
          getPublicCategories(),
          getPublicBrands(),
        ]);

        setCategories(
          Array.isArray(categoryData)
            ? categoryData
            : categoryData.results || [],
        );

        setBrands(
          Array.isArray(brandData) ? brandData : brandData.results || [],
        );
      } catch (err) {
        console.error("Failed to load shop filters:", err);
      }
    };

    fetchFilters();
  }, []);

  // Fetch products
  const fetchProducts = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const params = {
        page,
        page_size: 12,
        sort: sortBy,
      };

      if (debouncedSearch) {
        params.search = debouncedSearch;
      }

      if (effectiveCategory !== "all") {
        params.category = effectiveCategory;
      }

      if (selectedBrand !== "all") {
        params.brand = selectedBrand;
      }

      if (appliedMinPrice !== "") {
        params.min_price = appliedMinPrice;
      }

      if (appliedMaxPrice !== "") {
        params.max_price = appliedMaxPrice;
      }

      const data = await getPublicProducts(params);

      setProducts(data.results || []);
      setTotalProducts(data.count || 0);
      setTotalPages(Math.max(1, Math.ceil((data.count || 0) / 12)));
    } catch (err) {
      console.error("Failed to load products:", err);
      setError("Unable to load products. Please try again.");
      setProducts([]);
      setTotalProducts(0);
      setTotalPages(1);
    } finally {
      setLoading(false);
    }
  }, [
    page,
    sortBy,
    debouncedSearch,
    effectiveCategory,
    selectedBrand,
    appliedMinPrice,
    appliedMaxPrice,
  ]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  // Search
  const handleSearchChange = (value) => {
    setSearch(value);
    setPage(1);
  };

  // Category
  const handleCategoryChange = (categoryId) => {
    setSelectedCategory(categoryId);
    setPage(1);
  };

  // Brand
  const handleBrandChange = (brandId) => {
    setSelectedBrand(brandId);
    setPage(1);
  };

  // Sorting
  const handleSortChange = (value) => {
    setSortBy(value);
    setPage(1);
  };

  // Apply price filter
  const handleApplyPrice = () => {
    const min = minPrice.trim();
    const max = maxPrice.trim();

    if (
      (min !== "" && (!Number.isFinite(Number(min)) || Number(min) < 0)) ||
      (max !== "" && (!Number.isFinite(Number(max)) || Number(max) < 0))
    ) {
      setPriceError("Enter valid non-negative prices.");
      return;
    }

    if (min !== "" && max !== "" && Number(min) > Number(max)) {
      setPriceError("Minimum price cannot exceed maximum price.");
      return;
    }

    setPriceError("");
    setAppliedMinPrice(min);
    setAppliedMaxPrice(max);
    setPage(1);
    setIsFilterOpen(false);
  };

  // Clear price filter
  const handleClearPrice = () => {
    setMinPrice("");
    setMaxPrice("");
    setAppliedMinPrice("");
    setAppliedMaxPrice("");
    setPriceError("");
    setPage(1);
  };

  // Clear all sidebar filters
  const handleClearAllFilters = () => {
    setSelectedBrand("all");
    handleClearPrice();
    setIsFilterOpen(false);
  };

  // Sidebar filter content
  const filterContent = (
    <div className="space-y-7">
      {/* Brand Filter */}
      <section>
        <h3 className="font-heading text-base font-semibold text-[#171717]">
          Brand
        </h3>

        <div className="mt-4">
          <select
            id="shop-brand-sidebar"
            value={selectedBrand}
            onChange={(event) => handleBrandChange(event.target.value)}
            className="w-full rounded-lg border border-[#EAE4DC] bg-white px-3 py-3 text-sm text-[#171717] outline-none focus:border-[#F62440]"
          >
            <option value="all">All Brands</option>

            {brands.map((brand) => (
              <option key={brand.id} value={String(brand.id)}>
                {brand.name}
              </option>
            ))}
          </select>
        </div>
      </section>

      <div className="border-t border-[#EAE4DC]" />

      {/* Price Filter */}
      <section>
        <h3 className="font-heading text-base font-semibold text-[#171717]">
          Price Range
        </h3>

        <div className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="min-price"
              className="mb-2 block text-sm text-[#686868]"
            >
              Minimum Price (₹)
            </label>

            <input
              id="min-price"
              type="number"
              min="0"
              step="any"
              value={minPrice}
              onChange={(event) => {
                setMinPrice(event.target.value);
                setPriceError("");
              }}
              placeholder="Enter minimum price"
              className="w-full rounded-lg border border-[#EAE4DC] bg-white px-3 py-3 text-sm text-[#171717] outline-none focus:border-[#F62440]"
            />
          </div>

          <div>
            <label
              htmlFor="max-price"
              className="mb-2 block text-sm text-[#686868]"
            >
              Maximum Price (₹)
            </label>

            <input
              id="max-price"
              type="number"
              min="0"
              step="any"
              value={maxPrice}
              onChange={(event) => {
                setMaxPrice(event.target.value);
                setPriceError("");
              }}
              placeholder="Enter maximum price"
              className="w-full rounded-lg border border-[#EAE4DC] bg-white px-3 py-3 text-sm text-[#171717] outline-none focus:border-[#F62440]"
            />
          </div>

          {priceError && <p className="text-xs text-red-600">{priceError}</p>}

          <button
            type="button"
            onClick={handleApplyPrice}
            className="w-full rounded-lg bg-[#F62440] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#D91D36]"
          >
            Apply Price
          </button>

          <button
            type="button"
            onClick={handleClearPrice}
            className="w-full rounded-lg border border-[#EAE4DC] px-4 py-3 text-sm font-semibold text-[#686868] transition hover:border-[#F62440] hover:text-[#F62440]"
          >
            Clear Price
          </button>
        </div>
      </section>

      <div className="border-t border-[#EAE4DC]" />

      {/* Clear All */}
      <button
        type="button"
        onClick={handleClearAllFilters}
        className="w-full rounded-lg border border-[#171717] px-4 py-3 text-sm font-semibold text-[#171717] transition hover:bg-[#171717] hover:text-white"
      >
        Clear All Filters
      </button>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FFFAF3]">
      <CustomerNavbar />

      <main className="mx-auto min-h-[60vh] max-w-[1440px] px-5 py-10 sm:px-8 lg:px-12">
        {/* Heading */}
        <h1 className="font-heading text-3xl font-bold text-[#171717]">
          Shop Sneakers
        </h1>

        {/* Search */}
        <div className="mt-7 max-w-xl">
          <div className="flex items-center gap-3 rounded-full border border-[#EAE4DC] bg-white px-5 py-3">
            <Search size={19} className="shrink-0 text-[#686868]" />

            <input
              type="search"
              value={search}
              onChange={(event) => handleSearchChange(event.target.value)}
              placeholder="Search sneakers..."
              className="w-full bg-transparent text-sm text-[#171717] outline-none placeholder:text-[#929292]"
            />
          </div>
        </div>

        {/* Category Filters - Keep at Top */}
        <div className="mt-8 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => handleCategoryChange("all")}
            className={`rounded-full px-5 py-2.5 text-sm font-medium transition ${
              selectedCategory === "all"
                ? "bg-[#F62440] text-white"
                : "border border-[#EAE4DC] bg-white text-[#686868] hover:border-[#F62440]"
            }`}
          >
            All
          </button>

          {categories.map((category) => (
            <button
              key={category.id}
              type="button"
              onClick={() => handleCategoryChange(String(category.id))}
              className={`rounded-full px-5 py-2.5 text-sm font-medium transition ${
                selectedCategory === String(category.id)
                  ? "bg-[#F62440] text-white"
                  : "border border-[#EAE4DC] bg-white text-[#686868] hover:border-[#F62440]"
              }`}
            >
              {category.name}
            </button>
          ))}
        </div>

        {/* Main Shop Layout */}
        <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_260px]">
          {/* Products Section */}
          <section className="min-w-0">
            {/* Wishlist Action Error */}
            {wishlistError && (
              <div
                role="alert"
                className="mb-5 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600"
              >
                {wishlistError}
              </div>
            )}

            {/* Product Count, Sort and Mobile Filter */}
            <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-sm text-[#686868]">
                  {totalProducts} products found
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {/* Mobile Filter Button */}
                <button
                  type="button"
                  onClick={() => setIsFilterOpen(true)}
                  className="flex items-center gap-2 rounded-lg border border-[#EAE4DC] bg-white px-4 py-2.5 text-sm font-medium text-[#171717] transition hover:border-[#F62440] lg:hidden"
                >
                  <SlidersHorizontal size={16} />
                  Filters
                </button>

                {/* Sorting */}
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="shop-sort"
                    className="hidden text-sm text-[#686868] sm:block"
                  >
                    Sort by:
                  </label>

                  <select
                    id="shop-sort"
                    value={sortBy}
                    onChange={(event) => handleSortChange(event.target.value)}
                    className="rounded-lg border border-[#EAE4DC] bg-white px-3 py-2.5 text-sm text-[#171717] outline-none focus:border-[#F62440]"
                  >
                    <option value="newest">Newest</option>
                    <option value="price_low">Price: Low to High</option>
                    <option value="price_high">Price: High to Low</option>
                    <option value="name_asc">Name: A to Z</option>
                    <option value="name_desc">Name: Z to A</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Loading */}
            {loading && (
              <div className="flex min-h-[300px] items-center justify-center">
                <p className="text-sm text-[#686868]">Loading sneakers...</p>
              </div>
            )}

            {/* Error */}
            {!loading && error && (
              <div className="py-16 text-center">
                <p className="text-sm text-red-600">{error}</p>

                <button
                  type="button"
                  onClick={fetchProducts}
                  className="mt-4 rounded-full bg-[#F62440] px-5 py-2.5 text-sm font-semibold text-white"
                >
                  Try Again
                </button>
              </div>
            )}

            {/* Empty State */}
            {!loading && !error && products.length === 0 && (
              <div className="rounded-xl border border-[#EAE4DC] bg-white py-20 text-center">
                <h2 className="font-heading text-xl font-semibold text-[#171717]">
                  No sneakers found
                </h2>

                <p className="mt-2 text-sm text-[#686868]">
                  Try changing your search or filters.
                </p>
              </div>
            )}

            {/* Product Grid - 3 Columns */}
            {!loading && !error && products.length > 0 && (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {products.map((product) => (
                  <article
                    key={product.id}
                    className="overflow-hidden rounded-xl border border-[#EAE4DC] bg-white transition duration-300 hover:-translate-y-1 hover:shadow-md"
                  >
                    <div className="relative aspect-square overflow-hidden bg-[#F3EEE7]">
                      <Link
                        to={`/shop/${product.id}`}
                        className="block h-full w-full"
                      >
                        {product.primary_image && (
                          <img
                            src={product.primary_image}
                            alt={product.name}
                            loading="lazy"
                            className="h-full w-full object-cover transition duration-300 hover:scale-105"
                          />
                        )}
                      </Link>

                      {user?.role !== "admin" && (
                        <button
                          type="button"
                          onClick={() => handleWishlistToggle(product.id)}
                          disabled={authLoading || isMutating}
                          aria-label={
                            isInWishlist(product.id)
                              ? "Remove from wishlist"
                              : "Add to wishlist"
                          }
                          aria-pressed={isInWishlist(product.id)}
                          title={
                            isInWishlist(product.id)
                              ? "Remove from wishlist"
                              : "Add to wishlist"
                          }
                          className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-md transition hover:scale-105 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <Heart
                            size={19}
                            className={
                              isInWishlist(product.id)
                                ? "fill-[#F62440] text-[#F62440]"
                                : "text-[#171717]"
                            }
                          />
                        </button>
                      )}
                    </div>

                    <div className="p-4">
                      <h3 className="font-heading text-base font-semibold text-[#171717]">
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
                        <p className="text-base font-bold text-[#171717]">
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

                      <Link
                        to={`/shop/${product.id}`}
                        className="mt-4 block rounded-lg bg-[#F62440] px-4 py-3 text-center text-sm font-semibold text-white transition hover:bg-[#D91D36]"
                      >
                        View Details
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            )}

            {/* Pagination */}
            {!loading && !error && totalPages > 1 && (
              <div className="mt-12 flex items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={page === 1}
                  onClick={() => setPage((current) => current - 1)}
                  className="rounded-lg border border-[#EAE4DC] bg-white px-4 py-2 text-sm text-[#171717] transition hover:border-[#F62440] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Previous
                </button>

                <span className="text-sm text-[#686868]">
                  Page {page} of {totalPages}
                </span>

                <button
                  type="button"
                  disabled={page === totalPages}
                  onClick={() => setPage((current) => current + 1)}
                  className="rounded-lg border border-[#EAE4DC] bg-white px-4 py-2 text-sm text-[#171717] transition hover:border-[#F62440] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </section>

          {/* Desktop Right Sidebar */}
          <aside className="hidden h-fit rounded-xl border border-[#EAE4DC] bg-white p-5 lg:block">
            <div className="mb-6 flex items-center justify-between">
              <h2 className="font-heading text-lg font-bold text-[#171717]">
                Filters
              </h2>
            </div>

            {filterContent}
          </aside>
        </div>
      </main>

      {/* Mobile Filter Drawer */}
      {isFilterOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          {/* Overlay */}
          <button
            type="button"
            aria-label="Close filters"
            onClick={() => setIsFilterOpen(false)}
            className="absolute inset-0 h-full w-full bg-black/40"
          />

          {/* Drawer */}
          <div className="absolute right-0 top-0 flex h-full w-full max-w-[360px] flex-col overflow-y-auto bg-[#FFFAF3] p-5 shadow-xl">
            <div className="mb-7 flex items-center justify-between">
              <h2 className="font-heading text-xl font-bold text-[#171717]">
                Filters
              </h2>

              <button
                type="button"
                onClick={() => setIsFilterOpen(false)}
                aria-label="Close filters"
                className="rounded-full p-2 text-[#171717] transition hover:bg-[#F3EEE7]"
              >
                <X size={21} />
              </button>
            </div>

            {filterContent}
          </div>
        </div>
      )}

      <CustomerFooter />
    </div>
  );
}

export default ShopPage;
