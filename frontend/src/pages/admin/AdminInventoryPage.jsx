
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import {
    Search,
    RefreshCw,
    Package,
    Boxes,
    AlertTriangle,
    CircleX,
    ChevronLeft,
    ChevronRight,
    LoaderCircle,
    X,
    Warehouse,
    SlidersHorizontal,
    Plus,
    Minus,
    ArrowUpDown,
    History,
    ArrowUpRight,
    Pencil,
} from "lucide-react";

import {
    getInventory,
    getInventorySummary,
    adjustInventoryStock,
} from "../../services/inventoryService";

const PAGE_SIZE = 10;

function getErrorMessage(error) {
    const data = error.response?.data;

    if (!data) return "Something went wrong. Please try again.";
    if (typeof data.detail === "string") return data.detail;

    return Object.entries(data)
        .map(([field, messages]) => {
            const message = Array.isArray(messages)
                ? messages.join(" ")
                : String(messages);

            return `${field}: ${message}`;
        })
        .join("\n");
}

function SummaryCard({ title, value, description, icon: Icon, color }) {
    const styles = {
        neutral: "bg-[#F3EEE7] text-[#686868]",
        green: "bg-[#EAF5EE] text-[#27804A]",
        amber: "bg-[#FFF5E5] text-[#D97706]",
        red: "bg-[#FFF0F1] text-[#D94B5B]",
    };

    return (
        <div className="rounded-2xl border border-[#EAE4DC] bg-white p-5">
            <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-[#686868]">{title}</p>
                <div className={`rounded-xl p-2.5 ${styles[color]}`}>
                    <Icon size={19} />
                </div>
            </div>

            <p className="mt-4 font-heading text-3xl font-extrabold text-[#171717]">
                {value ?? 0}
            </p>

            <p className="mt-2 text-xs text-[#99918A]">{description}</p>
        </div>
    );
}

function StockBadge({ status }) {
    const config = {
        in_stock: {
            label: "In Stock",
            className: "bg-[#EAF5EE] text-[#27804A]",
        },
        low_stock: {
            label: "Low Stock",
            className: "bg-[#FFF5E5] text-[#D97706]",
        },
        out_of_stock: {
            label: "Out of Stock",
            className: "bg-[#FFF0F1] text-[#D94B5B]",
        },
    };

    const current = config[status] || config.in_stock;

    return (
        <span className={`inline-flex rounded-full px-3 py-1.5 text-xs font-semibold ${current.className}`}>
            {current.label}
        </span>
    );
}

function AdminInventoryPage() {
    const navigate = useNavigate();

    const [inventory, setInventory] = useState([]);
    const [summary, setSummary] = useState({
        total_variants: 0,
        in_stock: 0,
        low_stock: 0,
        out_of_stock: 0,
    });

    const [searchInput, setSearchInput] = useState("");
    const [search, setSearch] = useState("");
    const [stockStatus, setStockStatus] = useState("");
    const [page, setPage] = useState(1);
    const [totalCount, setTotalCount] = useState(0);

    const [loading, setLoading] = useState(true);
    const [summaryLoading, setSummaryLoading] = useState(true);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [refreshKey, setRefreshKey] = useState(0);

    // Stock adjustment state
    const [selectedVariant, setSelectedVariant] = useState(null);
    const [adjustmentType, setAdjustmentType] = useState("increase");
    const [adjustmentQuantity, setAdjustmentQuantity] = useState("");
    const [adjustmentReason, setAdjustmentReason] = useState("");
    const [adjustmentError, setAdjustmentError] = useState("");
    const [adjusting, setAdjusting] = useState(false);
    const [idempotencyKey, setIdempotencyKey] = useState("");

    const loadSummary = useCallback(async () => {
        setSummaryLoading(true);

        try {
            const data = await getInventorySummary();
            setSummary(data);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setSummaryLoading(false);
        }
    }, []);

    const loadInventory = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            const params = {
                page,
                page_size: PAGE_SIZE,
            };

            if (search) params.search = search;
            if (stockStatus) params.stock_status = stockStatus;

            const data = await getInventory(params);

            setInventory(data.results || []);
            setTotalCount(data.count || 0);
        } catch (err) {
            setInventory([]);
            setTotalCount(0);
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }, [page, search, stockStatus]);

    const refreshInventory = useCallback(() => {
        setRefreshKey((current) => current + 1);
    }, []);

    useEffect(() => {
        loadInventory();
    }, [loadInventory, refreshKey]);

    useEffect(() => {
        loadSummary();
    }, [loadSummary, refreshKey]);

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

    const handleStockFilter = (value) => {
        setStockStatus(value);
        setPage(1);
    };

    const resetFilters = () => {
        setSearchInput("");
        setSearch("");
        setStockStatus("");
        setPage(1);
        setNotice("");
    };

    const openAdjustmentModal = (variant) => {
        setSelectedVariant(variant);
        setAdjustmentType("increase");
        setAdjustmentQuantity("");
        setAdjustmentReason("");
        setAdjustmentError("");
        setIdempotencyKey(crypto.randomUUID());
    };

    const closeAdjustmentModal = () => {
        if (adjusting) return;

        setSelectedVariant(null);
        setAdjustmentError("");
        setIdempotencyKey("");
    };

    const handleStockAdjustment = async (event) => {
        event.preventDefault();

        if (!selectedVariant || adjusting) return;

        const quantity = Number(adjustmentQuantity);
        const reason = adjustmentReason.trim();

        if (!Number.isInteger(quantity) || quantity < 1) {
            setAdjustmentError("Please enter a valid whole-number quantity.");
            return;
        }

        if (
            adjustmentType === "decrease" &&
            quantity > selectedVariant.stock_quantity
        ) {
            setAdjustmentError(
                "Decrease quantity cannot exceed the available stock."
            );
            return;
        }

        if (!reason) {
            setAdjustmentError("Adjustment reason is required.");
            return;
        }

        setAdjusting(true);
        setAdjustmentError("");

        try {
            await adjustInventoryStock({
                product_variant: selectedVariant.variant_id,
                adjustment_type: adjustmentType,
                quantity,
                reason,
                idempotency_key: idempotencyKey,
            });

            setNotice(
                `Stock successfully ${adjustmentType === "increase" ? "increased" : "decreased"} for ${selectedVariant.product_name}.`
            );

            setSelectedVariant(null);
            setIdempotencyKey("");
            refreshInventory();
        } catch (err) {
            setAdjustmentError(getErrorMessage(err));
        } finally {
            setAdjusting(false);
        }
    };

    const totalPages = Math.ceil(totalCount / PAGE_SIZE);

    return (
        <div className="mx-auto w-full max-w-[1500px] space-y-7">

            {/* Page Header */}
            <section className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-[#FFF0F1] px-3 py-1.5">
                        <Warehouse size={13} className="text-[#F62440]" />
                        <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#F62440]">
                            Stock Management
                        </span>
                    </div>

                    <h2 className="font-heading text-3xl font-extrabold tracking-tight text-[#171717] sm:text-[34px]">
                        Inventory
                    </h2>

                    <p className="mt-2 max-w-xl text-sm leading-6 text-[#686868]">
                        Monitor product variant stock levels and identify inventory that needs attention.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => navigate("/admin/inventory/history")}
                        className="group inline-flex h-11 items-center gap-2 rounded-xl border border-[#EAE4DC] bg-white px-4 text-sm font-semibold text-[#171717] shadow-sm transition hover:border-[#F62440] hover:bg-[#FFF8F7] hover:text-[#F62440]"
                    >
                        <History size={17} />
                        View Stock History
                        <ArrowUpRight size={14} className="text-[#99918A]" />
                    </button>

                    <button
                        type="button"
                        onClick={refreshInventory}
                        disabled={loading || summaryLoading}
                        className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#F62440] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#D91D36] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        <RefreshCw
                            size={16}
                            className={loading || summaryLoading ? "animate-spin" : ""}
                        />
                        Refresh
                    </button>
                </div>
            </section>

            {/* Summary Cards */}
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <SummaryCard title="Total Variants" value={summary.total_variants} description="Product variants tracked" icon={Boxes} color="neutral" />
                <SummaryCard title="In Stock" value={summary.in_stock} description="Stock above low-stock threshold" icon={Package} color="green" />
                <SummaryCard title="Low Stock" value={summary.low_stock} description="Variants requiring attention" icon={AlertTriangle} color="amber" />
                <SummaryCard title="Out of Stock" value={summary.out_of_stock} description="Variants with zero stock" icon={CircleX} color="red" />
            </section>

            {/* Inventory Directory */}
            <section className="overflow-hidden rounded-2xl border border-[#EAE4DC] bg-white">
                <div className="border-b border-[#EAE4DC] p-5 sm:p-6">
                    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h3 className="font-heading text-lg font-bold text-[#171717]">
                                Inventory Directory
                            </h3>
                            <p className="mt-1.5 text-xs text-[#99918A]">
                                Search and monitor stock for every product variant.
                            </p>
                        </div>

                        <span className="rounded-full bg-[#F3EEE7] px-3 py-1.5 text-xs font-bold text-[#686868]">
                            {totalCount} variants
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
                            placeholder="Search by product, SKU, size or color..."
                            className="min-w-0 flex-1 bg-transparent text-sm text-[#171717] outline-none placeholder:text-[#A69A93]"
                            aria-label="Search inventory"
                        />

                        {searchInput && (
                            <button type="button" onClick={clearSearch} aria-label="Clear search" className="rounded-lg p-1 text-[#99918A] hover:bg-[#F3EEE7]">
                                <X size={15} />
                            </button>
                        )}

                        <button type="submit" className="rounded-lg bg-[#F62440] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#D91D36]">
                            Search
                        </button>
                    </form>

                    {/* Filters */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <SlidersHorizontal size={15} className="text-[#99918A]" />
                            <span className="text-xs font-bold uppercase tracking-wider text-[#686868]">
                                Stock Status
                            </span>

                            {[
                                { value: "", label: "All Stock" },
                                { value: "in", label: "In Stock" },
                                { value: "low", label: "Low Stock" },
                                { value: "out", label: "Out of Stock" },
                            ].map((option) => (
                                <button
                                    key={option.value}
                                    type="button"
                                    onClick={() => handleStockFilter(option.value)}
                                    className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${stockStatus === option.value
                                            ? "bg-[#F62440] text-white"
                                            : "border border-[#EAE4DC] bg-white text-[#686868] hover:border-[#F62440] hover:text-[#F62440]"
                                        }`}
                                >
                                    {option.label}
                                </button>
                            ))}
                        </div>

                        <button type="button" onClick={resetFilters} className="text-xs font-semibold text-[#F62440] hover:underline">
                            Reset filters
                        </button>
                    </div>
                </div>

                {/* Notice */}
                {notice && (
                    <div className="flex items-center justify-between gap-3 border-b border-green-100 bg-green-50 px-5 py-3 text-sm text-green-700">
                        <span>{notice}</span>
                        <button type="button" onClick={() => setNotice("")} aria-label="Dismiss notice">
                            <X size={16} />
                        </button>
                    </div>
                )}

                {/* Error */}
                {error && (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-red-100 bg-red-50 px-5 py-4">
                        <p className="whitespace-pre-line text-sm text-red-700">{error}</p>
                        <button type="button" onClick={refreshInventory} className="text-sm font-semibold text-red-700 underline">
                            Retry
                        </button>
                    </div>
                )}

                {/* Inventory Table */}
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[1150px] border-collapse text-left">
                        <thead>
                            <tr className="bg-[#FAF8F4] text-[10px] font-bold uppercase tracking-[0.13em] text-[#99918A]">
                                <th className="px-6 py-4">Product</th>
                                <th className="px-6 py-4">SKU</th>
                                <th className="px-6 py-4">Size</th>
                                <th className="px-6 py-4">Color</th>
                                <th className="px-6 py-4">Available Stock</th>
                                <th className="px-6 py-4">Low Stock Alert</th>
                                <th className="px-6 py-4">Stock Status</th>
                                <th className="px-6 py-4 text-right">Action</th>
                            </tr>
                        </thead>

                        <tbody className="divide-y divide-[#F3EEE7]">
                            {loading ? (
                                <tr>
                                    <td colSpan={8} className="px-6 py-20 text-center">
                                        <LoaderCircle size={27} className="mx-auto animate-spin text-[#F62440]" />
                                        <p className="mt-3 text-sm text-[#686868]">Loading inventory...</p>
                                    </td>
                                </tr>
                            ) : error ? (
                                <tr>
                                    <td colSpan={8} className="px-6 py-16 text-center text-sm text-[#686868]">
                                        Inventory data could not be loaded.
                                    </td>
                                </tr>
                            ) : inventory.length === 0 ? (
                                <tr>
                                    <td colSpan={8} className="px-6 py-20 text-center">
                                        <Package size={25} className="mx-auto text-[#99918A]" />
                                        <p className="mt-4 font-heading text-base font-bold text-[#171717]">
                                            No inventory found
                                        </p>
                                        <p className="mt-1 text-xs text-[#99918A]">
                                            Try another search or change your stock filter.
                                        </p>
                                    </td>
                                </tr>
                            ) : (
                                inventory.map((item) => (
                                    <tr key={item.variant_id} className="transition-colors hover:bg-[#FFFCF8]">
                                        <td className="px-6 py-4">
                                            <p className="max-w-[240px] truncate text-sm font-semibold text-[#171717]">
                                                {item.product_name}
                                            </p>
                                            <p className="mt-1 text-xs text-[#99918A]">
                                                {item.brand_name || "—"}
                                            </p>
                                        </td>

                                        <td className="px-6 py-4 text-sm font-medium text-[#686868]">{item.sku}</td>
                                        <td className="px-6 py-4 text-sm text-[#686868]">{item.size || "—"}</td>
                                        <td className="px-6 py-4 text-sm text-[#686868]">{item.color || "—"}</td>

                                        <td className="px-6 py-4">
                                            <p className={`text-sm font-bold ${item.stock_quantity === 0
                                                    ? "text-[#D94B5B]"
                                                    : item.stock_quantity <= item.low_stock_threshold
                                                        ? "text-[#D97706]"
                                                        : "text-[#27804A]"
                                                }`}>
                                                {item.stock_quantity}
                                            </p>
                                        </td>

                                        <td className="px-6 py-4 text-sm text-[#686868]">{item.low_stock_threshold}</td>
                                        <td className="px-6 py-4"><StockBadge status={item.stock_status} /></td>

                                        <td className="px-6 py-4">
                                            <div className="flex justify-end">
                                                <button
                                                    type="button"
                                                    onClick={() => openAdjustmentModal(item)}
                                                    className="group inline-flex items-center gap-2 rounded-xl border border-[#F62440]/20 bg-[#FFF0F1] px-3.5 py-2.5 text-xs font-bold text-[#F62440] shadow-sm transition hover:border-[#F62440] hover:bg-[#F62440] hover:text-white"
                                                >
                                                    <Pencil size={14} />
                                                    Update Stock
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
                            {totalCount === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}–
                            {Math.min(page * PAGE_SIZE, totalCount)}
                        </span>{" "}
                        of <span className="font-bold text-[#171717]">{totalCount}</span> variants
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
                            onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                            disabled={page >= totalPages || loading}
                            aria-label="Next page"
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#EAE4DC] text-[#686868] hover:border-[#F62440] hover:text-[#F62440] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                            <ChevronRight size={17} />
                        </button>
                    </div>
                </div>
            </section>

            {/* Compact & Wide Stock Adjustment Modal */}
            {selectedVariant && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-3 backdrop-blur-[2px] sm:p-5"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            closeAdjustmentModal();
                        }
                    }}
                >
                    <div className="my-auto w-full max-w-2xl overflow-hidden rounded-2xl border border-[#EAE4DC] bg-white shadow-2xl">

                        {/* Modal Header */}
                        <div className="flex items-center justify-between border-b border-[#EAE4DC] px-5 py-4 sm:px-6">
                            <div>
                                <div className="mb-1.5 inline-flex items-center gap-2 rounded-full bg-[#FFF0F1] px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#F62440]">
                                    <ArrowUpDown size={12} />
                                    Inventory Update
                                </div>

                                <h3 className="font-heading text-xl font-bold text-[#171717]">
                                    Update Stock
                                </h3>

                                <p className="mt-0.5 text-xs text-[#99918A]">
                                    Adjust the available quantity for this variant.
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={closeAdjustmentModal}
                                disabled={adjusting}
                                className="rounded-lg p-2 text-[#99918A] transition hover:bg-[#F3EEE7] hover:text-[#171717] disabled:opacity-40"
                                aria-label="Close modal"
                            >
                                <X size={19} />
                            </button>
                        </div>

                        <form onSubmit={handleStockAdjustment} className="space-y-4 p-5 sm:p-6">

                            {/* Product Information */}
                            <div className="flex flex-col gap-3 rounded-xl border border-[#EAE4DC] bg-[#FFFCF8] p-4 sm:flex-row sm:items-center sm:justify-between">
                                <div className="min-w-0">
                                    <p className="truncate text-sm font-bold text-[#171717]">
                                        {selectedVariant.product_name}
                                    </p>

                                    <p className="mt-1 text-xs text-[#99918A]">
                                        SKU: {selectedVariant.sku}
                                        {" · "}Size: {selectedVariant.size || "—"}
                                        {" · "}Color: {selectedVariant.color || "—"}
                                    </p>
                                </div>

                                <div className="flex shrink-0 items-center justify-between gap-4 rounded-lg bg-white px-4 py-2 sm:min-w-[175px]">
                                    <span className="text-xs font-medium text-[#686868]">
                                        Current Stock
                                    </span>
                                    <span className="font-heading text-2xl font-extrabold text-[#171717]">
                                        {selectedVariant.stock_quantity}
                                    </span>
                                </div>
                            </div>

                            {/* Two Column Form Layout */}
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">

                                {/* Adjustment Type */}
                                <div>
                                    <label className="mb-2 block text-xs font-bold text-[#686868]">
                                        Adjustment Type
                                    </label>

                                    <div className="grid grid-cols-2 gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setAdjustmentType("increase")}
                                            className={`flex h-11 items-center justify-center gap-2 rounded-xl border text-sm font-bold transition ${adjustmentType === "increase"
                                                    ? "border-[#27804A] bg-[#EAF5EE] text-[#27804A]"
                                                    : "border-[#EAE4DC] text-[#686868] hover:border-[#27804A]"
                                                }`}
                                        >
                                            <Plus size={16} />
                                            Increase
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => setAdjustmentType("decrease")}
                                            className={`flex h-11 items-center justify-center gap-2 rounded-xl border text-sm font-bold transition ${adjustmentType === "decrease"
                                                    ? "border-[#D94B5B] bg-[#FFF0F1] text-[#D94B5B]"
                                                    : "border-[#EAE4DC] text-[#686868] hover:border-[#D94B5B]"
                                                }`}
                                        >
                                            <Minus size={16} />
                                            Decrease
                                        </button>
                                    </div>
                                </div>

                                {/* Quantity */}
                                <div>
                                    <label className="mb-2 block text-xs font-bold text-[#686868]">
                                        Adjustment Quantity
                                    </label>

                                    <input
                                        type="number"
                                        min="1"
                                        step="1"
                                        required
                                        value={adjustmentQuantity}
                                        onChange={(event) => setAdjustmentQuantity(event.target.value)}
                                        placeholder="Enter quantity"
                                        className="h-11 w-full rounded-xl border border-[#EAE4DC] bg-white px-4 text-sm text-[#171717] outline-none transition focus:border-[#F62440] focus:ring-2 focus:ring-[#F62440]/10"
                                    />

                                    {adjustmentType === "decrease" && (
                                        <p className="mt-1 text-[11px] text-[#99918A]">
                                            Maximum: {selectedVariant.stock_quantity}
                                        </p>
                                    )}
                                </div>
                            </div>

                            {/* Estimated Stock */}
                            {adjustmentQuantity &&
                                Number.isInteger(Number(adjustmentQuantity)) &&
                                Number(adjustmentQuantity) > 0 && (
                                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#EAE4DC] bg-[#F3EEE7]/60 px-4 py-3">
                                        <span className="text-xs font-medium text-[#686868]">
                                            Estimated stock after update
                                        </span>

                                        <span className="text-base font-bold text-[#171717]">
                                            {adjustmentType === "increase"
                                                ? selectedVariant.stock_quantity + Number(adjustmentQuantity)
                                                : selectedVariant.stock_quantity - Number(adjustmentQuantity)}
                                        </span>
                                    </div>
                                )}

                            {/* Reason */}
                            <div>
                                <div className="mb-2 flex items-center justify-between">
                                    <label className="text-xs font-bold text-[#686868]">
                                        Reason for Adjustment
                                    </label>

                                    <span className="text-[10px] text-[#99918A]">
                                        {adjustmentReason.length}/255
                                    </span>
                                </div>

                                <textarea
                                    required
                                    rows={2}
                                    maxLength={255}
                                    value={adjustmentReason}
                                    onChange={(event) => setAdjustmentReason(event.target.value)}
                                    placeholder="Enter the reason for this stock adjustment..."
                                    className="w-full resize-none rounded-xl border border-[#EAE4DC] bg-white px-4 py-3 text-sm text-[#171717] outline-none transition focus:border-[#F62440] focus:ring-2 focus:ring-[#F62440]/10"
                                />
                            </div>

                            {/* Error */}
                            {adjustmentError && (
                                <div className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-xs leading-5 text-red-700">
                                    {adjustmentError}
                                </div>
                            )}

                            {/* Footer */}
                            <div className="flex flex-wrap justify-end gap-3 border-t border-[#EAE4DC] pt-4">
                                <button
                                    type="button"
                                    onClick={closeAdjustmentModal}
                                    disabled={adjusting}
                                    className="rounded-xl border border-[#EAE4DC] px-5 py-2.5 text-sm font-semibold text-[#686868] transition hover:bg-[#F3EEE7] disabled:opacity-50"
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    disabled={adjusting}
                                    className="inline-flex items-center gap-2 rounded-xl bg-[#F62440] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#D91D36] disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                    {adjusting ? (
                                        <LoaderCircle size={16} className="animate-spin" />
                                    ) : (
                                        <ArrowUpDown size={16} />
                                    )}

                                    {adjusting ? "Saving..." : "Confirm Stock Update"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}

export default AdminInventoryPage;
