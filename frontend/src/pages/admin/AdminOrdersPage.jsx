
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import {
    Search,
    RefreshCw,
    ShoppingBag,
    Eye,
    ChevronLeft,
    ChevronRight,
    LoaderCircle,
    X,
    FolderOpen,
    SlidersHorizontal,
    Package,
    Clock,
    CheckCircle2,
} from "lucide-react";

import { getAdminOrders } from "../../services/orderService";

const PAGE_SIZE = 10;

const ORDER_STATUSES = [
    { value: "pending", label: "Pending" },
    { value: "confirmed", label: "Confirmed" },
    { value: "processing", label: "Processing" },
    { value: "shipped", label: "Shipped" },
    { value: "out_for_delivery", label: "Out for Delivery" },
    { value: "delivered", label: "Delivered" },
    { value: "cancelled", label: "Cancelled" },
];

const PAYMENT_STATUSES = [
    { value: "pending", label: "Pending" },
    { value: "paid", label: "Paid" },
    { value: "failed", label: "Failed" },
    { value: "refunded", label: "Refunded" },
];

const PAYMENT_METHODS = [
    { value: "cod", label: "Cash on Delivery" },
    { value: "razorpay", label: "Razorpay" },
    { value: "wallet", label: "Sneaks Wallet" },
];

const SORT_OPTIONS = [
    { value: "newest", label: "Newest First" },
    { value: "oldest", label: "Oldest First" },
    { value: "total_desc", label: "Amount: High to Low" },
    { value: "total_asc", label: "Amount: Low to High" },
];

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

function formatDate(value) {
    if (!value) return "—";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "—";

    return date.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    });
}

function StatusBadge({ status }) {
    const styles = {
        pending: "bg-[#FFF7E8] text-[#B7791F]",
        confirmed: "bg-[#EEF2FF] text-[#4F46A5]",
        processing: "bg-[#F3E8FF] text-[#7E22CE]",
        shipped: "bg-[#EAF2FF] text-[#2563EB]",
        out_for_delivery: "bg-[#EAF2FF] text-[#2563EB]",
        delivered: "bg-[#EAF5EE] text-[#27804A]",
        cancelled: "bg-[#FFF0F1] text-[#D94B5B]",
    };

    const label =
        ORDER_STATUSES.find((item) => item.value === status)?.label ||
        status ||
        "Unknown";

    return (
        <span
            className={`inline-flex items-center rounded-full px-3 py-1.5 text-xs font-semibold ${styles[status] || "bg-[#F3EEE7] text-[#686868]"
                }`}
        >
            {label}
        </span>
    );
}

function PaymentBadge({ status }) {
    const styles = {
        pending: "bg-[#FFF7E8] text-[#B7791F]",
        paid: "bg-[#EAF5EE] text-[#27804A]",
        failed: "bg-[#FFF0F1] text-[#D94B5B]",
        refunded: "bg-[#F3E8FF] text-[#7E22CE]",
    };

    const label = PAYMENT_STATUSES.find(
        (item) => item.value === status,
    )?.label || status || "Unknown";

    return (
        <span
            className={`inline-flex items-center rounded-full px-3 py-1.5 text-xs font-semibold ${styles[status] || "bg-[#F3EEE7] text-[#686868]"
                }`}
        >
            {label}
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

function AdminOrdersPage() {
    const navigate = useNavigate();

    const [orders, setOrders] = useState([]);
    const [totalCount, setTotalCount] = useState(0);

    const [searchInput, setSearchInput] = useState("");
    const [search, setSearch] = useState("");

    const [statusFilter, setStatusFilter] = useState("");
    const [paymentFilter, setPaymentFilter] = useState("");
    const [paymentMethodFilter, setPaymentMethodFilter] = useState("");
    const [startDate, setStartDate] = useState("");
    const [endDate, setEndDate] = useState("");
    const [sortOrder, setSortOrder] = useState("newest");

    const [page, setPage] = useState(1);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    // Load admin orders from backend with search/filter/sort/pagination.
    const loadOrders = useCallback(async () => {
        if (startDate && endDate && startDate > endDate) {
            setLoading(false);
            setError("From Date cannot be later than To Date.");
            return;
        }

        setLoading(true);
        setError("");

        try {
            const data = await getAdminOrders({
                search,
                order_status: statusFilter,
                payment_status: paymentFilter,
                payment_method: paymentMethodFilter,
                start_date: startDate,
                end_date: endDate,
                sort: sortOrder,
                page,
                page_size: PAGE_SIZE,
            });

            const orderList = Array.isArray(data)
                ? data
                : Array.isArray(data.results)
                    ? data.results
                    : [];
            const count = Array.isArray(data)
                ? orderList.length
                : Number(data?.count ?? orderList.length);

            setOrders(orderList);
            setTotalCount(count);
        } catch (err) {
            setOrders([]);
            setTotalCount(0);
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }, [search, statusFilter, paymentFilter, paymentMethodFilter, startDate, endDate, sortOrder, page]);

    useEffect(() => {
        loadOrders();
    }, [loadOrders]);

    // Search orders by order number or customer information.
    const handleSearch = (event) => {
        event.preventDefault();
        setSearch(searchInput.trim());
        setPage(1);
    };

    const clearSearch = () => {
        setSearchInput("");
        setSearch("");
        setPage(1);
    };

    const handleFilterChange = (setter) => (value) => {
        setter(value);
        setPage(1);
    };

    const resetFilters = () => {
        setSearchInput("");
        setSearch("");
        setStatusFilter("");
        setPaymentFilter("");
        setPaymentMethodFilter("");
        setStartDate("");
        setEndDate("");
        setSortOrder("newest");
        setPage(1);
    };

    // Summary counts based on current page / total count.
    const totalOrders = totalCount;

    const pendingOrders = orders.filter(
        (order) => order.order_status === "pending",
    ).length;

    const processingOrders = orders.filter(
        (order) =>
            order.order_status === "processing" ||
            order.order_status === "confirmed",
    ).length;

    const deliveredOrders = orders.filter(
        (order) => order.order_status === "delivered",
    ).length;

    const cancelledOrders = orders.filter(
        (order) => order.order_status === "cancelled",
    ).length;

    // Server-side pagination.
    const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const startIndex = (currentPage - 1) * PAGE_SIZE;
    const paginatedOrders = orders;

    return (
        <div className="mx-auto w-full max-w-[1500px] space-y-7">
            {/* Page Header */}
            <section className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-[#FFF0F1] px-3 py-1.5">
                        <ShoppingBag size={13} className="text-[#F62440]" />
                        <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#F62440]">
                            Order Management
                        </span>
                    </div>

                    <h2 className="font-heading text-3xl font-extrabold tracking-tight text-[#171717] sm:text-[34px]">
                        Orders
                    </h2>

                    <p className="mt-2 max-w-xl text-sm leading-6 text-[#686868]">
                        Manage customer orders, monitor payments and track order progress.
                    </p>
                </div>

                <button
                    type="button"
                    onClick={loadOrders}
                    disabled={loading}
                    className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#EAE4DC] bg-white px-4 text-sm font-semibold text-[#686868] transition hover:border-[#F62440] hover:text-[#F62440] disabled:opacity-50"
                >
                    <RefreshCw
                        size={16}
                        className={loading ? "animate-spin" : ""}
                    />
                    Refresh
                </button>
            </section>

            {/* Summary Cards */}
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">

                {/* All Orders */}
                <div className="rounded-2xl border border-[#EAE4DC] bg-white p-5">
                    <div className="flex items-center justify-between">
                        <p className="text-sm font-medium text-[#686868]">
                            All Orders
                        </p>
                        <ShoppingBag size={19} className="text-[#F62440]" />
                    </div>

                    <p className="mt-3 font-heading text-3xl font-extrabold text-[#171717]">
                        {totalOrders}
                    </p>

                    <p className="mt-2 text-xs text-[#99918A]">
                        Fetched orders
                    </p>
                </div>

                {/* Pending Orders */}
                <div className="rounded-2xl border border-[#EAE4DC] bg-white p-5">
                    <div className="flex items-center justify-between">
                        <p className="text-sm font-medium text-[#686868]">
                            Pending Orders
                        </p>
                        <Clock size={19} className="text-[#D97706]" />
                    </div>

                    <p className="mt-3 font-heading text-3xl font-extrabold text-[#D97706]">
                        {pendingOrders}
                    </p>

                    <p className="mt-2 text-xs text-[#99918A]">
                        Awaiting confirmation
                    </p>
                </div>

                {/* Processing Orders */}
                <div className="rounded-2xl border border-[#EAE4DC] bg-white p-5">
                    <div className="flex items-center justify-between">
                        <p className="text-sm font-medium text-[#686868]">
                            Processing
                        </p>
                        <Package size={19} className="text-[#7E22CE]" />
                    </div>

                    <p className="mt-3 font-heading text-3xl font-extrabold text-[#7E22CE]">
                        {processingOrders}
                    </p>

                    <p className="mt-2 text-xs text-[#99918A]">
                        Confirmed and processing
                    </p>
                </div>

                {/* Delivered Orders */}
                <div className="rounded-2xl border border-[#EAE4DC] bg-white p-5">
                    <div className="flex items-center justify-between">
                        <p className="text-sm font-medium text-[#686868]">
                            Delivered
                        </p>
                        <CheckCircle2 size={19} className="text-[#27804A]" />
                    </div>

                    <p className="mt-3 font-heading text-3xl font-extrabold text-[#27804A]">
                        {deliveredOrders}
                    </p>

                    <p className="mt-2 text-xs text-[#99918A]">
                        Successfully delivered
                    </p>
                </div>

                {/* Cancelled Orders */}
                <div className="rounded-2xl border border-[#EAE4DC] bg-white p-5">
                    <div className="flex items-center justify-between">
                        <p className="text-sm font-medium text-[#686868]">
                            Cancelled
                        </p>
                        <X size={19} className="text-[#D94B5B]" />
                    </div>

                    <p className="mt-3 font-heading text-3xl font-extrabold text-[#D94B5B]">
                        {cancelledOrders}
                    </p>

                    <p className="mt-2 text-xs text-[#99918A]">
                        Cancelled orders
                    </p>
                </div>
            </section>

            {/* Orders Directory */}
            <section className="overflow-hidden rounded-2xl border border-[#EAE4DC] bg-white">
                <div className="border-b border-[#EAE4DC] p-5 sm:p-6">
                    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h3 className="font-heading text-lg font-bold text-[#171717]">
                                Order Directory
                            </h3>

                            <p className="mt-1.5 text-xs text-[#99918A]">
                                Search and filter customer orders.
                            </p>
                        </div>

                        <span className="rounded-full bg-[#F3EEE7] px-3 py-1.5 text-xs font-bold text-[#686868]">
                            {totalCount} orders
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
                            placeholder="Search order number, customer or email..."
                            className="min-w-0 flex-1 bg-transparent text-sm text-[#171717] outline-none placeholder:text-[#A69A93]"
                            aria-label="Search orders"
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
                            Filters
                        </span>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                        <FilterSelect
                            label="Order Status"
                            value={statusFilter}
                            onChange={handleFilterChange(setStatusFilter)}
                            options={[
                                { value: "", label: "All Order Statuses" },
                                ...ORDER_STATUSES,
                            ]}
                        />

                        <FilterSelect
                            label="Payment Status"
                            value={paymentFilter}
                            onChange={handleFilterChange(setPaymentFilter)}
                            options={[
                                { value: "", label: "All Payment Statuses" },
                                ...PAYMENT_STATUSES,
                            ]}
                        />

                        <FilterSelect
                            label="Payment Method"
                            value={paymentMethodFilter}
                            onChange={handleFilterChange(setPaymentMethodFilter)}
                            options={[
                                { value: "", label: "All Methods" },
                                ...PAYMENT_METHODS,
                            ]}
                        />

                        <div className="min-w-0">
                            <label className="mb-1.5 block text-xs font-semibold text-[#686868]">
                                From Date
                            </label>
                            <input
                                type="date"
                                value={startDate}
                                onChange={(e) => handleFilterChange(setStartDate)(e.target.value)}
                                className="h-10 w-full rounded-xl border border-[#EAE4DC] bg-white px-3 text-xs text-[#171717] outline-none transition focus:border-[#F62440]"
                            />
                        </div>

                        <div className="min-w-0">
                            <label className="mb-1.5 block text-xs font-semibold text-[#686868]">
                                To Date
                            </label>
                            <input
                                type="date"
                                value={endDate}
                                onChange={(e) => handleFilterChange(setEndDate)(e.target.value)}
                                className="h-10 w-full rounded-xl border border-[#EAE4DC] bg-white px-3 text-xs text-[#171717] outline-none transition focus:border-[#F62440]"
                            />
                        </div>

                        <FilterSelect
                            label="Sort By"
                            value={sortOrder}
                            onChange={handleFilterChange(setSortOrder)}
                            options={SORT_OPTIONS}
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

                {/* Error */}
                {error && (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-red-100 bg-red-50 px-5 py-4">
                        <p className="whitespace-pre-line text-sm text-red-700">
                            {error}
                        </p>

                        <button
                            type="button"
                            onClick={loadOrders}
                            className="text-sm font-semibold text-red-700 underline"
                        >
                            Retry
                        </button>
                    </div>
                )}

                {/* Orders Table */}
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[1100px] border-collapse text-left">
                        <thead>
                            <tr className="bg-[#FAF8F4] text-[10px] font-bold uppercase tracking-[0.13em] text-[#99918A]">
                                <th className="px-6 py-4">Order</th>
                                <th className="px-6 py-4">Customer</th>
                                <th className="px-6 py-4">Date</th>
                                <th className="px-6 py-4">Items</th>
                                <th className="px-6 py-4">Total</th>
                                <th className="px-6 py-4">Payment</th>
                                <th className="px-6 py-4">Status</th>
                                <th className="px-6 py-4 text-right">Action</th>
                            </tr>
                        </thead>

                        <tbody className="divide-y divide-[#F3EEE7]">
                            {loading ? (
                                <tr>
                                    <td colSpan={8} className="px-6 py-20 text-center">
                                        <LoaderCircle
                                            size={27}
                                            className="mx-auto animate-spin text-[#F62440]"
                                        />

                                        <p className="mt-3 text-sm text-[#686868]">
                                            Loading orders...
                                        </p>
                                    </td>
                                </tr>
                            ) : error ? (
                                <tr>
                                    <td
                                        colSpan={8}
                                        className="px-6 py-16 text-center text-sm text-[#686868]"
                                    >
                                        Order data could not be loaded.
                                    </td>
                                </tr>
                            ) : paginatedOrders.length === 0 ? (
                                <tr>
                                    <td colSpan={8} className="px-6 py-20 text-center">
                                        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F3EEE7]">
                                            <FolderOpen size={25} className="text-[#99918A]" />
                                        </div>

                                        <p className="mt-4 font-heading text-base font-bold text-[#171717]">
                                            No orders found
                                        </p>

                                        <p className="mt-1 text-xs text-[#99918A]">
                                            Try another search or change your filters.
                                        </p>
                                    </td>
                                </tr>
                            ) : (
                                paginatedOrders.map((order) => {
                                    const customerName =
                                        order.shipping_full_name ||
                                        order.customer_username ||
                                        "Customer";

                                    const itemCount = (order.items || []).reduce(
                                        (total, item) => total + Number(item.quantity || 0),
                                        0,
                                    );

                                    return (
                                        <tr
                                            key={order.id}
                                            className="transition-colors hover:bg-[#FFFCF8]"
                                        >
                                            {/* Order */}
                                            <td className="px-6 py-4">
                                                <p className="text-sm font-bold text-[#171717]">
                                                    {order.order_number}
                                                </p>

                                                <p className="mt-1 text-xs text-[#99918A]">
                                                    ID: #{order.id}
                                                </p>
                                            </td>

                                            {/* Customer */}
                                            <td className="px-6 py-4">
                                                <p className="max-w-[190px] truncate text-sm font-semibold text-[#171717]">
                                                    {customerName}
                                                </p>

                                                <p className="mt-1 max-w-[190px] truncate text-xs text-[#99918A]">
                                                    {order.customer_email || "—"}
                                                </p>
                                            </td>

                                            {/* Date */}
                                            <td className="px-6 py-4 text-sm text-[#686868]">
                                                {formatDate(order.placed_at || order.created_at)}
                                            </td>

                                            {/* Items */}
                                            <td className="px-6 py-4">
                                                <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#171717]">
                                                    <Package size={15} className="text-[#99918A]" />
                                                    {itemCount}
                                                </div>
                                            </td>

                                            {/* Total */}
                                            <td className="px-6 py-4">
                                                <p className="text-sm font-bold text-[#171717]">
                                                    {formatPrice(order.total_amount)}
                                                </p>
                                            </td>

                                            {/* Payment */}
                                            <td className="px-6 py-4">
                                                <p className="mb-1.5 text-xs font-semibold uppercase text-[#686868]">
                                                    {order.payment_method === "cod"
                                                        ? "Cash on Delivery"
                                                        : order.payment_method || "—"}
                                                </p>

                                                <PaymentBadge status={order.payment_status} />
                                            </td>

                                            {/* Status */}
                                            <td className="px-6 py-4">
                                                <StatusBadge status={order.order_status} />
                                            </td>

                                            {/* Action */}
                                            <td className="px-6 py-4">
                                                <div className="flex items-center justify-end">
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            navigate(`/admin/orders/${order.id}`)
                                                        }
                                                        title={`View order ${order.order_number}`}
                                                        aria-label={`View order ${order.order_number}`}
                                                        className="rounded-lg bg-[#F3EEE7] p-2 text-[#686868] transition hover:bg-[#171717] hover:text-white"
                                                    >
                                                        <Eye size={15} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Pagination */}
                <div className="flex flex-col gap-4 border-t border-[#EAE4DC] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                    <p className="text-xs text-[#99918A]">
                        Showing{" "}
                        <span className="font-bold text-[#171717]">
                            {totalCount === 0 ? 0 : startIndex + 1}
                            {"–"}
                            {Math.min(startIndex + PAGE_SIZE, totalCount)}
                        </span>{" "}
                        of{" "}
                        <span className="font-bold text-[#171717]">
                            {totalCount}
                        </span>{" "}
                        orders
                    </p>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() =>
                                setPage((current) => Math.max(1, current - 1))
                            }
                            disabled={currentPage <= 1 || loading}
                            aria-label="Previous page"
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#EAE4DC] text-[#686868] hover:border-[#F62440] hover:text-[#F62440] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            <ChevronLeft size={17} />
                        </button>

                        <span className="min-w-[105px] text-center text-xs font-semibold text-[#686868]">
                            Page {totalPages === 0 ? 0 : currentPage} of {totalPages}
                        </span>

                        <button
                            type="button"
                            onClick={() =>
                                setPage((current) =>
                                    Math.min(totalPages, current + 1),
                                )
                            }
                            disabled={currentPage >= totalPages || loading}
                            aria-label="Next page"
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#EAE4DC] text-[#686868] hover:border-[#F62440] hover:text-[#F62440] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            <ChevronRight size={17} />
                        </button>
                    </div>
                </div>
            </section>
        </div>
    );
}

export default AdminOrdersPage;
