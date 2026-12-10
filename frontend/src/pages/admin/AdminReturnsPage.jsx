import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Eye,
  LoaderCircle,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  Search,
  Wallet,
  X,
  XCircle,
} from "lucide-react";

import {
  approveReturn,
  getAdminReturnDetail,
  getAdminReturns,
  inspectReturn,
  receiveReturn,
  refundReturn,
  rejectReturn,
} from "../../services/returnService";

const STATUS_OPTIONS = [
  { value: "", label: "All Return Statuses" },
  { value: "requested", label: "Requested" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "cancelled", label: "Cancelled" },
  { value: "received", label: "Received" },
  { value: "refunded", label: "Refunded" },
];

const INSPECTION_OPTIONS = [
  { value: "", label: "All Inspections" },
  { value: "pending", label: "Pending" },
  { value: "restockable", label: "Restockable" },
  { value: "non_restockable", label: "Non-Restockable" },
];

const REASON_OPTIONS = [
  { value: "", label: "All Reasons" },
  { value: "size_fit", label: "Size / Fit Issue" },
  { value: "wrong_item", label: "Wrong Item Received" },
  { value: "damaged_defective", label: "Damaged / Defective" },
  { value: "other", label: "Other" },
];

const PAGE_SIZE_OPTIONS = [10, 20, 50];

const RETURN_STATUS_STYLES = {
  requested: "bg-[#FFF7E8] text-[#B7791F]",
  approved: "bg-[#EAF2FF] text-[#2563EB]",
  rejected: "bg-[#FFF0F1] text-[#D94B5B]",
  cancelled: "bg-[#F3EEE7] text-[#686868]",
  received: "bg-[#F3E8FF] text-[#7C3AED]",
  refunded: "bg-[#EAF5EE] text-[#27804A]",
};

const INSPECTION_STATUS_STYLES = {
  pending: "bg-[#FFF7E8] text-[#B7791F]",
  restockable: "bg-[#EAF5EE] text-[#27804A]",
  non_restockable: "bg-[#FFF0F1] text-[#D94B5B]",
};

const REASON_LABELS = {
  size_fit: "Size / Fit",
  wrong_item: "Wrong Item",
  damaged_defective: "Damaged / Defective",
  other: "Other",
};

function formatCurrency(value) {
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

function formatDateTime(value) {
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

function getErrorMessage(error) {
  const data = error?.response?.data;
  if (!data) return "Something went wrong. Please try again.";
  if (typeof data.detail === "string") return data.detail;
  if (Array.isArray(data)) return data.join(" ");
  return Object.entries(data)
    .map(([field, messages]) => {
      const msg = Array.isArray(messages)
        ? messages.join(" ")
        : String(messages);
      return field === "detail" || field === "non_field_errors"
        ? msg
        : `${field}: ${msg}`;
    })
    .join(" ");
}

function AdminReturnsPage() {
  const [searchInput, setSearchInput] = useState("");
  const [startDateInput, setStartDateInput] = useState("");
  const [endDateInput, setEndDateInput] = useState("");

  const [queryState, setQueryState] = useState({
    search: "",
    status: "",
    inspectionStatus: "",
    reasonCategory: "",
    startDate: "",
    endDate: "",
    page: 1,
    pageSize: 10,
    reloadToken: 0,
  });

  const [returnsList, setReturnsList] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrevious, setHasPrevious] = useState(false);

  const [summary, setSummary] = useState({
    total: 0,
    requested: 0,
    approved: 0,
    rejected: 0,
    received: 0,
    refunded: 0,
  });
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState({ type: "", message: "" });

  const [detailReturn, setDetailReturn] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Action modal state: { type: 'approve'|'reject'|'receive'|'inspect'|'refund', item }
  const [activeAction, setActiveAction] = useState(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [inspectionStatus, setInspectionStatus] = useState("restockable");
  const [inspectionNotes, setInspectionNotes] = useState("");
  const [actionError, setActionError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const requestIdRef = useRef(0);
  const summaryRequestIdRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const currentSummaryRequestId = ++summaryRequestIdRef.current;

    async function loadReturnSummary() {
      try {
        setSummaryLoading(true);
        setSummaryError("");
        const [
          allRes,
          requestedRes,
          approvedRes,
          rejectedRes,
          receivedRes,
          refundedRes,
        ] = await Promise.all([
          getAdminReturns({ page: 1, pageSize: 1 }),
          getAdminReturns({ status: "requested", page: 1, pageSize: 1 }),
          getAdminReturns({ status: "approved", page: 1, pageSize: 1 }),
          getAdminReturns({ status: "rejected", page: 1, pageSize: 1 }),
          getAdminReturns({ status: "received", page: 1, pageSize: 1 }),
          getAdminReturns({ status: "refunded", page: 1, pageSize: 1 }),
        ]);

        if (
          cancelled ||
          currentSummaryRequestId !== summaryRequestIdRef.current
        ) {
          return;
        }

        setSummary({
          total: Number(allRes?.count || 0),
          requested: Number(requestedRes?.count || 0),
          approved: Number(approvedRes?.count || 0),
          rejected: Number(rejectedRes?.count || 0),
          received: Number(receivedRes?.count || 0),
          refunded: Number(refundedRes?.count || 0),
        });
      } catch (err) {
        if (
          cancelled ||
          currentSummaryRequestId !== summaryRequestIdRef.current
        ) {
          return;
        }
        setSummaryError(getErrorMessage(err));
      } finally {
        if (
          !cancelled &&
          currentSummaryRequestId === summaryRequestIdRef.current
        ) {
          setSummaryLoading(false);
        }
      }
    }

    loadReturnSummary();

    return () => {
      cancelled = true;
    };
  }, [queryState.reloadToken]);

  useEffect(() => {
    let cancelled = false;
    const currentRequestId = ++requestIdRef.current;

    async function loadReturns() {
      try {
        const data = await getAdminReturns({
          search: queryState.search,
          status: queryState.status,
          inspectionStatus: queryState.inspectionStatus,
          reasonCategory: queryState.reasonCategory,
          startDate: queryState.startDate,
          endDate: queryState.endDate,
          page: queryState.page,
          pageSize: queryState.pageSize,
        });

        if (cancelled || currentRequestId !== requestIdRef.current) return;

        setReturnsList(Array.isArray(data?.results) ? data.results : []);
        setTotalCount(Number(data?.count || 0));
        setHasNext(Boolean(data?.next));
        setHasPrevious(Boolean(data?.previous));
        setError("");
      } catch (err) {
        if (cancelled || currentRequestId !== requestIdRef.current) return;
        setError(getErrorMessage(err));
      } finally {
        if (!cancelled && currentRequestId === requestIdRef.current) {
          setLoading(false);
        }
      }
    }

    loadReturns();

    return () => {
      cancelled = true;
    };
  }, [queryState]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (startDateInput && endDateInput && startDateInput > endDateInput) {
      setFeedback({
        type: "error",
        message: "Start date cannot be after end date.",
      });
      return;
    }
    setFeedback({ type: "", message: "" });
    setLoading(true);
    setQueryState((prev) => ({
      ...prev,
      search: searchInput.trim(),
      startDate: startDateInput,
      endDate: endDateInput,
      page: 1,
    }));
  };

  const handleClearFilters = () => {
    setSearchInput("");
    setStartDateInput("");
    setEndDateInput("");
    setFeedback({ type: "", message: "" });
    setLoading(true);
    setQueryState((prev) => ({
      ...prev,
      search: "",
      status: "",
      inspectionStatus: "",
      reasonCategory: "",
      startDate: "",
      endDate: "",
      page: 1,
    }));
  };

  const handleSelectFilter = (field, value) => {
    setFeedback({ type: "", message: "" });
    setLoading(true);
    setQueryState((prev) => ({
      ...prev,
      [field]: value,
      page: 1,
    }));
  };

  const handleRefresh = () => {
    setLoading(true);
    setQueryState((prev) => ({
      ...prev,
      reloadToken: prev.reloadToken + 1,
    }));
  };

  const handlePageChange = (newPage) => {
    setLoading(true);
    setQueryState((prev) => ({
      ...prev,
      page: newPage,
    }));
  };

  const openDetailModal = async (item) => {
    setDetailReturn(item);
    setDetailLoading(true);
    try {
      const fresh = await getAdminReturnDetail(item.id);
      setDetailReturn(fresh);
    } catch {
      // Keep row snapshot if detail refresh fails
    } finally {
      setDetailLoading(false);
    }
  };

  const openActionModal = (type, item) => {
    setActionError("");
    setRejectionReason("");
    setInspectionStatus("restockable");
    setInspectionNotes("");
    setActiveAction({ type, item });
  };

  const closeActionModal = () => {
    if (submitting) return;
    setActiveAction(null);
    setActionError("");
  };

  const handleConfirmAction = async (e) => {
    if (e) e.preventDefault();
    if (!activeAction || submitting) return;

    const { type, item } = activeAction;

    if (type === "reject" && !rejectionReason.trim()) {
      setActionError("Please enter a rejection reason.");
      return;
    }
    if (type === "inspect" && !inspectionNotes.trim()) {
      setActionError("Please enter physical inspection notes.");
      return;
    }

    try {
      setSubmitting(true);
      setActionError("");

      let updated;
      let successMsg = "";

      if (type === "approve") {
        updated = await approveReturn(item.id);
        successMsg = `Return #${item.id} approved.`;
      } else if (type === "reject") {
        updated = await rejectReturn(item.id, rejectionReason.trim());
        successMsg = `Return #${item.id} rejected.`;
      } else if (type === "receive") {
        updated = await receiveReturn(item.id);
        successMsg = `Return #${item.id} marked as received.`;
      } else if (type === "inspect") {
        updated = await inspectReturn(
          item.id,
          inspectionStatus,
          inspectionNotes.trim()
        );
        successMsg = `Return #${item.id} inspection recorded (${inspectionStatus.replace("_", " ")}).`;
      } else if (type === "refund") {
        updated = await refundReturn(item.id);
        successMsg =
          Number(item.refund_amount || 0) <= 0
            ? `Return #${item.id} completed (no wallet credit issued).`
            : `Return #${item.id} refunded to Sneaks Wallet.`;
      }

      if (detailReturn && detailReturn.id === item.id && updated) {
        setDetailReturn(updated);
      }

      setActiveAction(null);
      setFeedback({ type: "success", message: successMsg });
      setLoading(true);
      setQueryState((prev) => ({
        ...prev,
        reloadToken: prev.reloadToken + 1,
      }));
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const startIndex =
    totalCount === 0 ? 0 : (queryState.page - 1) * queryState.pageSize + 1;
  const endIndex = Math.min(queryState.page * queryState.pageSize, totalCount);

  const summaryCards = [
    {
      key: "",
      label: "Total Requests",
      count: summary.total,
      subtitle: "All return requests",
      icon: RotateCcw,
      borderClass:
        queryState.status === ""
          ? "border-[#F62440] ring-1 ring-[#F62440]/20"
          : "border-[#EAE4DC] hover:border-[#F62440]",
      iconClass: "bg-[#FFF0F1] text-[#F62440]",
      labelClass: "text-[#686868]",
    },
    {
      key: "requested",
      label: "Pending Requests",
      count: summary.requested,
      subtitle: "Awaiting review",
      icon: Clock,
      borderClass:
        queryState.status === "requested"
          ? "border-[#B7791F] ring-1 ring-[#B7791F]/25"
          : "border-[#F5D0A9] hover:border-[#B7791F]",
      iconClass: "bg-[#FFF7E8] text-[#B7791F]",
      labelClass: "text-[#B7791F]",
    },
    {
      key: "approved",
      label: "Approved",
      count: summary.approved,
      subtitle: "Awaiting receipt",
      icon: CheckCircle2,
      borderClass:
        queryState.status === "approved"
          ? "border-[#2563EB] ring-1 ring-[#2563EB]/25"
          : "border-[#EAE4DC] hover:border-[#2563EB]",
      iconClass: "bg-[#EAF2FF] text-[#2563EB]",
      labelClass: "text-[#686868]",
    },
    {
      key: "rejected",
      label: "Rejected",
      count: summary.rejected,
      subtitle: "Declined requests",
      icon: XCircle,
      borderClass:
        queryState.status === "rejected"
          ? "border-[#D94B5B] ring-1 ring-[#D94B5B]/25"
          : "border-[#EAE4DC] hover:border-[#D94B5B]",
      iconClass: "bg-[#FFF0F1] text-[#D94B5B]",
      labelClass: "text-[#686868]",
    },
    {
      key: "received",
      label: "Received",
      count: summary.received,
      subtitle: "Awaiting inspection",
      icon: PackageCheck,
      borderClass:
        queryState.status === "received"
          ? "border-[#7C3AED] ring-1 ring-[#7C3AED]/25"
          : "border-[#EAE4DC] hover:border-[#7C3AED]",
      iconClass: "bg-[#F3E8FF] text-[#7C3AED]",
      labelClass: "text-[#686868]",
    },
    {
      key: "refunded",
      label: "Refunded",
      count: summary.refunded,
      subtitle: "Credited to wallet",
      icon: Wallet,
      borderClass:
        queryState.status === "refunded"
          ? "border-[#27804A] ring-1 ring-[#27804A]/25"
          : "border-[#EAE4DC] hover:border-[#27804A]",
      iconClass: "bg-[#EAF5EE] text-[#27804A]",
      labelClass: "text-[#686868]",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold text-[#171717]">
            Returns
          </h1>
          <p className="mt-1 text-sm text-[#686868]">
            Manage customer return requests, physical inspections, and Sneaks
            Wallet refunds ({totalCount} total).
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={loading}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[#EAE4DC] bg-white px-4 text-sm font-semibold text-[#171717] transition hover:bg-[#FFFAF3] disabled:opacity-50"
        >
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback.message && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "error"
              ? "border-red-200 bg-red-50 text-red-700"
              : "border-emerald-200 bg-emerald-50 text-emerald-700"
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback({ type: "", message: "" })}
            aria-label="Dismiss message"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Summary Cards */}
      <section aria-label="Return summary" className="space-y-2">
        {summaryError && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
            Unable to refresh summary counts: {summaryError}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
          {summaryCards.map((card) => {
            const Icon = card.icon;
            const isSelected = queryState.status === card.key;
            return (
              <button
                key={card.key || "all"}
                type="button"
                onClick={() => handleSelectFilter("status", card.key)}
                aria-pressed={isSelected}
                className={`w-full rounded-2xl border bg-white p-4 text-left shadow-sm transition ${card.borderClass}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p
                      className={`text-[11px] font-semibold uppercase tracking-wide ${card.labelClass}`}
                    >
                      {card.label}
                    </p>
                    <p className="mt-1.5 font-heading text-2xl font-extrabold text-[#171717]">
                      {summaryLoading ? "—" : card.count}
                    </p>
                    <p className="mt-1 text-xs text-[#686868]">
                      {card.subtitle}
                    </p>
                  </div>
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${card.iconClass}`}
                  >
                    <Icon size={17} />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Search & Filter Controls */}
      <form
        onSubmit={handleSearchSubmit}
        className="rounded-xl border border-[#EAE4DC] bg-white p-4 space-y-4"
      >
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div className="relative lg:col-span-2">
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#686868]"
            />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search return ID, order #, customer, or product..."
              aria-label="Search returns"
              className="h-10 w-full rounded-lg border border-[#EAE4DC] bg-[#FFFAF3] pl-9 pr-3 text-sm text-[#171717] placeholder:text-[#686868] focus:border-[#F62440] focus:outline-none"
            />
          </div>

          <select
            value={queryState.status}
            onChange={(e) => handleSelectFilter("status", e.target.value)}
            aria-label="Filter by return status"
            className="h-10 rounded-lg border border-[#EAE4DC] bg-[#FFFAF3] px-3 text-sm text-[#171717] focus:border-[#F62440] focus:outline-none"
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            value={queryState.inspectionStatus}
            onChange={(e) =>
              handleSelectFilter("inspectionStatus", e.target.value)
            }
            aria-label="Filter by inspection status"
            className="h-10 rounded-lg border border-[#EAE4DC] bg-[#FFFAF3] px-3 text-sm text-[#171717] focus:border-[#F62440] focus:outline-none"
          >
            {INSPECTION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="grid flex-1 gap-3 sm:grid-cols-3">
            <select
              value={queryState.reasonCategory}
              onChange={(e) =>
                handleSelectFilter("reasonCategory", e.target.value)
              }
              aria-label="Filter by reason category"
              className="h-10 rounded-lg border border-[#EAE4DC] bg-[#FFFAF3] px-3 text-sm text-[#171717] focus:border-[#F62440] focus:outline-none"
            >
              {REASON_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={startDateInput}
              onChange={(e) => setStartDateInput(e.target.value)}
              aria-label="Start date"
              className="h-10 rounded-lg border border-[#EAE4DC] bg-[#FFFAF3] px-3 text-sm text-[#171717] focus:border-[#F62440] focus:outline-none"
            />

            <input
              type="date"
              value={endDateInput}
              onChange={(e) => setEndDateInput(e.target.value)}
              aria-label="End date"
              className="h-10 rounded-lg border border-[#EAE4DC] bg-[#FFFAF3] px-3 text-sm text-[#171717] focus:border-[#F62440] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={queryState.pageSize}
              onChange={(e) =>
                handleSelectFilter("pageSize", Number(e.target.value))
              }
              aria-label="Rows per page"
              className="h-10 rounded-lg border border-[#EAE4DC] bg-[#FFFAF3] px-3 text-sm text-[#171717] focus:border-[#F62440] focus:outline-none"
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size} / page
                </option>
              ))}
            </select>

            <button
              type="submit"
              className="h-10 whitespace-nowrap rounded-lg bg-[#F62440] px-4 text-sm font-semibold text-white transition hover:bg-[#d91d36]"
            >
              Apply
            </button>

            <button
              type="button"
              onClick={handleClearFilters}
              className="h-10 whitespace-nowrap rounded-lg border border-[#EAE4DC] bg-white px-4 text-sm font-semibold text-[#686868] transition hover:text-[#171717]"
            >
              Clear
            </button>
          </div>
        </div>
      </form>

      {/* Main Content */}
      <div className="overflow-hidden rounded-xl border border-[#EAE4DC] bg-white">
        {loading && returnsList.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-[#686868]">
            <LoaderCircle size={18} className="animate-spin text-[#F62440]" />
            Loading return requests...
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
            <AlertTriangle size={28} className="text-[#F62440]" />
            <p className="text-sm font-medium text-[#171717]">{error}</p>
            <button
              type="button"
              onClick={handleRefresh}
              className="rounded-lg bg-[#F62440] px-4 py-2 text-sm font-semibold text-white hover:bg-[#d91d36]"
            >
              Retry
            </button>
          </div>
        ) : returnsList.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
            <RotateCcw size={28} className="text-[#686868]" />
            <p className="font-heading text-base font-bold text-[#171717]">
              No return requests found
            </p>
            <p className="text-sm text-[#686868]">
              Try adjusting your search or filter criteria.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="border-b border-[#EAE4DC] bg-[#FFFAF3] text-xs font-semibold uppercase tracking-wider text-[#686868]">
                <tr>
                  <th className="px-4 py-3.5">Return</th>
                  <th className="px-4 py-3.5">Order</th>
                  <th className="px-4 py-3.5">Customer</th>
                  <th className="px-4 py-3.5">Product</th>
                  <th className="px-4 py-3.5">Qty</th>
                  <th className="px-4 py-3.5">Reason</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5">Inspection</th>
                  <th className="px-4 py-3.5">Refund</th>
                  <th className="px-4 py-3.5">Requested</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE4DC]">
                {returnsList.map((item) => {
                  const canApproveOrReject = item.status === "requested";
                  const canReceive = item.status === "approved";
                  const canInspect =
                    item.status === "received" &&
                    item.inspection_status === "pending";
                  const canRefund =
                    item.status === "received" &&
                    (item.inspection_status === "restockable" ||
                      item.inspection_status === "non_restockable");

                  return (
                    <tr
                      key={item.id}
                      className="transition hover:bg-[#FFFAF3]/70"
                    >
                      <td className="px-4 py-3.5 font-semibold text-[#171717]">
                        #{item.id}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          title={item.order_number}
                          className="inline-block max-w-[130px] truncate font-medium text-[#171717]"
                        >
                          {item.order_number}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-[#171717]">
                          {item.customer_name}
                        </div>
                        <div className="text-xs text-[#686868]">
                          {item.customer_email}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="max-w-[180px] truncate font-medium text-[#171717]">
                          {item.product_name}
                        </div>
                        <div className="text-xs text-[#686868]">
                          {item.size} / {item.color}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-medium text-[#171717]">
                        {item.quantity}
                      </td>
                      <td className="px-4 py-3.5 text-[#686868]">
                        {REASON_LABELS[item.reason_category] ||
                          item.reason_category}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                            RETURN_STATUS_STYLES[item.status] ||
                            "bg-[#F3EEE7] text-[#171717]"
                          }`}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                            INSPECTION_STATUS_STYLES[item.inspection_status] ||
                            "bg-[#F3EEE7] text-[#171717]"
                          }`}
                        >
                          {item.inspection_status?.replace("_", " ")}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-semibold text-[#171717]">
                        {formatCurrency(item.refund_amount)}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#686868]">
                        {formatDate(item.created_at)}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDetailModal(item)}
                            title="View Return Details"
                            className="rounded-lg border border-[#EAE4DC] p-2 text-[#171717] transition hover:bg-[#FFFAF3]"
                          >
                            <Eye size={15} />
                          </button>

                          {canApproveOrReject && (
                            <>
                              <button
                                type="button"
                                onClick={() => openActionModal("approve", item)}
                                title="Approve Return"
                                className="rounded-lg bg-emerald-50 p-2 text-emerald-700 transition hover:bg-emerald-100"
                              >
                                <CheckCircle2 size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() => openActionModal("reject", item)}
                                title="Reject Return"
                                className="rounded-lg bg-red-50 p-2 text-red-700 transition hover:bg-red-100"
                              >
                                <XCircle size={15} />
                              </button>
                            </>
                          )}

                          {canReceive && (
                            <button
                              type="button"
                              onClick={() => openActionModal("receive", item)}
                              title="Mark as Received"
                              className="rounded-lg bg-purple-50 p-2 text-purple-700 transition hover:bg-purple-100"
                            >
                              <PackageCheck size={15} />
                            </button>
                          )}

                          {canInspect && (
                            <button
                              type="button"
                              onClick={() => openActionModal("inspect", item)}
                              title="Inspect Return"
                              className="rounded-lg bg-blue-50 p-2 text-blue-700 transition hover:bg-blue-100"
                            >
                              <ClipboardCheck size={15} />
                            </button>
                          )}

                          {canRefund && (
                            <button
                              type="button"
                              onClick={() => openActionModal("refund", item)}
                              title="Refund to Sneaks Wallet"
                              className="rounded-lg bg-[#FFF0F1] p-2 text-[#F62440] transition hover:bg-[#F62440] hover:text-white"
                            >
                              <Wallet size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {totalCount > 0 && (
          <div className="flex flex-col gap-3 border-t border-[#EAE4DC] bg-[#FFFAF3] px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[#686868]">
              Showing <span className="font-semibold text-[#171717]">{startIndex}</span>
              –<span className="font-semibold text-[#171717]">{endIndex}</span> of{" "}
              <span className="font-semibold text-[#171717]">{totalCount}</span>{" "}
              returns
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!hasPrevious || loading}
                onClick={() => handlePageChange(queryState.page - 1)}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#EAE4DC] bg-white px-3 text-sm font-semibold text-[#171717] transition hover:bg-[#FFFAF3] disabled:opacity-40"
              >
                <ChevronLeft size={15} />
                Previous
              </button>
              <span className="px-2 text-xs font-semibold text-[#686868]">
                Page {queryState.page}
              </span>
              <button
                type="button"
                disabled={!hasNext || loading}
                onClick={() => handlePageChange(queryState.page + 1)}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#EAE4DC] bg-white px-3 text-sm font-semibold text-[#171717] transition hover:bg-[#FFFAF3] disabled:opacity-40"
              >
                Next
                <ChevronRight size={15} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Return Detail Modal */}
      {detailReturn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#EAE4DC] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#EAE4DC] pb-4">
              <div>
                <h2 className="font-heading text-xl font-bold text-[#171717]">
                  Return Request #{detailReturn.id}
                </h2>
                <p className="mt-1 text-xs text-[#686868]">
                  Order {detailReturn.order_number} • Requested{" "}
                  {formatDateTime(detailReturn.created_at)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailReturn(null)}
                aria-label="Close detail modal"
                className="rounded-lg p-1.5 text-[#686868] hover:bg-[#FFFAF3] hover:text-[#171717]"
              >
                <X size={18} />
              </button>
            </div>

            {detailLoading && (
              <div className="mt-3 flex items-center gap-2 text-xs text-[#686868]">
                <LoaderCircle size={14} className="animate-spin" />
                Refreshing latest details...
              </div>
            )}

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-[#EAE4DC] bg-[#FFFAF3] p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#686868]">
                  Customer
                </p>
                <p className="mt-1.5 font-semibold text-[#171717]">
                  {detailReturn.customer_name}
                </p>
                <p className="text-xs text-[#686868]">
                  @{detailReturn.customer_username} • {detailReturn.customer_email}
                </p>
              </div>

              <div className="rounded-xl border border-[#EAE4DC] bg-[#FFFAF3] p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#686868]">
                  Order & Payment
                </p>
                <p className="mt-1.5 text-sm font-semibold text-[#171717]">
                  {detailReturn.order_number}
                </p>
                <p className="text-xs capitalize text-[#686868]">
                  Method: {detailReturn.payment_method} • Status:{" "}
                  {detailReturn.payment_status}
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-[#EAE4DC] p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#686868]">
                Returned Product
              </p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#171717]">
                    {detailReturn.product_name}
                  </p>
                  <p className="text-xs text-[#686868]">
                    SKU: {detailReturn.product_sku || "—"} • Size:{" "}
                    {detailReturn.size} • Color: {detailReturn.color}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold text-[#171717]">
                    Qty: {detailReturn.quantity} of {detailReturn.ordered_quantity}
                  </p>
                  <p className="text-sm font-bold text-[#F62440]">
                    Refund: {formatCurrency(detailReturn.refund_amount)}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-4 space-y-3 rounded-xl border border-[#EAE4DC] p-4 text-sm">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-[#686868]">Return Status:</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                    RETURN_STATUS_STYLES[detailReturn.status] ||
                    "bg-[#F3EEE7] text-[#171717]"
                  }`}
                >
                  {detailReturn.status}
                </span>
                <span className="text-[#686868]">Inspection:</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                    INSPECTION_STATUS_STYLES[detailReturn.inspection_status] ||
                    "bg-[#F3EEE7] text-[#171717]"
                  }`}
                >
                  {detailReturn.inspection_status?.replace("_", " ")}
                </span>
                <span className="text-xs text-[#686868]">
                  Stock Restored: {detailReturn.stock_restored ? "Yes" : "No"}
                </span>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#686868]">
                  Customer Reason (
                  {REASON_LABELS[detailReturn.reason_category] ||
                    detailReturn.reason_category}
                  )
                </p>
                <p className="mt-1 text-[#171717]">{detailReturn.reason}</p>
              </div>

              {detailReturn.inspection_notes && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#686868]">
                    {detailReturn.status === "rejected"
                      ? "Rejection Reason"
                      : "Inspection Notes"}
                  </p>
                  <p className="mt-1 text-[#171717]">
                    {detailReturn.inspection_notes}
                  </p>
                </div>
              )}

              <div className="grid gap-2 border-t border-[#EAE4DC] pt-3 text-xs text-[#686868] sm:grid-cols-3">
                <div>
                  Reviewed:{" "}
                  <span className="font-medium text-[#171717]">
                    {formatDateTime(detailReturn.reviewed_at)}
                  </span>
                </div>
                <div>
                  Received:{" "}
                  <span className="font-medium text-[#171717]">
                    {formatDateTime(detailReturn.received_at)}
                  </span>
                </div>
                <div>
                  Reviewer:{" "}
                  <span className="font-medium text-[#171717]">
                    {detailReturn.reviewed_by_username || "—"}
                  </span>
                </div>
              </div>
            </div>

            {detailReturn.refund && (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm">
                <p className="font-semibold text-emerald-800">
                  Sneaks Wallet Refund Summary
                </p>
                <div className="mt-2 grid gap-2 text-xs text-emerald-700 sm:grid-cols-2">
                  <div>
                    Refund ID: #{detailReturn.refund.id} • Status:{" "}
                    <span className="font-semibold capitalize">
                      {detailReturn.refund.status}
                    </span>
                  </div>
                  <div>
                    Amount:{" "}
                    <span className="font-semibold">
                      {formatCurrency(detailReturn.refund.amount)}
                    </span>
                  </div>
                  <div>
                    Wallet Tx ID: #{detailReturn.refund.wallet_transaction || "—"}
                  </div>
                  <div>
                    Processed:{" "}
                    {formatDateTime(detailReturn.refund.processed_at)}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Action Confirmation Modal */}
      {activeAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleConfirmAction}
            className="w-full max-w-md rounded-2xl border border-[#EAE4DC] bg-white p-6 shadow-xl"
          >
            <h3 className="font-heading text-lg font-bold text-[#171717]">
              {activeAction.type === "approve" &&
                `Approve Return #${activeAction.item.id}`}
              {activeAction.type === "reject" &&
                `Reject Return #${activeAction.item.id}`}
              {activeAction.type === "receive" &&
                `Mark Return #${activeAction.item.id} as Received`}
              {activeAction.type === "inspect" &&
                `Inspect Return #${activeAction.item.id}`}
              {activeAction.type === "refund" &&
                (Number(activeAction.item.refund_amount || 0) <= 0
                  ? `Complete Zero-Amount Return #${activeAction.item.id}`
                  : `Refund Return #${activeAction.item.id} to Sneaks Wallet`)}
            </h3>

            <p className="mt-2 text-sm text-[#686868]">
              {activeAction.type === "approve" &&
                "Confirm approving this return request so the customer can send back the item."}
              {activeAction.type === "reject" &&
                "Provide a clear rejection reason. This action cannot be undone."}
              {activeAction.type === "receive" &&
                "Confirm the returned product has physically arrived for inspection."}
              {activeAction.type === "inspect" &&
                "Record physical inspection result. Restockable items will be added back to sellable inventory."}
              {activeAction.type === "refund" &&
                (Number(activeAction.item.refund_amount || 0) <= 0
                  ? "This return has a ₹0.00 refund amount. No wallet credit will be issued, and the return will be marked as completed."
                  : `This will credit ${formatCurrency(activeAction.item.refund_amount)} directly to the customer's Sneaks Wallet.`)}
            </p>

            {activeAction.type === "reject" && (
              <div className="mt-4">
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#686868]">
                  Rejection Reason *
                </label>
                <textarea
                  rows={3}
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="Explain why this return is rejected..."
                  className="mt-1.5 w-full rounded-lg border border-[#EAE4DC] bg-[#FFFAF3] p-3 text-sm text-[#171717] focus:border-[#F62440] focus:outline-none"
                  required
                />
              </div>
            )}

            {activeAction.type === "inspect" && (
              <div className="mt-4 space-y-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#686868]">
                    Inspection Result *
                  </label>
                  <select
                    value={inspectionStatus}
                    onChange={(e) => setInspectionStatus(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-lg border border-[#EAE4DC] bg-[#FFFAF3] px-3 text-sm text-[#171717] focus:border-[#F62440] focus:outline-none"
                  >
                    <option value="restockable">
                      Restockable (Restore to inventory)
                    </option>
                    <option value="non_restockable">
                      Non-Restockable (Do not restock)
                    </option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#686868]">
                    Inspection Notes *
                  </label>
                  <textarea
                    rows={3}
                    value={inspectionNotes}
                    onChange={(e) => setInspectionNotes(e.target.value)}
                    placeholder="Record physical condition notes..."
                    className="mt-1.5 w-full rounded-lg border border-[#EAE4DC] bg-[#FFFAF3] p-3 text-sm text-[#171717] focus:border-[#F62440] focus:outline-none"
                    required
                  />
                </div>
              </div>
            )}

            {actionError && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {actionError}
              </div>
            )}

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={closeActionModal}
                disabled={submitting}
                className="h-10 rounded-lg border border-[#EAE4DC] bg-white px-4 text-sm font-semibold text-[#686868] hover:text-[#171717] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#F62440] px-4 text-sm font-semibold text-white hover:bg-[#d91d36] disabled:opacity-50"
              >
                {submitting && (
                  <LoaderCircle size={15} className="animate-spin" />
                )}
                Confirm
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default AdminReturnsPage;
