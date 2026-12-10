import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import {
  Search,
  Plus,
  RefreshCw,
  Package,
  Eye,
  Pencil,
  Trash2,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  X,
  FolderOpen,
  SlidersHorizontal,
} from "lucide-react";

import {
  getProducts,
  getBrands,
  deleteProduct,
} from "../../services/productService";
import { getCategories } from "../../services/categoryService";

const PAGE_SIZE = 10;

function getErrorMessage(error) {
  const data = error.response?.data;

  if (!data) {
    return "Something went wrong. Please try again.";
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

function formatPrice(value) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
}

function StatusBadge({ isActive }) {
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${
        isActive ? "bg-[#EAF5EE] text-[#27804A]" : "bg-[#FFF0F1] text-[#D94B5B]"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          isActive ? "bg-[#27804A]" : "bg-[#D94B5B]"
        }`}
      />
      {isActive ? "Active" : "Inactive"}
    </span>
  );
}

function FilterSelect({ label, value, onChange, options }) {
  return (
    <div className="min-w-0">
      <label className="mb-1.5 block text-xs font-semibold text-[#686868]">
        {label}
      </label>

      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full rounded-xl border border-[#EAE4DC] bg-white px-3 text-xs text-[#171717] outline-none transition focus:border-[#F62440]"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function AdminProductsPage() {
  const navigate = useNavigate();

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  const [categoryFilter, setCategoryFilter] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const [genderFilter, setGenderFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sort, setSort] = useState("newest");

  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [productToDelete, setProductToDelete] = useState(null);
  const [deletingProduct, setDeletingProduct] = useState(false);

  // Load categories and brands for filters.
  const loadFilters = useCallback(async () => {
    try {
      const [categoryData, brandData] = await Promise.all([
        getCategories({ page_size: 50 }),
        getBrands(),
      ]);

      setCategories(categoryData.results || []);
      setBrands(Array.isArray(brandData) ? brandData : []);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, []);

  useEffect(() => {
    loadFilters();
  }, [loadFilters]);

  // Load products according to search, filters, sorting and pagination.
  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const params = {
        page,
        page_size: PAGE_SIZE,
        sort,
      };

      if (search) params.search = search;
      if (categoryFilter) params.category = categoryFilter;
      if (brandFilter) params.brand = brandFilter;
      if (genderFilter) params.gender = genderFilter;
      if (statusFilter) params.is_active = statusFilter;

      const data = await getProducts(params);

      setProducts(data.results || []);
      setTotalCount(data.count || 0);
    } catch (err) {
      setProducts([]);
      setTotalCount(0);
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [
    page,
    search,
    categoryFilter,
    brandFilter,
    genderFilter,
    statusFilter,
    sort,
  ]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  // Search products.
  const handleSearch = (event) => {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  const clearSearch = () => {
    setSearchInput("");
    setSearch("");
    setPage(1);
  };

  // Reset all filters.
  const resetFilters = () => {
    setCategoryFilter("");
    setBrandFilter("");
    setGenderFilter("");
    setStatusFilter("");
    setSort("newest");
    setSearchInput("");
    setSearch("");
    setPage(1);
    setNotice("");
  };

  const handleDeleteProduct = async () => {
    if (!productToDelete || deletingProduct) return;

    setDeletingProduct(true);
    setError("");
    setNotice("");

    try {
      await deleteProduct(productToDelete.id);

      setProductToDelete(null);
      setNotice(`"${productToDelete.name}" has been deleted successfully.`);

      // If the current page has only one product, move to the previous page.
      if (products.length === 1 && page > 1) {
        setPage((current) => current - 1);
      } else {
        await loadProducts();
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setDeletingProduct(false);
    }
  };

  const handleFilterChange = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  const activeCount = products.filter((product) => product.is_active).length;

  const inactiveCount = products.filter((product) => !product.is_active).length;

  const lowStockCount = products.filter(
    (product) => Number(product.available_stock || 0) <= 5,
  ).length;

  return (
    <div className="mx-auto w-full max-w-[1500px] space-y-7">
      {/* Page Header */}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-[#FFF0F1] px-3 py-1.5">
            <Package size={13} className="text-[#F62440]" />
            <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#F62440]">
              Catalog Management
            </span>
          </div>

          <h2 className="font-heading text-3xl font-extrabold tracking-tight text-[#171717] sm:text-[34px]">
            Products
          </h2>

          <p className="mt-2 max-w-xl text-sm leading-6 text-[#686868]">
            Manage your sneaker catalog, product visibility and inventory.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={loadProducts}
            disabled={loading}
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#EAE4DC] bg-white px-4 text-sm font-semibold text-[#686868] transition hover:border-[#F62440] hover:text-[#F62440] disabled:opacity-50"
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>

          <button
            type="button"
            onClick={() => navigate("/admin/products/add")}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#F62440] px-4 text-sm font-semibold text-white transition hover:bg-[#D91D36]"
          >
            <Plus size={17} />
            Add Product
          </button>
        </div>
      </section>

      {/* Summary Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-[#EAE4DC] bg-white p-5">
          <p className="text-sm font-medium text-[#686868]">Total Products</p>
          <p className="mt-3 font-heading text-3xl font-extrabold text-[#171717]">
            {totalCount}
          </p>
          <p className="mt-2 text-xs text-[#99918A]">Matching products</p>
        </div>

        <div className="rounded-2xl border border-[#EAE4DC] bg-white p-5">
          <p className="text-sm font-medium text-[#686868]">
            Active on this page
          </p>
          <p className="mt-3 font-heading text-3xl font-extrabold text-[#27804A]">
            {activeCount}
          </p>
          <p className="mt-2 text-xs text-[#99918A]">Current page only</p>
        </div>

        <div className="rounded-2xl border border-[#EAE4DC] bg-white p-5">
          <p className="text-sm font-medium text-[#686868]">
            Inactive on this page
          </p>
          <p className="mt-3 font-heading text-3xl font-extrabold text-[#D94B5B]">
            {inactiveCount}
          </p>
          <p className="mt-2 text-xs text-[#99918A]">Current page only</p>
        </div>

        <div className="rounded-2xl border border-[#EAE4DC] bg-white p-5">
          <p className="text-sm font-medium text-[#686868]">
            Low Stock on this page
          </p>
          <p className="mt-3 font-heading text-3xl font-extrabold text-[#D97706]">
            {lowStockCount}
          </p>
          <p className="mt-2 text-xs text-[#99918A]">
            Available stock 5 or below
          </p>
        </div>
      </section>

      {/* Product Directory */}
      <section className="overflow-hidden rounded-2xl border border-[#EAE4DC] bg-white">
        <div className="border-b border-[#EAE4DC] p-5 sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-heading text-lg font-bold text-[#171717]">
                Product Directory
              </h3>
              <p className="mt-1.5 text-xs text-[#99918A]">
                Search, filter and organize your products.
              </p>
            </div>

            <span className="rounded-full bg-[#F3EEE7] px-3 py-1.5 text-xs font-bold text-[#686868]">
              {totalCount} products
            </span>
          </div>

          {/* Search */}
          <form
            onSubmit={handleSearch}
            className="mb-5 flex h-11 min-w-0 items-center gap-2 rounded-xl border border-[#EAE4DC] bg-[#FFFCF8] px-3 transition focus-within:border-[#F62440] focus-within:ring-2 focus-within:ring-[#F62440]/10"
          >
            <Search size={17} className="shrink-0 text-[#99918A]" />

            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search by product, brand or category..."
              className="min-w-0 flex-1 bg-transparent text-sm text-[#171717] outline-none placeholder:text-[#A69A93]"
              aria-label="Search products"
            />

            {searchInput && (
              <button
                type="button"
                onClick={clearSearch}
                aria-label="Clear search"
                className="rounded-lg p-1 text-[#99918A] hover:bg-[#F3EEE7]"
              >
                <X size={15} />
              </button>
            )}

            <button
              type="submit"
              className="rounded-lg bg-[#F62440] px-4 py-2 text-xs font-bold text-white hover:bg-[#D91D36]"
            >
              Search
            </button>
          </form>

          {/* Filters */}
          <div className="mb-4 flex items-center gap-2">
            <SlidersHorizontal size={15} className="text-[#99918A]" />
            <span className="text-xs font-bold uppercase tracking-wider text-[#686868]">
              Filters & Sorting
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <FilterSelect
              label="Category"
              value={categoryFilter}
              onChange={handleFilterChange(setCategoryFilter)}
              options={[
                { value: "", label: "All Categories" },
                ...categories.map((category) => ({
                  value: String(category.id),
                  label: category.name,
                })),
              ]}
            />

            <FilterSelect
              label="Brand"
              value={brandFilter}
              onChange={handleFilterChange(setBrandFilter)}
              options={[
                { value: "", label: "All Brands" },
                ...brands.map((brand) => ({
                  value: String(brand.id),
                  label: brand.name,
                })),
              ]}
            />

            <FilterSelect
              label="Gender"
              value={genderFilter}
              onChange={handleFilterChange(setGenderFilter)}
              options={[
                { value: "", label: "All Genders" },
                { value: "men", label: "Men" },
                { value: "women", label: "Women" },
                { value: "unisex", label: "Unisex" },
              ]}
            />

            <FilterSelect
              label="Status"
              value={statusFilter}
              onChange={handleFilterChange(setStatusFilter)}
              options={[
                { value: "", label: "All Status" },
                { value: "true", label: "Active" },
                { value: "false", label: "Inactive" },
              ]}
            />

            <FilterSelect
              label="Sort By"
              value={sort}
              onChange={handleFilterChange(setSort)}
              options={[
                { value: "newest", label: "Newest First" },
                { value: "oldest", label: "Oldest First" },
                { value: "price_low", label: "Price: Low to High" },
                { value: "price_high", label: "Price: High to Low" },
                { value: "name_asc", label: "Name: A–Z" },
                { value: "name_desc", label: "Name: Z–A" },
              ]}
            />
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-semibold text-[#F62440] hover:underline"
            >
              Reset all filters
            </button>
          </div>
        </div>

        {/* Notices */}
        {notice && (
          <div className="border-b border-green-100 bg-green-50 px-5 py-3 text-sm text-green-700">
            {notice}
          </div>
        )}

        {error && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-red-100 bg-red-50 px-5 py-4">
            <p className="whitespace-pre-line text-sm text-red-700">{error}</p>

            <button
              type="button"
              onClick={loadProducts}
              className="text-sm font-semibold text-red-700 underline"
            >
              Retry
            </button>
          </div>
        )}

        {/* Product Table */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1050px] border-collapse text-left">
            <thead>
              <tr className="bg-[#FAF8F4] text-[10px] font-bold uppercase tracking-[0.13em] text-[#99918A]">
                <th className="px-6 py-4">Product</th>
                <th className="px-6 py-4">Brand</th>
                <th className="px-6 py-4">Category</th>
                <th className="px-6 py-4">Price</th>
                <th className="px-6 py-4">Stock</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4 text-right">Action</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[#F3EEE7]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-6 py-20 text-center">
                    <LoaderCircle
                      size={27}
                      className="mx-auto animate-spin text-[#F62440]"
                    />
                    <p className="mt-3 text-sm text-[#686868]">
                      Loading products...
                    </p>
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-6 py-16 text-center text-sm text-[#686868]"
                  >
                    Product data could not be loaded.
                  </td>
                </tr>
              ) : products.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-20 text-center">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F3EEE7]">
                      <FolderOpen size={25} className="text-[#99918A]" />
                    </div>

                    <p className="mt-4 font-heading text-base font-bold text-[#171717]">
                      No products found
                    </p>

                    <p className="mt-1 text-xs text-[#99918A]">
                      Try another search or change your filters.
                    </p>
                  </td>
                </tr>
              ) : (
                products.map((product) => (
                  <tr
                    key={product.id}
                    className="transition-colors hover:bg-[#FFFCF8]"
                  >
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        {product.primary_image ? (
                          <img
                            src={product.primary_image}
                            alt={product.name}
                            className="h-12 w-12 shrink-0 rounded-xl border border-[#EAE4DC] bg-[#F8F5F0] object-cover"
                          />
                        ) : (
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#FFF0F1] text-[#F62440]">
                            <Package size={19} />
                          </div>
                        )}

                        <div className="min-w-0">
                          <p className="max-w-[220px] truncate text-sm font-semibold text-[#171717]">
                            {product.name}
                          </p>

                          <p className="mt-1 text-xs text-[#99918A]">
                            {product.gender}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-6 py-4 text-sm font-medium text-[#686868]">
                      {product.brand || "—"}
                    </td>

                    <td className="px-6 py-4 text-sm text-[#686868]">
                      {product.category_name || "—"}
                    </td>

                    <td className="px-6 py-4">
                      <p className="text-sm font-bold text-[#171717]">
                        {formatPrice(product.price)}
                      </p>

                      {product.compare_at_price && (
                        <p className="mt-1 text-xs text-[#99918A] line-through">
                          {formatPrice(product.compare_at_price)}
                        </p>
                      )}
                    </td>

                    <td className="px-6 py-4">
                      <p className="text-sm font-semibold text-[#171717]">
                        {product.available_stock ?? 0}
                      </p>

                      <p className="mt-1 text-[10px] text-[#99918A]">
                        Total: {product.total_stock ?? 0}
                      </p>
                    </td>

                    <td className="px-6 py-4">
                      <StatusBadge isActive={product.is_active} />

                      {product.is_featured && (
                        <p className="mt-1.5 text-[10px] font-bold text-[#D97706]">
                          Featured
                        </p>
                      )}
                    </td>

                    <td className="px-6 py-4">
                      <div className="flex items-center justify-end gap-2">
                        
                        <button
                          type="button"
                          onClick={() =>
                            navigate(`/admin/products/${product.id}`)
                          }
                          title={`View ${product.name}`}
                          aria-label={`View ${product.name}`}
                          className="rounded-lg bg-[#F3EEE7] p-2 text-[#686868] transition hover:bg-[#171717] hover:text-white"
                        >
                          <Eye size={15} />
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            navigate(`/admin/products/${product.id}/edit`)
                          }
                          title={`Edit ${product.name}`}
                          aria-label={`Edit ${product.name}`}
                          className="rounded-lg bg-[#FFF0F1] p-2 text-[#F62440] transition hover:bg-[#F62440] hover:text-white"
                        >
                          <Pencil size={15} />
                        </button>

                        <button
                          type="button"
                          onClick={() => setProductToDelete(product)}
                          title={`Delete ${product.name}`}
                          aria-label={`Delete ${product.name}`}
                          className="rounded-lg bg-[#FFF0F1] p-2 text-[#D94B5B] transition hover:bg-[#D94B5B] hover:text-white"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex flex-col gap-4 border-t border-[#EAE4DC] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="text-xs text-[#99918A]">
            Showing{" "}
            <span className="font-bold text-[#171717]">
              {totalCount === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}
              {"–"}
              {Math.min(page * PAGE_SIZE, totalCount)}
            </span>{" "}
            of <span className="font-bold text-[#171717]">{totalCount}</span>{" "}
            products
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page <= 1 || loading}
              aria-label="Previous page"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#EAE4DC] text-[#686868] hover:border-[#F62440] hover:text-[#F62440] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft size={17} />
            </button>

            <span className="min-w-[105px] text-center text-xs font-semibold text-[#686868]">
              Page {totalPages === 0 ? 0 : page} of {totalPages}
            </span>

            <button
              type="button"
              onClick={() =>
                setPage((current) => Math.min(totalPages, current + 1))
              }
              disabled={page >= totalPages || loading}
              aria-label="Next page"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#EAE4DC] text-[#686868] hover:border-[#F62440] hover:text-[#F62440] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronRight size={17} />
            </button>
          </div>
        </div>
      </section>

      {/* Delete Product Confirmation Modal */}
      {productToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-2xl border border-[#EAE4DC] bg-white p-6 shadow-xl">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#FFF0F1] text-[#D94B5B]">
              <Trash2 size={22} />
            </div>

            <h3 className="mt-5 font-heading text-xl font-bold text-[#171717]">
              Delete Product?
            </h3>

            <p className="mt-2 text-sm leading-6 text-[#686868]">
              Are you sure you want to delete{" "}
              <span className="font-bold text-[#171717]">
                {productToDelete.name}
              </span>
              ?
            </p>

            <p className="mt-3 rounded-xl bg-[#FFF8F0] p-3 text-xs leading-5 text-[#9A632A]">
              This product will be moved to deleted status and removed from the
              active product listing. This action cannot currently be undone
              through this page.
            </p>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setProductToDelete(null)}
                disabled={deletingProduct}
                className="rounded-xl border border-[#EAE4DC] px-4 py-2.5 text-sm font-semibold text-[#686868] transition hover:bg-[#F3EEE7] disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleDeleteProduct}
                disabled={deletingProduct}
                className="inline-flex items-center gap-2 rounded-xl bg-[#D94B5B] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#BE3546] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {deletingProduct && (
                  <LoaderCircle size={15} className="animate-spin" />
                )}
                {deletingProduct ? "Deleting..." : "Delete Product"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminProductsPage;
