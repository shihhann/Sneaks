import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { ArrowLeft, ChevronLeft, ChevronRight, Package, Search, X } from "lucide-react";

import CustomerNavbar from "../../components/customer/CustomerNavbar";
import CustomerFooter from "../../components/customer/CustomerFooter";
import { getMyOrders } from "../../services/orderService";

const PAGE_SIZE = 10;

const filters = [
  { label: "All Orders", value: "all" },
  { label: "Pending", value: "pending" },
  { label: "Confirmed", value: "confirmed" },
  { label: "Processing", value: "processing" },
  { label: "Shipped", value: "shipped" },
  { label: "Out for Delivery", value: "out_for_delivery" },
  { label: "Delivered", value: "delivered" },
  { label: "Cancelled", value: "cancelled" },
];

const statusStyles = {
  pending: "bg-amber-100 text-amber-700",
  confirmed: "bg-blue-100 text-blue-700",
  processing: "bg-amber-100 text-amber-700",
  shipped: "bg-sky-100 text-sky-700",
  out_for_delivery: "bg-violet-100 text-violet-700",
  delivered: "bg-green-100 text-green-700",
  cancelled: "bg-red-100 text-red-700",
};

const statusLabels = {
  pending: "Pending",
  confirmed: "Confirmed",
  processing: "Processing",
  shipped: "Shipped",
  out_for_delivery: "Out for Delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

const formatDate = (date) =>
  new Date(date).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

const formatPrice = (amount) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(amount));

function MyOrdersPage() {
  const [orders, setOrders] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [activeFilter, setActiveFilter] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchOrders = useCallback(async () => {
    try {
      setIsLoading(true);
      setError("");

      const data = await getMyOrders({
        search,
        order_status: activeFilter === "all" ? "" : activeFilter,
        page,
        page_size: PAGE_SIZE,
      });

      const list = Array.isArray(data)
        ? data
        : Array.isArray(data?.results)
          ? data.results
          : [];
      const count = Array.isArray(data)
        ? list.length
        : Number(data?.count ?? list.length);

      setOrders(list);
      setTotalCount(count);
    } catch (err) {
      setError(
        err.response?.data?.detail ||
          "Unable to load your orders. Please try again.",
      );
      setOrders([]);
      setTotalCount(0);
    } finally {
      setIsLoading(false);
    }
  }, [search, activeFilter, page]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setSearch(searchInput.trim());
    setPage(1);
  };

  const handleClearSearch = () => {
    setSearchInput("");
    setSearch("");
    setPage(1);
  };

  const handleFilterChange = (value) => {
    setActiveFilter(value);
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div className="min-h-screen bg-[#FFFAF3]">
      <CustomerNavbar />

      <main className="mx-auto min-h-[70vh] max-w-[1280px] px-5 pb-16 pt-10 sm:px-8 lg:px-10">
        {/* Back to Profile */}
        <Link
          to="/profile"
          className="mb-7 inline-flex items-center gap-2 text-sm font-medium text-[#686868] transition hover:text-[#F62440]"
        >
          <ArrowLeft size={17} />
          Back to My Profile
        </Link>

        {/* Heading + Search */}
        <section className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="font-heading text-3xl font-bold tracking-tight text-[#171717] sm:text-[32px]">
              My Orders
            </h1>

            <p className="mt-2 text-[15px] text-[#686868]">
              View and manage your recent orders.
            </p>
          </div>

          <form
            onSubmit={handleSearchSubmit}
            className="flex h-11 w-full items-center gap-2 rounded-xl border border-[#EAE4DC] bg-white px-3 sm:w-[340px]"
          >
            <Search size={16} className="shrink-0 text-[#929292]" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search order # or product..."
              aria-label="Search my orders"
              className="min-w-0 flex-1 bg-transparent text-sm text-[#171717] outline-none placeholder:text-[#929292]"
            />
            {searchInput && (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label="Clear order search"
                className="rounded-md p-1 text-[#929292] hover:bg-[#F3EEE7] hover:text-[#171717]"
              >
                <X size={15} />
              </button>
            )}
            <button
              type="submit"
              className="rounded-lg bg-[#F62440] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#D91D36]"
            >
              Search
            </button>
          </form>
        </section>

        {/* Filters */}
        <div className="mb-8 flex gap-6 overflow-x-auto border-b border-[#EAE4DC]">
          {filters.map((filter) => (
            <button
              key={filter.value}
              type="button"
              onClick={() => handleFilterChange(filter.value)}
              className={`relative shrink-0 pb-3 text-sm font-medium transition ${
                activeFilter === filter.value
                  ? "text-[#F62440]"
                  : "text-[#686868] hover:text-[#171717]"
              }`}
            >
              {filter.label}

              {activeFilter === filter.value && (
                <span className="absolute bottom-0 left-0 h-[2px] w-full bg-[#F62440]" />
              )}
            </button>
          ))}
        </div>

        {/* Loading */}
        {isLoading && (
          <div className="flex min-h-[280px] items-center justify-center">
            <div className="text-center">
              <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-2 border-[#EAE4DC] border-t-[#F62440]" />
              <p className="text-sm text-[#686868]">Loading your orders...</p>
            </div>
          </div>
        )}

        {/* Error */}
        {!isLoading && error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center">
            <p className="text-sm text-red-700">{error}</p>
            <button
              type="button"
              onClick={fetchOrders}
              className="mt-4 rounded-lg bg-[#F62440] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#D91D36]"
            >
              Retry
            </button>
          </div>
        )}

        {/* Empty State */}
        {!isLoading && !error && orders.length === 0 && (
          <div className="rounded-xl border border-[#EAE4DC] bg-white px-6 py-16 text-center">
            <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-[#F3EEE7]">
              <Package size={28} className="text-[#686868]" />
            </div>

            <h2 className="font-heading text-xl font-bold text-[#171717]">
              {search || activeFilter !== "all"
                ? "No matching orders found"
                : "No orders yet"}
            </h2>

            <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[#686868]">
              {search || activeFilter !== "all"
                ? "Try clearing your search or selecting another order status."
                : "You haven't placed any orders yet. Explore our collection and find your next favourite pair."}
            </p>

            {search || activeFilter !== "all" ? (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  setSearch("");
                  setActiveFilter("all");
                  setPage(1);
                }}
                className="mt-6 inline-flex items-center justify-center rounded-md border border-[#EAE4DC] px-6 py-3 text-sm font-semibold text-[#171717] transition hover:border-[#F62440] hover:text-[#F62440]"
              >
                Reset Search & Filters
              </button>
            ) : (
              <Link
                to="/shop"
                className="mt-6 inline-flex items-center justify-center rounded-md bg-[#F62440] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#D91D36]"
              >
                Explore Shop
              </Link>
            )}
          </div>
        )}

        {/* Orders List */}
        {!isLoading && !error && orders.length > 0 && (
          <>
            <div className="space-y-6">
              {orders.map((order) => {
                const firstItem = order.items?.[0];

                const orderStatus =
                  order.order_status?.toLowerCase() || "pending";

                return (
                  <article
                    key={order.id}
                    className="rounded-xl border border-[#EAE4DC] bg-white p-5 sm:p-7"
                  >
                    <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                      {/* Product Image */}
                      <div className="flex shrink-0 items-center justify-center">
                        {firstItem?.product_image ? (
                          <img
                            src={firstItem.product_image}
                            alt={firstItem.product_name || "Ordered product"}
                            className="h-28 w-28 rounded-lg bg-[#F3EEE7] object-contain sm:h-32 sm:w-32"
                          />
                        ) : (
                          <div className="flex h-28 w-28 items-center justify-center rounded-lg bg-[#F3EEE7] sm:h-32 sm:w-32">
                            <Package size={30} className="text-[#929292]" />
                          </div>
                        )}
                      </div>

                      {/* Order Information */}
                      <div className="min-w-0 flex-1">
                        <h2 className="text-base font-bold text-[#171717]">
                          Order #{order.order_number}
                        </h2>

                        <p className="mt-2 text-[15px] font-semibold text-[#171717]">
                          {firstItem?.product_name || "Order items"}
                        </p>

                        {order.items?.length > 1 && (
                          <p className="mt-1 text-xs text-[#686868]">
                            +{order.items.length - 1} more item(s)
                          </p>
                        )}

                        <p className="mt-3 text-sm text-[#858585]">
                          Placed on {formatDate(order.created_at)}
                        </p>

                        <p className="mt-3 text-[15px] font-bold text-[#171717]">
                          Total: {formatPrice(order.total_amount)}
                        </p>
                      </div>

                      {/* Status and Actions */}
                      <div className="flex flex-col justify-between gap-5 sm:min-h-[125px] sm:min-w-[205px] sm:items-end">
                        <span
                          className={`inline-flex w-fit min-w-[112px] justify-center rounded-full px-4 py-2 text-xs font-semibold ${
                            statusStyles[orderStatus] ||
                            "bg-gray-100 text-gray-700"
                          }`}
                        >
                          {statusLabels[orderStatus] || orderStatus}
                        </span>

                        <Link
                          to={`/orders/${order.id}`}
                          className="inline-flex items-center justify-center rounded-md bg-[#F62440] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#D91D36]"
                        >
                          View Order
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="mt-8 flex items-center justify-between rounded-xl border border-[#EAE4DC] bg-white px-5 py-4 text-sm">
                <span className="text-[#686868]">
                  Page {page} of {totalPages} ({totalCount} orders)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#EAE4DC] px-3 py-1.5 font-medium text-[#171717] transition hover:border-[#F62440] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ChevronLeft size={15} />
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#EAE4DC] px-3 py-1.5 font-medium text-[#171717] transition hover:border-[#F62440] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Next
                    <ChevronRight size={15} />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </main>

      <CustomerFooter />
    </div>
  );
}

export default MyOrdersPage;
