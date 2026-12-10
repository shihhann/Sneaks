
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import {
    ArrowDown,
    ArrowLeft,
    ArrowUp,
    ChevronLeft,
    ChevronRight,
    Clock,
    Search,
    Warehouse,
} from "lucide-react";
import { getInventoryAdjustmentHistory } from "../../services/inventoryService";

const PAGE_SIZE = 10;

const sourceLabels = {
    manual: "Manual Adjustment",
    order_placed: "Order Placed",
    customer_cancellation: "Customer Cancellation",
    admin_cancellation: "Admin Cancellation",
    admin_reactivation: "Admin Reactivation",
};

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

const AdminStockHistoryPage = () => {
    const navigate = useNavigate();

    const [history, setHistory] = useState([]);
    const [search, setSearch] = useState("");
    const [adjustmentType, setAdjustmentType] = useState("all");
    const [page, setPage] = useState(1);

    const [totalCount, setTotalCount] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let isActive = true;

        const fetchHistory = async () => {
            try {
                setLoading(true);
                setError("");

                const params = {
                    page,
                    page_size: PAGE_SIZE,
                };

                if (search.trim()) {
                    params.search = search.trim();
                }

                if (adjustmentType !== "all") {
                    params.adjustment_type = adjustmentType;
                }

                const data = await getInventoryAdjustmentHistory(params);

                if (!isActive) return;

                setHistory(data.results || []);
                setTotalCount(data.count || 0);
            } catch (err) {
                if (!isActive) return;

                setError(
                    err.response?.data?.detail ||
                    "Unable to load stock adjustment history."
                );
            } finally {
                if (isActive) {
                    setLoading(false);
                }
            }
        };

        fetchHistory();

        return () => {
            isActive = false;
        };
    }, [page, search, adjustmentType]);

    const totalPages = Math.ceil(totalCount / PAGE_SIZE);

    const handleSearch = (value) => {
        setSearch(value);
        setPage(1);
    };

    const handleFilter = (value) => {
        setAdjustmentType(value);
        setPage(1);
    };

    return (
        <div className="min-h-screen bg-[#FFFAF3] p-4 sm:p-6 lg:p-8">
            {/* Header */}
            <div className="mb-7">
                <button
                    onClick={() => navigate("/admin/inventory")}
                    className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-[#686868] transition hover:text-[#F62440]"
                >
                    <ArrowLeft size={16} />
                    Back to Inventory
                </button>

                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div>
                        <div className="mb-2 flex items-center gap-2">
                            <div className="rounded-xl bg-[#F62440]/10 p-2 text-[#F62440]">
                                <Clock size={20} />
                            </div>
                            <span className="text-sm font-semibold text-[#F62440]">
                                Inventory Management
                            </span>
                        </div>

                        <h1 className="text-2xl font-bold text-[#171717] sm:text-3xl">
                            Stock Adjustment History
                        </h1>

                        <p className="mt-1 text-sm text-[#686868]">
                            Track all stock increases and decreases.
                        </p>
                    </div>

                    <div className="flex items-center gap-3 rounded-2xl border border-[#EAE4DC] bg-white px-4 py-3">
                        <div className="rounded-xl bg-[#F3EEE7] p-2 text-[#686868]">
                            <Warehouse size={19} />
                        </div>

                        <div>
                            <p className="text-xs text-[#686868]">Total adjustments</p>
                            <p className="text-xl font-bold text-[#171717]">
                                {totalCount}
                            </p>
                        </div>
                    </div>
                </div>
            </div>

            {/* Filters */}
            <div className="mb-5 rounded-2xl border border-[#EAE4DC] bg-white p-4">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="relative w-full lg:max-w-md">
                        <Search
                            size={18}
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-[#999]"
                        />

                        <input
                            type="text"
                            value={search}
                            onChange={(e) => handleSearch(e.target.value)}
                            placeholder="Search product, SKU, reason or admin..."
                            className="w-full rounded-xl border border-[#EAE4DC] bg-[#FFFAF3] py-3 pl-10 pr-4 text-sm text-[#171717] outline-none transition placeholder:text-[#999] focus:border-[#F62440]"
                        />
                    </div>

                    <div className="flex flex-wrap gap-2">
                        {[
                            { label: "All", value: "all" },
                            { label: "Increased", value: "increase" },
                            { label: "Decreased", value: "decrease" },
                        ].map((filter) => (
                            <button
                                key={filter.value}
                                onClick={() => handleFilter(filter.value)}
                                className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition ${adjustmentType === filter.value
                                        ? "bg-[#F62440] text-white"
                                        : "border border-[#EAE4DC] bg-white text-[#686868] hover:border-[#F62440] hover:text-[#F62440]"
                                    }`}
                            >
                                {filter.label}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* History Table */}
            <div className="overflow-hidden rounded-2xl border border-[#EAE4DC] bg-white">
                <div className="flex flex-col gap-1 border-b border-[#EAE4DC] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h2 className="font-bold text-[#171717]">
                            Adjustment Records
                        </h2>
                        <p className="mt-1 text-xs text-[#686868]">
                            {totalCount} record{totalCount !== 1 ? "s" : ""} found
                        </p>
                    </div>

                    <span className="text-xs text-[#999]">
                        Showing up to {PAGE_SIZE} records per page
                    </span>
                </div>

                {loading ? (
                    <div className="flex min-h-64 items-center justify-center">
                        <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#F62440]/20 border-t-[#F62440]" />
                    </div>
                ) : error ? (
                    <div className="flex min-h-64 flex-col items-center justify-center px-5 text-center">
                        <p className="font-semibold text-red-600">{error}</p>
                        <button
                            onClick={() => setPage((current) => current)}
                            className="mt-3 text-sm font-semibold text-[#F62440]"
                        >
                            Retry
                        </button>
                    </div>
                ) : history.length === 0 ? (
                    <div className="flex min-h-64 flex-col items-center justify-center px-5 text-center">
                        <div className="mb-3 rounded-2xl bg-[#F3EEE7] p-4 text-[#999]">
                            <Warehouse size={28} />
                        </div>
                        <h3 className="font-semibold text-[#171717]">
                            No adjustment records found
                        </h3>
                        <p className="mt-1 text-sm text-[#686868]">
                            Stock adjustment records will appear here.
                        </p>
                    </div>
                ) : (
                    <>
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[1100px] text-left">
                                <thead className="bg-[#FFFAF3]">
                                    <tr className="border-b border-[#EAE4DC] text-xs uppercase tracking-wide text-[#686868]">
                                        <th className="px-5 py-4 font-semibold">Product</th>
                                        <th className="px-5 py-4 font-semibold">Adjustment</th>
                                        <th className="px-5 py-4 font-semibold">Quantity</th>
                                        <th className="px-5 py-4 font-semibold">Stock Change</th>
                                        <th className="px-5 py-4 font-semibold">Source</th>
                                        <th className="px-5 py-4 font-semibold">Reason</th>
                                        <th className="px-5 py-4 font-semibold">Adjusted By</th>
                                        <th className="px-5 py-4 font-semibold">Date & Time</th>
                                    </tr>
                                </thead>

                                <tbody className="divide-y divide-[#F1ECE5]">
                                    {history.map((item) => {
                                        const isIncrease = item.adjustment_type === "increase";

                                        return (
                                            <tr
                                                key={item.id}
                                                className="transition hover:bg-[#FFFAF3]/70"
                                            >
                                                <td className="px-5 py-4">
                                                    <p className="max-w-[190px] truncate text-sm font-semibold text-[#171717]">
                                                        {item.product_name || "Unknown Product"}
                                                    </p>
                                                    <p className="mt-1 text-xs text-[#999]">
                                                        SKU: {item.sku || "—"}
                                                    </p>
                                                </td>

                                                <td className="px-5 py-4">
                                                    <span
                                                        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${isIncrease
                                                                ? "bg-green-50 text-green-700"
                                                                : "bg-red-50 text-red-600"
                                                            }`}
                                                    >
                                                        {isIncrease ? (
                                                            <ArrowUp size={13} />
                                                        ) : (
                                                            <ArrowDown size={13} />
                                                        )}
                                                        {isIncrease ? "Increase" : "Decrease"}
                                                    </span>
                                                </td>

                                                <td className="px-5 py-4 text-sm font-bold text-[#171717]">
                                                    {isIncrease ? "+" : "-"}
                                                    {item.quantity}
                                                </td>

                                                <td className="px-5 py-4">
                                                    <div className="flex items-center gap-2 text-sm">
                                                        <span className="font-medium text-[#686868]">
                                                            {item.stock_before}
                                                        </span>
                                                        <span className="text-[#999]">→</span>
                                                        <span className="font-bold text-[#171717]">
                                                            {item.stock_after}
                                                        </span>
                                                    </div>
                                                </td>

                                                <td className="px-5 py-4">
                                                    <span className="rounded-lg bg-[#F3EEE7] px-2.5 py-1.5 text-xs font-medium text-[#686868]">
                                                        {sourceLabels[item.source] || item.source || "—"}
                                                    </span>
                                                </td>

                                                <td className="max-w-[180px] px-5 py-4">
                                                    <p
                                                        title={item.reason || ""}
                                                        className="truncate text-sm text-[#686868]"
                                                    >
                                                        {item.reason || "—"}
                                                    </p>
                                                </td>

                                                <td className="px-5 py-4 text-sm text-[#686868]">
                                                    {item.adjusted_by_email || "System"}
                                                </td>

                                                <td className="whitespace-nowrap px-5 py-4 text-xs text-[#686868]">
                                                    {formatDate(item.created_at)}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        {/* Pagination */}
                        <div className="flex flex-col gap-3 border-t border-[#EAE4DC] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                            <p className="text-sm text-[#686868]">
                                Showing{" "}
                                <span className="font-semibold text-[#171717]">
                                    {(page - 1) * PAGE_SIZE + 1}
                                </span>
                                {" "}to{" "}
                                <span className="font-semibold text-[#171717]">
                                    {Math.min(page * PAGE_SIZE, totalCount)}
                                </span>
                                {" "}of{" "}
                                <span className="font-semibold text-[#171717]">
                                    {totalCount}
                                </span>
                            </p>

                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() => setPage((current) => current - 1)}
                                    disabled={page <= 1}
                                    className="rounded-xl border border-[#EAE4DC] p-2.5 text-[#686868] transition hover:border-[#F62440] hover:text-[#F62440] disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                    <ChevronLeft size={18} />
                                </button>

                                <span className="min-w-24 text-center text-sm font-semibold text-[#171717]">
                                    Page {page} of {Math.max(totalPages, 1)}
                                </span>

                                <button
                                    onClick={() => setPage((current) => current + 1)}
                                    disabled={page >= totalPages}
                                    className="rounded-xl border border-[#EAE4DC] p-2.5 text-[#686868] transition hover:border-[#F62440] hover:text-[#F62440] disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                    <ChevronRight size={18} />
                                </button>
                            </div>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};

export default AdminStockHistoryPage;
