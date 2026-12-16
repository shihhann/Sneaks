
import { useCallback, useEffect, useState } from "react";
import {
    Search,
    RefreshCw,
    TicketPercent,
    Plus,
    X,
    Pencil,
    Archive,
    ChevronLeft,
    ChevronRight,
    LoaderCircle,
    SlidersHorizontal,
    CalendarDays,
    Tag,
    CheckCircle2,
    XCircle,
} from "lucide-react";

import {
    getCoupons,
    createCoupon,
    updateCoupon,
    archiveCoupon,
} from "../../services/couponService";

const PAGE_SIZE = 10;

const INITIAL_FORM = {
    code: "",
    discount_type: "percentage",
    discount_value: "",
    minimum_order_amount: "",
    maximum_discount_amount: "",
    start_at: "",
    expires_at: "",
    usage_limit: "",
    is_active: true,
};

function getErrorMessage(error) {
    const data = error.response?.data;

    if (!data) return "Something went wrong. Please try again.";
    if (typeof data.detail === "string") return data.detail;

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

function formatDate(value) {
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
}

function toDateTimeLocal(value) {
    if (!value) return "";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "";

    const pad = (number) => String(number).padStart(2, "0");

    return (
        `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
        `T${pad(date.getHours())}:${pad(date.getMinutes())}`
    );
}

function StatusBadge({ active, deleted }) {
    if (deleted) {
        return (
            <span className="inline-flex rounded-full bg-[#F3EEE7] px-3 py-1.5 text-xs font-semibold text-[#99918A]">
                Archived
            </span>
        );
    }

    return (
        <span
            className={`inline-flex rounded-full px-3 py-1.5 text-xs font-semibold ${active
                ? "bg-[#EAF5EE] text-[#27804A]"
                : "bg-[#FFF5E5] text-[#D97706]"
                }`}
        >
            {active ? "Active" : "Inactive"}
        </span>
    );
}

function AdminCouponsPage() {
    const [coupons, setCoupons] = useState([]);
    const [searchInput, setSearchInput] = useState("");
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("");
    const [page, setPage] = useState(1);
    const [totalCount, setTotalCount] = useState(0);

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [actionId, setActionId] = useState(null);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [refreshKey, setRefreshKey] = useState(0);

    const [modalOpen, setModalOpen] = useState(false);
    const [editingCoupon, setEditingCoupon] = useState(null);
    const [form, setForm] = useState(INITIAL_FORM);
    const [formError, setFormError] = useState("");

    const loadCoupons = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            const params = {
                page,
                page_size: PAGE_SIZE,
            };

            if (search) params.search = search;
            if (statusFilter !== "") {
                params.is_active = statusFilter;
            }

            const data = await getCoupons(params);

            setCoupons(data.results || []);
            setTotalCount(data.count || 0);
        } catch (err) {
            setCoupons([]);
            setTotalCount(0);
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }, [page, search, statusFilter]);

    useEffect(() => {
        loadCoupons();
    }, [loadCoupons, refreshKey]);

    const refreshCoupons = () => {
        setRefreshKey((current) => current + 1);
    };

    const handleSearch = (event) => {
        event.preventDefault();
        setPage(1);
        setSearch(searchInput.trim());
    };

    const resetFilters = () => {
        setSearchInput("");
        setSearch("");
        setStatusFilter("");
        setPage(1);
        setNotice("");
    };

    const openCreateModal = () => {
        setEditingCoupon(null);
        setForm({ ...INITIAL_FORM });
        setFormError("");
        setModalOpen(true);
    };

    const openEditModal = (coupon) => {
        setEditingCoupon(coupon);

        setForm({
            code: coupon.code || "",
            discount_type: coupon.discount_type || "percentage",
            discount_value: coupon.discount_value ?? "",
            minimum_order_amount: coupon.minimum_order_amount ?? "",
            maximum_discount_amount: coupon.maximum_discount_amount ?? "",
            start_at: toDateTimeLocal(coupon.start_at),
            expires_at: toDateTimeLocal(coupon.expires_at),
            usage_limit: coupon.usage_limit ?? "",
            is_active: coupon.is_active,
        });

        setFormError("");
        setModalOpen(true);
    };

    const closeModal = () => {
        if (saving) return;

        setModalOpen(false);
        setEditingCoupon(null);
        setFormError("");
    };

    const updateField = (field, value) => {
        setForm((current) => ({
            ...current,
            [field]: value,
        }));
    };

    const handleSubmit = async (event) => {
        event.preventDefault();

        if (saving) return;

        const discountValue = Number(form.discount_value);

        if (!form.code.trim()) {
            setFormError("Coupon code is required.");
            return;
        }

        if (!Number.isFinite(discountValue) || discountValue <= 0) {
            setFormError("Enter a valid discount value greater than zero.");
            return;
        }

        if (
            form.discount_type === "percentage" &&
            discountValue > 100
        ) {
            setFormError("Percentage discount cannot exceed 100%.");
            return;
        }

        if (!form.start_at || !form.expires_at) {
            setFormError("Start date and expiry date are required.");
            return;
        }

        if (new Date(form.expires_at) <= new Date(form.start_at)) {
            setFormError("Expiry date must be later than the start date.");
            return;
        }

        if (String(form.minimum_order_amount ?? "").trim() !== "") {
            const minAmt = Number(form.minimum_order_amount);
            if (!Number.isFinite(minAmt) || minAmt < 0) {
                setFormError("Minimum order amount cannot be negative.");
                return;
            }
        }

        if (
            form.discount_type === "percentage" &&
            String(form.maximum_discount_amount ?? "").trim() !== ""
        ) {
            const maxDisc = Number(form.maximum_discount_amount);
            if (!Number.isFinite(maxDisc) || maxDisc < 0) {
                setFormError("Maximum discount amount cannot be negative.");
                return;
            }
        }

        if (String(form.usage_limit ?? "").trim() !== "") {
            const limit = Number(form.usage_limit);
            if (!Number.isInteger(limit) || limit < 1) {
                setFormError("Usage limit must be a whole number of at least 1.");
                return;
            }
        }

        const payload = {
            code: form.code.trim().toUpperCase(),
            discount_type: form.discount_type,
            discount_value: form.discount_value,
            minimum_order_amount: form.minimum_order_amount || null,
            maximum_discount_amount:
                form.discount_type === "percentage"
                    ? form.maximum_discount_amount || null
                    : null,
            start_at: new Date(form.start_at).toISOString(),
            expires_at: new Date(form.expires_at).toISOString(),
            usage_limit: form.usage_limit || null,
            is_active: form.is_active,
        };

        setSaving(true);
        setFormError("");

        try {
            if (editingCoupon) {
                await updateCoupon(editingCoupon.id, payload);
                setNotice("Coupon updated successfully.");
            } else {
                await createCoupon(payload);
                setNotice("Coupon created successfully.");
            }

            closeModal();
            refreshCoupons();
        } catch (err) {
            setFormError(getErrorMessage(err));
        } finally {
            setSaving(false);
        }
    };

    const handleToggleStatus = async (coupon) => {
        if (actionId !== null || coupon.is_deleted) return;

        const nextStatus = !coupon.is_active;

        setActionId(coupon.id);
        setError("");
        setNotice("");

        try {
            await updateCoupon(coupon.id, {
                is_active: nextStatus,
            });

            setNotice(
                `Coupon ${nextStatus ? "activated" : "deactivated"} successfully.`
            );

            refreshCoupons();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setActionId(null);
        }
    };

    const handleArchive = async (coupon) => {
        if (actionId !== null || coupon.is_deleted) return;

        const confirmed = window.confirm(
            `Are you sure you want to archive coupon "${coupon.code}"?`
        );

        if (!confirmed) return;

        setActionId(coupon.id);
        setError("");
        setNotice("");

        try {
            await archiveCoupon(coupon.id);
            setNotice(`Coupon ${coupon.code} archived successfully.`);
            refreshCoupons();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setActionId(null);
        }
    };

    const totalPages = Math.ceil(totalCount / PAGE_SIZE);

    return (
        <div className="mx-auto w-full max-w-[1500px] space-y-7">

            {/* Page Header */}
            <section className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-[#FFF0F1] px-3 py-1.5">
                        <TicketPercent size={13} className="text-[#F62440]" />
                        <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#F62440]">
                            Promotions
                        </span>
                    </div>

                    <h2 className="font-heading text-3xl font-extrabold tracking-tight text-[#171717] sm:text-[34px]">
                        Coupons
                    </h2>

                    <p className="mt-2 max-w-xl text-sm leading-6 text-[#686868]">
                        Create and manage discount coupons for your customers.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={refreshCoupons}
                        disabled={loading}
                        className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#EAE4DC] bg-white px-4 text-sm font-semibold text-[#171717] shadow-sm transition hover:border-[#F62440] hover:text-[#F62440] disabled:opacity-50"
                    >
                        <RefreshCw
                            size={16}
                            className={loading ? "animate-spin" : ""}
                        />
                        Refresh
                    </button>

                    <button
                        type="button"
                        onClick={openCreateModal}
                        className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#F62440] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#D91D36]"
                    >
                        <Plus size={17} />
                        Create Coupon
                    </button>
                </div>
            </section>

            {/* Coupon Directory */}
            <section className="overflow-hidden rounded-2xl border border-[#EAE4DC] bg-white">

                {/* Search and Filters */}
                <div className="border-b border-[#EAE4DC] p-5 sm:p-6">
                    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h3 className="font-heading text-lg font-bold text-[#171717]">
                                Coupon Directory
                            </h3>
                            <p className="mt-1.5 text-xs text-[#99918A]">
                                Manage discount codes, validity and usage limits.
                            </p>
                        </div>

                        <span className="rounded-full bg-[#F3EEE7] px-3 py-1.5 text-xs font-bold text-[#686868]">
                            {totalCount} coupons
                        </span>
                    </div>

                    <form
                        onSubmit={handleSearch}
                        className="mb-5 flex h-11 min-w-0 items-center gap-2 rounded-xl border border-[#EAE4DC] bg-[#FFFCF8] px-3 transition focus-within:border-[#F62440] focus-within:ring-2 focus-within:ring-[#F62440]/10"
                    >
                        <Search size={17} className="shrink-0 text-[#99918A]" />

                        <input
                            type="search"
                            value={searchInput}
                            onChange={(event) => setSearchInput(event.target.value)}
                            placeholder="Search coupon code..."
                            aria-label="Search coupons"
                            className="min-w-0 flex-1 bg-transparent text-sm text-[#171717] outline-none placeholder:text-[#A69A93]"
                        />

                        {searchInput && (
                            <button
                                type="button"
                                onClick={() => {
                                    setSearchInput("");
                                    setSearch("");
                                    setPage(1);
                                }}
                                aria-label="Clear search"
                                className="rounded-lg p-1 text-[#99918A] hover:bg-[#F3EEE7]"
                            >
                                <X size={15} />
                            </button>
                        )}

                        <button
                            type="submit"
                            className="rounded-lg bg-[#F62440] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#D91D36]"
                        >
                            Search
                        </button>
                    </form>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <SlidersHorizontal size={15} className="text-[#99918A]" />

                            <span className="text-xs font-bold uppercase tracking-wider text-[#686868]">
                                Status
                            </span>

                            {[
                                { value: "", label: "All Coupons" },
                                { value: "true", label: "Active" },
                                { value: "false", label: "Inactive" },
                            ].map((option) => (
                                <button
                                    key={option.value}
                                    type="button"
                                    onClick={() => {
                                        setStatusFilter(option.value);
                                        setPage(1);
                                    }}
                                    className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${statusFilter === option.value
                                        ? "bg-[#F62440] text-white"
                                        : "border border-[#EAE4DC] bg-white text-[#686868] hover:border-[#F62440] hover:text-[#F62440]"
                                        }`}
                                >
                                    {option.label}
                                </button>
                            ))}
                        </div>

                        <button
                            type="button"
                            onClick={resetFilters}
                            className="text-xs font-semibold text-[#F62440] hover:underline"
                        >
                            Reset filters
                        </button>
                    </div>
                </div>

                {/* Notice */}
                {notice && (
                    <div className="flex items-center justify-between gap-3 border-b border-green-100 bg-green-50 px-5 py-3 text-sm text-green-700">
                        <span>{notice}</span>
                        <button
                            type="button"
                            onClick={() => setNotice("")}
                            aria-label="Dismiss notice"
                        >
                            <X size={16} />
                        </button>
                    </div>
                )}

                {/* Error */}
                {error && (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-red-100 bg-red-50 px-5 py-4">
                        <p className="whitespace-pre-line text-sm text-red-700">
                            {error}
                        </p>
                        <button
                            type="button"
                            onClick={refreshCoupons}
                            className="text-sm font-semibold text-red-700 underline"
                        >
                            Retry
                        </button>
                    </div>
                )}

                {/* Coupons Table */}
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[1100px] border-collapse text-left">
                        <thead>
                            <tr className="bg-[#FAF8F4] text-[10px] font-bold uppercase tracking-[0.13em] text-[#99918A]">
                                <th className="px-6 py-4">Coupon</th>
                                <th className="px-6 py-4">Discount</th>
                                <th className="px-6 py-4">Minimum Order</th>
                                <th className="px-6 py-4">Validity</th>
                                <th className="px-6 py-4">Usage</th>
                                <th className="px-6 py-4">Status</th>
                                <th className="px-6 py-4 text-right">Actions</th>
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
                                            Loading coupons...
                                        </p>
                                    </td>
                                </tr>
                            ) : error ? (
                                <tr>
                                    <td colSpan={7} className="px-6 py-16 text-center text-sm text-[#686868]">
                                        Coupon data could not be loaded.
                                    </td>
                                </tr>
                            ) : coupons.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="px-6 py-20 text-center">
                                        <TicketPercent
                                            size={27}
                                            className="mx-auto text-[#99918A]"
                                        />
                                        <p className="mt-4 font-heading text-base font-bold text-[#171717]">
                                            No coupons found
                                        </p>
                                        <p className="mt-1 text-xs text-[#99918A]">
                                            Create a coupon or change your search and filters.
                                        </p>
                                    </td>
                                </tr>
                            ) : (
                                coupons.map((coupon) => (
                                    <tr
                                        key={coupon.id}
                                        className="transition-colors hover:bg-[#FFFCF8]"
                                    >
                                        <td className="px-6 py-4">
                                            <div className="flex items-center gap-3">
                                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFF0F1] text-[#F62440]">
                                                    <Tag size={18} />
                                                </div>

                                                <div>
                                                    <p className="text-sm font-bold text-[#171717]">
                                                        {coupon.code}
                                                    </p>
                                                    <p className="mt-1 text-xs text-[#99918A]">
                                                        Created {formatDate(coupon.created_at)}
                                                    </p>
                                                </div>
                                            </div>
                                        </td>

                                        <td className="px-6 py-4">
                                            <p className="text-sm font-bold text-[#171717]">
                                                {coupon.discount_type === "percentage"
                                                    ? `${coupon.discount_value}%`
                                                    : `₹${coupon.discount_value}`}
                                            </p>

                                            {coupon.discount_type === "percentage" &&
                                                coupon.maximum_discount_amount && (
                                                    <p className="mt-1 text-xs text-[#99918A]">
                                                        Max ₹{coupon.maximum_discount_amount}
                                                    </p>
                                                )}
                                        </td>

                                        <td className="px-6 py-4 text-sm text-[#686868]">
                                            {coupon.minimum_order_amount
                                                ? `₹${coupon.minimum_order_amount}`
                                                : "No minimum"}
                                        </td>

                                        <td className="px-6 py-4">
                                            <p className="text-xs font-medium text-[#171717]">
                                                {formatDate(coupon.start_at)}
                                            </p>
                                            <p className="mt-1 text-xs text-[#99918A]">
                                                to {formatDate(coupon.expires_at)}
                                            </p>
                                        </td>

                                        <td className="px-6 py-4">
                                            <p className="text-sm font-semibold text-[#171717]">
                                                {coupon.usage_count ?? 0}
                                                <span className="font-normal text-[#99918A]">
                                                    {" / "}
                                                    {coupon.usage_limit ?? "∞"}
                                                </span>
                                            </p>
                                        </td>

                                        <td className="px-6 py-4">
                                            <StatusBadge
                                                active={coupon.is_active}
                                                deleted={coupon.is_deleted}
                                            />
                                        </td>

                                        <td className="px-6 py-4">
                                            <div className="flex items-center justify-end gap-2">
                                                {!coupon.is_deleted && (
                                                    <>
                                                        <button
                                                            type="button"
                                                            onClick={() => openEditModal(coupon)}
                                                            title="Edit coupon"
                                                            className="rounded-lg border border-[#EAE4DC] p-2.5 text-[#686868] transition hover:border-[#F62440] hover:bg-[#FFF0F1] hover:text-[#F62440]"
                                                        >
                                                            <Pencil size={15} />
                                                        </button>

                                                        <button
                                                            type="button"
                                                            onClick={() => handleToggleStatus(coupon)}
                                                            disabled={actionId !== null}
                                                            title={coupon.is_active ? "Deactivate coupon" : "Activate coupon"}
                                                            className={`rounded-lg border p-2.5 transition disabled:opacity-40 ${coupon.is_active
                                                                ? "border-[#EAE4DC] text-[#D97706] hover:bg-[#FFF5E5]"
                                                                : "border-[#EAE4DC] text-[#27804A] hover:bg-[#EAF5EE]"
                                                                }`}
                                                        >
                                                            {actionId === coupon.id ? (
                                                                <LoaderCircle size={15} className="animate-spin" />
                                                            ) : coupon.is_active ? (
                                                                <XCircle size={15} />
                                                            ) : (
                                                                <CheckCircle2 size={15} />
                                                            )}
                                                        </button>

                                                        <button
                                                            type="button"
                                                            onClick={() => handleArchive(coupon)}
                                                            disabled={actionId !== null}
                                                            title="Archive coupon"
                                                            className="rounded-lg border border-[#EAE4DC] p-2.5 text-[#D94B5B] transition hover:bg-[#FFF0F1] disabled:opacity-40"
                                                        >
                                                            <Archive size={15} />
                                                        </button>
                                                    </>
                                                )}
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
                        of{" "}
                        <span className="font-bold text-[#171717]">
                            {totalCount}
                        </span>{" "}
                        coupons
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

            {/* Create / Edit Coupon Modal */}
            {modalOpen && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-3 backdrop-blur-[2px] sm:p-5"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            closeModal();
                        }
                    }}
                >
                    <div className="my-auto w-full max-w-2xl overflow-hidden rounded-2xl border border-[#EAE4DC] bg-white shadow-2xl">

                        {/* Modal Header */}
                        <div className="flex items-center justify-between border-b border-[#EAE4DC] px-5 py-4 sm:px-6">
                            <div>
                                <div className="mb-1.5 inline-flex items-center gap-2 rounded-full bg-[#FFF0F1] px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#F62440]">
                                    <TicketPercent size={12} />
                                    Coupon Management
                                </div>

                                <h3 className="font-heading text-xl font-bold text-[#171717]">
                                    {editingCoupon ? "Edit Coupon" : "Create Coupon"}
                                </h3>

                                <p className="mt-0.5 text-xs text-[#99918A]">
                                    Configure the discount and coupon validity.
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={closeModal}
                                disabled={saving}
                                aria-label="Close modal"
                                className="rounded-lg p-2 text-[#99918A] transition hover:bg-[#F3EEE7] hover:text-[#171717] disabled:opacity-40"
                            >
                                <X size={19} />
                            </button>
                        </div>

                        <form onSubmit={handleSubmit} className="space-y-5 p-5 sm:p-6">

                            {/* Coupon Code */}
                            <div>
                                <label className="mb-2 block text-xs font-bold text-[#686868]">
                                    Coupon Code
                                </label>

                                <input
                                    type="text"
                                    required
                                    maxLength={50}
                                    value={form.code}
                                    onChange={(event) =>
                                        updateField("code", event.target.value.toUpperCase())
                                    }
                                    placeholder="e.g. WELCOME10"
                                    className="h-11 w-full rounded-xl border border-[#EAE4DC] bg-white px-4 text-sm font-semibold uppercase tracking-wider text-[#171717] outline-none transition focus:border-[#F62440] focus:ring-2 focus:ring-[#F62440]/10"
                                />
                            </div>

                            {/* Discount Type and Value */}
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                    <label className="mb-2 block text-xs font-bold text-[#686868]">
                                        Discount Type
                                    </label>

                                    <select
                                        value={form.discount_type}
                                        onChange={(event) =>
                                            updateField("discount_type", event.target.value)
                                        }
                                        className="h-11 w-full rounded-xl border border-[#EAE4DC] bg-white px-4 text-sm text-[#171717] outline-none focus:border-[#F62440]"
                                    >
                                        <option value="percentage">Percentage (%)</option>
                                        <option value="fixed">Fixed Amount (₹)</option>
                                    </select>
                                </div>

                                <div>
                                    <label className="mb-2 block text-xs font-bold text-[#686868]">
                                        Discount Value
                                    </label>

                                    <input
                                        type="number"
                                        required
                                        min="0.01"
                                        max={form.discount_type === "percentage" ? "100" : undefined}
                                        step="0.01"
                                        value={form.discount_value}
                                        onChange={(event) =>
                                            updateField("discount_value", event.target.value)
                                        }
                                        placeholder={
                                            form.discount_type === "percentage" ? "10" : "200"
                                        }
                                        className="h-11 w-full rounded-xl border border-[#EAE4DC] bg-white px-4 text-sm text-[#171717] outline-none focus:border-[#F62440]"
                                    />
                                </div>
                            </div>

                            {/* Minimum and Maximum */}
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                    <label className="mb-2 block text-xs font-bold text-[#686868]">
                                        Minimum Order Amount (₹)
                                    </label>

                                    <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={form.minimum_order_amount}
                                        onChange={(event) =>
                                            updateField("minimum_order_amount", event.target.value)
                                        }
                                        placeholder="Optional"
                                        className="h-11 w-full rounded-xl border border-[#EAE4DC] bg-white px-4 text-sm text-[#171717] outline-none focus:border-[#F62440]"
                                    />
                                </div>

                                {form.discount_type === "percentage" && (
                                    <div>
                                        <label className="mb-2 block text-xs font-bold text-[#686868]">
                                            Maximum Discount (₹)
                                        </label>

                                        <input
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            value={form.maximum_discount_amount}
                                            onChange={(event) =>
                                                updateField("maximum_discount_amount", event.target.value)
                                            }
                                            placeholder="Optional"
                                            className="h-11 w-full rounded-xl border border-[#EAE4DC] bg-white px-4 text-sm text-[#171717] outline-none focus:border-[#F62440]"
                                        />
                                    </div>
                                )}
                            </div>

                            {/* Validity */}
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                    <label className="mb-2 flex items-center gap-2 text-xs font-bold text-[#686868]">
                                        <CalendarDays size={14} />
                                        Start Date & Time
                                    </label>

                                    <input
                                        type="datetime-local"
                                        required
                                        value={form.start_at}
                                        onChange={(event) =>
                                            updateField("start_at", event.target.value)
                                        }
                                        className="h-11 w-full min-w-0 rounded-xl border border-[#EAE4DC] bg-white px-3 text-sm text-[#171717] outline-none focus:border-[#F62440]"
                                    />
                                </div>

                                <div>
                                    <label className="mb-2 flex items-center gap-2 text-xs font-bold text-[#686868]">
                                        <CalendarDays size={14} />
                                        Expiry Date & Time
                                    </label>

                                    <input
                                        type="datetime-local"
                                        required
                                        value={form.expires_at}
                                        onChange={(event) =>
                                            updateField("expires_at", event.target.value)
                                        }
                                        className="h-11 w-full min-w-0 rounded-xl border border-[#EAE4DC] bg-white px-3 text-sm text-[#171717] outline-none focus:border-[#F62440]"
                                    />
                                </div>
                            </div>

                            {/* Usage Limit */}
                            <div>
                                <label className="mb-2 block text-xs font-bold text-[#686868]">
                                    Total Usage Limit
                                </label>

                                <input
                                    type="number"
                                    min="1"
                                    step="1"
                                    value={form.usage_limit}
                                    onChange={(event) =>
                                        updateField("usage_limit", event.target.value)
                                    }
                                    placeholder="Leave empty for unlimited usage"
                                    className="h-11 w-full rounded-xl border border-[#EAE4DC] bg-white px-4 text-sm text-[#171717] outline-none focus:border-[#F62440]"
                                />
                            </div>

                            {/* Status */}
                            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-[#EAE4DC] bg-[#FFFCF8] p-4">
                                <div>
                                    <p className="text-sm font-semibold text-[#171717]">
                                        Activate Coupon
                                    </p>
                                    <p className="mt-1 text-xs text-[#99918A]">
                                        Allow customers to use this coupon when it is valid.
                                    </p>
                                </div>

                                <input
                                    type="checkbox"
                                    checked={form.is_active}
                                    onChange={(event) =>
                                        updateField("is_active", event.target.checked)
                                    }
                                    className="h-5 w-5 shrink-0 accent-[#F62440]"
                                />
                            </label>

                            {/* Error */}
                            {formError && (
                                <div className="whitespace-pre-line rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-xs leading-5 text-red-700">
                                    {formError}
                                </div>
                            )}

                            {/* Footer */}
                            <div className="flex flex-wrap justify-end gap-3 border-t border-[#EAE4DC] pt-4">
                                <button
                                    type="button"
                                    onClick={closeModal}
                                    disabled={saving}
                                    className="rounded-xl border border-[#EAE4DC] px-5 py-2.5 text-sm font-semibold text-[#686868] transition hover:bg-[#F3EEE7] disabled:opacity-50"
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    disabled={saving}
                                    className="inline-flex items-center gap-2 rounded-xl bg-[#F62440] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#D91D36] disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                    {saving && (
                                        <LoaderCircle size={16} className="animate-spin" />
                                    )}
                                    {saving
                                        ? "Saving..."
                                        : editingCoupon
                                            ? "Save Changes"
                                            : "Create Coupon"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}

export default AdminCouponsPage;
