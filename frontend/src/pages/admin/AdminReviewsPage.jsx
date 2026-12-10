import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import {
  BadgeCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  LoaderCircle,
  MessageSquareText,
  RefreshCw,
  Search,
  Star,
  Trash2,
  X,
  XCircle,
} from "lucide-react";

import {
  deleteAdminReview,
  getAdminReviews,
  getAdminReviewSummary,
  moderateAdminReview,
} from "../../services/reviewService";

const PAGE_SIZE = 10;

const STATUS_OPTIONS = [
  { value: "", label: "All Statuses" },
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "hidden", label: "Hidden" },
  { value: "rejected", label: "Rejected" },
];

const MODERATION_STATUSES = [
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "hidden", label: "Hidden" },
  { value: "rejected", label: "Rejected" },
];

const RATING_OPTIONS = [
  { value: "", label: "All Ratings" },
  { value: "5", label: "5 Stars" },
  { value: "4", label: "4 Stars" },
  { value: "3", label: "3 Stars" },
  { value: "2", label: "2 Stars" },
  { value: "1", label: "1 Star" },
];

const STATUS_BADGE_STYLES = {
  pending: "bg-[#FFF7E8] text-[#B7791F]",
  approved: "bg-[#EAF5EE] text-[#27804A]",
  hidden: "bg-[#F3EEE7] text-[#686868]",
  rejected: "bg-[#FFF0F1] text-[#D94B5B]",
};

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

function getErrorMessage(error) {
  const data = error?.response?.data;
  if (!data) return "Something went wrong. Please try again.";
  if (typeof data.detail === "string") return data.detail;
  if (Array.isArray(data)) return data.join(" ");
  return Object.entries(data)
    .map(([field, messages]) => {
      const msg = Array.isArray(messages)
        ? messages.join(" ")
        : typeof messages === "object"
          ? JSON.stringify(messages)
          : String(messages);
      return `${field}: ${msg}`;
    })
    .join(" ");
}

function RatingStars({ rating }) {
  const numericRating = Number(rating || 0);
  return (
    <div className="flex items-center gap-1.5">
      <div className="flex items-center gap-0.5" aria-label={`${numericRating} out of 5 stars`}>
        {[1, 2, 3, 4, 5].map((value) => (
          <Star
            key={value}
            size={14}
            className={
              value <= numericRating
                ? "fill-[#F59E0B] text-[#F59E0B]"
                : "text-[#D9D2C9]"
            }
          />
        ))}
      </div>
      <span className="text-xs font-semibold text-[#171717]">
        {numericRating}/5
      </span>
    </div>
  );
}

function StatusBadge({ status }) {
  const label =
    MODERATION_STATUSES.find((item) => item.value === status)?.label ||
    status ||
    "Unknown";

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${
        STATUS_BADGE_STYLES[status] || "bg-[#F3EEE7] text-[#686868]"
      }`}
    >
      {label}
    </span>
  );
}

function AdminReviewsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialStatusParam = (searchParams.get("status") || "").trim().toLowerCase();
  const validInitialStatus = MODERATION_STATUSES.some(
    (item) => item.value === initialStatusParam
  )
    ? initialStatusParam
    : "";

  const [searchInput, setSearchInput] = useState("");
  const [queryState, setQueryState] = useState({
    search: "",
    status: validInitialStatus,
    rating: "",
    page: 1,
    reloadToken: 0,
  });

  const [reviews, setReviews] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrevious, setHasPrevious] = useState(false);

  const [summary, setSummary] = useState({
    total_reviews: 0,
    pending_reviews: 0,
    approved_reviews: 0,
    hidden_reviews: 0,
    rejected_reviews: 0,
  });
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryReloadToken, setSummaryReloadToken] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState({ type: "", message: "" });

  const [moderatingId, setModeratingId] = useState(null);
  const [selectedReview, setSelectedReview] = useState(null);
  const [reviewToDelete, setReviewToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const requestIdRef = useRef(0);

  useEffect(() => {
    let cancelled = false;

    async function loadSummary() {
      try {
        const data = await getAdminReviewSummary();
        if (!cancelled && data) {
          setSummary({
            total_reviews: Number(data.total_reviews || 0),
            pending_reviews: Number(data.pending_reviews || 0),
            approved_reviews: Number(data.approved_reviews || 0),
            hidden_reviews: Number(data.hidden_reviews || 0),
            rejected_reviews: Number(data.rejected_reviews || 0),
          });
        }
      } catch {
        // Keep safe fallback counts if summary endpoint fails
      } finally {
        if (!cancelled) {
          setSummaryLoading(false);
        }
      }
    }

    loadSummary();

    return () => {
      cancelled = true;
    };
  }, [summaryReloadToken]);

  useEffect(() => {
    let cancelled = false;
    const currentRequestId = ++requestIdRef.current;

    async function loadReviews() {
      try {
        const data = await getAdminReviews({
          search: queryState.search,
          status: queryState.status,
          rating: queryState.rating,
          page: queryState.page,
          pageSize: PAGE_SIZE,
        });

        if (cancelled || currentRequestId !== requestIdRef.current) return;

        setReviews(Array.isArray(data?.results) ? data.results : []);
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

    loadReviews();

    return () => {
      cancelled = true;
    };
  }, [queryState]);

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    setFeedback({ type: "", message: "" });
    setLoading(true);
    setQueryState((prev) => ({
      ...prev,
      search: searchInput.trim(),
      page: 1,
      reloadToken: prev.reloadToken + 1,
    }));
  };

  const handleClearSearch = () => {
    setSearchInput("");
    setFeedback({ type: "", message: "" });
    setLoading(true);
    setQueryState((prev) => ({
      ...prev,
      search: "",
      page: 1,
      reloadToken: prev.reloadToken + 1,
    }));
  };

  const handleStatusFilterChange = (nextStatus) => {
    setFeedback({ type: "", message: "" });
    setLoading(true);
    const nextParams = new URLSearchParams(searchParams);
    if (nextStatus) {
      nextParams.set("status", nextStatus);
    } else {
      nextParams.delete("status");
    }
    setSearchParams(nextParams, { replace: true });
    setQueryState((prev) => ({
      ...prev,
      status: nextStatus,
      page: 1,
    }));
  };

  const handleRatingFilterChange = (nextRating) => {
    setFeedback({ type: "", message: "" });
    setLoading(true);
    setQueryState((prev) => ({
      ...prev,
      rating: nextRating,
      page: 1,
    }));
  };

  const handleRefresh = () => {
    setFeedback({ type: "", message: "" });
    setLoading(true);
    setSummaryLoading(true);
    setSummaryReloadToken((prev) => prev + 1);
    setQueryState((prev) => ({
      ...prev,
      reloadToken: prev.reloadToken + 1,
    }));
  };

  const handlePageChange = (nextPage) => {
    setLoading(true);
    setQueryState((prev) => ({
      ...prev,
      page: nextPage,
    }));
  };

  const handleModerate = async (review, nextStatus) => {
    if (!nextStatus || nextStatus === review.status || moderatingId !== null) {
      return;
    }

    setModeratingId(review.id);
    setFeedback({ type: "", message: "" });

    try {
      const updated = await moderateAdminReview(review.id, nextStatus);
      setReviews((prev) =>
        prev.map((item) => (item.id === review.id ? updated : item))
      );
      if (selectedReview?.id === review.id) {
        setSelectedReview(updated);
      }
      setFeedback({
        type: "success",
        message: `Review #${review.id} updated to "${updated.status}".`,
      });
      setSummaryReloadToken((prev) => prev + 1);
    } catch (err) {
      setFeedback({
        type: "error",
        message: getErrorMessage(err),
      });
    } finally {
      setModeratingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!reviewToDelete || deleting) return;

    setDeleting(true);
    setFeedback({ type: "", message: "" });

    try {
      await deleteAdminReview(reviewToDelete.id);
      const deletedId = reviewToDelete.id;
      const shouldStepBack = reviews.length === 1 && queryState.page > 1;

      setReviewToDelete(null);
      if (selectedReview?.id === deletedId) {
        setSelectedReview(null);
      }
      setFeedback({
        type: "success",
        message: `Review #${deletedId} permanently deleted.`,
      });
      setLoading(true);
      setSummaryReloadToken((prev) => prev + 1);
      setQueryState((prev) => ({
        ...prev,
        page: shouldStepBack ? prev.page - 1 : prev.page,
        reloadToken: prev.reloadToken + 1,
      }));
    } catch (err) {
      setFeedback({
        type: "error",
        message: getErrorMessage(err),
      });
    } finally {
      setDeleting(false);
    }
  };

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  const summaryCards = [
    {
      key: "",
      label: "Total Reviews",
      count: summary.total_reviews,
      subtitle: "All customer reviews",
      icon: MessageSquareText,
      borderClass:
        queryState.status === ""
          ? "border-[#F62440] ring-1 ring-[#F62440]/20"
          : "border-[#EAE4DC] hover:border-[#F62440]",
      iconClass: "bg-[#FFF0F1] text-[#F62440]",
      labelClass: "text-[#686868]",
    },
    {
      key: "pending",
      label: "Pending Approval",
      count: summary.pending_reviews,
      subtitle: "Awaiting moderation",
      icon: Clock,
      borderClass:
        queryState.status === "pending"
          ? "border-[#B7791F] ring-1 ring-[#B7791F]/25"
          : "border-[#F5D0A9] hover:border-[#B7791F]",
      iconClass: "bg-[#FFF7E8] text-[#B7791F]",
      labelClass: "text-[#B7791F]",
    },
    {
      key: "approved",
      label: "Approved",
      count: summary.approved_reviews,
      subtitle: "Visible to customers",
      icon: CheckCircle2,
      borderClass:
        queryState.status === "approved"
          ? "border-[#27804A] ring-1 ring-[#27804A]/20"
          : "border-[#EAE4DC] hover:border-[#27804A]",
      iconClass: "bg-[#EAF5EE] text-[#27804A]",
      labelClass: "text-[#686868]",
    },
    {
      key: "hidden",
      label: "Hidden",
      count: summary.hidden_reviews,
      subtitle: "Hidden by admin",
      icon: EyeOff,
      borderClass:
        queryState.status === "hidden"
          ? "border-[#686868] ring-1 ring-[#686868]/20"
          : "border-[#EAE4DC] hover:border-[#686868]",
      iconClass: "bg-[#F3EEE7] text-[#686868]",
      labelClass: "text-[#686868]",
    },
    {
      key: "rejected",
      label: "Rejected",
      count: summary.rejected_reviews,
      subtitle: "Rejected by admin",
      icon: XCircle,
      borderClass:
        queryState.status === "rejected"
          ? "border-[#D94B5B] ring-1 ring-[#D94B5B]/20"
          : "border-[#EAE4DC] hover:border-[#D94B5B]",
      iconClass: "bg-[#FFF0F1] text-[#D94B5B]",
      labelClass: "text-[#686868]",
    },
  ];

  return (
    <div className="w-full space-y-6">
      {/* Header */}
      <section className="rounded-2xl border border-[#EAE4DC] bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-heading text-xl font-bold text-[#171717]">
              Reviews
            </h2>
            <p className="mt-1 text-xs text-[#686868]">
              {summary.total_reviews} total{" "}
              {summary.total_reviews === 1 ? "review" : "reviews"} across catalog products
              {queryState.status || queryState.search || queryState.rating
                ? ` · ${totalCount} matching current filters`
                : ""}
            </p>
          </div>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading}
            className="inline-flex h-10 items-center justify-center gap-2 self-start rounded-xl border border-[#EAE4DC] bg-white px-4 text-xs font-semibold text-[#686868] transition hover:bg-[#F3EEE7] hover:text-[#171717] disabled:opacity-60 sm:self-auto"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
        </div>
      </section>

      {/* Summary Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.key || "all"}
              type="button"
              onClick={() => handleStatusFilterChange(card.key)}
              className={`w-full rounded-2xl border bg-white p-5 text-left shadow-sm transition ${card.borderClass}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p
                    className={`text-xs font-semibold uppercase tracking-wide ${card.labelClass}`}
                  >
                    {card.label}
                  </p>
                  <p className="mt-2 font-heading text-2xl font-extrabold text-[#171717]">
                    {summaryLoading ? "—" : card.count}
                  </p>
                  <p className="mt-1.5 text-xs text-[#686868]">
                    {card.subtitle}
                  </p>
                </div>
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${card.iconClass}`}
                >
                  <Icon size={19} />
                </div>
              </div>
            </button>
          );
        })}
      </section>

      {/* Search and Filters */}
      <section className="rounded-2xl border border-[#EAE4DC] bg-white p-5 shadow-sm sm:p-6">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-end">
          <form
            onSubmit={handleSearchSubmit}
            className="flex flex-col gap-2 sm:flex-row lg:col-span-6"
          >
            <div className="relative min-w-0 flex-1">
              <Search
                size={15}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#686868]"
              />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search product, customer, email, or review text..."
                className="h-10 w-full rounded-xl border border-[#EAE4DC] bg-[#FFFAF3] pl-10 pr-9 text-xs text-[#171717] outline-none transition focus:border-[#F62440]"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#686868] hover:bg-[#F3EEE7] hover:text-[#171717]"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="h-10 shrink-0 rounded-xl bg-[#171717] px-4 text-xs font-semibold text-white transition hover:bg-[#333333] disabled:opacity-60"
            >
              Search
            </button>
          </form>

          <div className="lg:col-span-3">
            <label
              htmlFor="review-status-filter"
              className="mb-1.5 block text-xs font-semibold text-[#686868]"
            >
              Moderation Status
            </label>
            <select
              id="review-status-filter"
              value={queryState.status}
              onChange={(e) => handleStatusFilterChange(e.target.value)}
              className="h-10 w-full rounded-xl border border-[#EAE4DC] bg-white px-3 text-xs text-[#171717] outline-none transition focus:border-[#F62440]"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <label
              htmlFor="review-rating-filter"
              className="mb-1.5 block text-xs font-semibold text-[#686868]"
            >
              Rating
            </label>
            <select
              id="review-rating-filter"
              value={queryState.rating}
              onChange={(e) => handleRatingFilterChange(e.target.value)}
              className="h-10 w-full rounded-xl border border-[#EAE4DC] bg-white px-3 text-xs text-[#171717] outline-none transition focus:border-[#F62440]"
            >
              {RATING_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Action Feedback */}
      {feedback.message && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.type === "error"
              ? "border-red-100 bg-red-50 text-red-700"
              : "border-emerald-200 bg-[#EAF5EE] text-[#27804A]"
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* Error State */}
      {error && (
        <div className="rounded-2xl border border-red-100 bg-white p-6 text-center shadow-sm">
          <p className="text-sm text-red-600">{error}</p>
          <button
            type="button"
            onClick={handleRefresh}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#F62440] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#D91D36]"
          >
            <RefreshCw size={14} />
            Retry
          </button>
        </div>
      )}

      {/* Reviews Table */}
      {!error && (
        <section className="rounded-2xl border border-[#EAE4DC] bg-white shadow-sm">
          {loading && reviews.length === 0 ? (
            <div className="flex min-h-[300px] items-center justify-center">
              <LoaderCircle className="animate-spin text-[#F62440]" size={28} />
            </div>
          ) : reviews.length === 0 ? (
            <div className="flex min-h-[260px] flex-col items-center justify-center p-8 text-center">
              <MessageSquareText size={28} className="text-[#686868]" />
              <p className="mt-3 text-sm font-semibold text-[#171717]">
                No reviews found
              </p>
              <p className="mt-1 text-xs text-[#686868]">
                Try adjusting your search or moderation filters.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EAE4DC] text-xs font-semibold uppercase tracking-wide text-[#686868]">
                    <th className="px-5 py-3.5">Product</th>
                    <th className="px-4 py-3.5">Customer</th>
                    <th className="px-4 py-3.5">Rating</th>
                    <th className="px-4 py-3.5">Review</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5">Date</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE4DC]">
                  {reviews.map((review) => {
                    const isRowMutating = moderatingId === review.id;
                    return (
                      <tr key={review.id} className="align-top hover:bg-[#FFFAF3]">
                        <td className="max-w-[180px] px-5 py-4">
                          <p
                            className="truncate text-xs font-semibold text-[#171717]"
                            title={review.product_name}
                          >
                            {review.product_name}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] text-[#686868]">
                            #{review.product} · {review.product_slug}
                          </p>
                        </td>

                        <td className="max-w-[190px] px-4 py-4 text-xs">
                          <p
                            className="truncate font-medium text-[#171717]"
                            title={review.customer_name || review.customer_username}
                          >
                            {review.customer_name || review.customer_username}
                          </p>
                          <p
                            className="mt-0.5 truncate text-[#686868]"
                            title={review.customer_email}
                          >
                            {review.customer_email}
                          </p>
                          {review.order_item !== null && (
                            <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[#EAF5EE] px-2 py-0.5 text-[10px] font-semibold text-[#27804A]">
                              <BadgeCheck size={11} />
                              Verified Purchase
                            </span>
                          )}
                        </td>

                        <td className="whitespace-nowrap px-4 py-4">
                          <RatingStars rating={review.rating} />
                        </td>

                        <td className="max-w-[260px] px-4 py-4 text-xs">
                          {review.title && (
                            <p
                              className="truncate font-semibold text-[#171717]"
                              title={review.title}
                            >
                              {review.title}
                            </p>
                          )}
                          <p className="mt-0.5 line-clamp-2 text-[#686868]">
                            {review.comment}
                          </p>
                        </td>

                        <td className="whitespace-nowrap px-4 py-4">
                          <StatusBadge status={review.status} />
                        </td>

                        <td className="whitespace-nowrap px-4 py-4 text-xs text-[#686868]">
                          {formatDate(review.created_at)}
                        </td>

                        <td className="whitespace-nowrap px-5 py-4 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            <select
                              aria-label={`Moderate review ${review.id}`}
                              value={review.status}
                              disabled={isRowMutating || deleting}
                              onChange={(e) =>
                                handleModerate(review, e.target.value)
                              }
                              className="h-8 rounded-lg border border-[#EAE4DC] bg-white px-2 text-xs font-medium text-[#171717] outline-none transition focus:border-[#F62440] disabled:opacity-60"
                            >
                              {MODERATION_STATUSES.map((opt) => (
                                <option
                                  key={opt.value}
                                  value={opt.value}
                                  disabled={opt.value === review.status}
                                >
                                  {opt.label}
                                </option>
                              ))}
                            </select>

                            <button
                              type="button"
                              onClick={() => setSelectedReview(review)}
                              title="View full review"
                              aria-label={`View review ${review.id}`}
                              className="rounded-lg border border-[#EAE4DC] p-2 text-[#686868] transition hover:bg-[#F3EEE7] hover:text-[#171717]"
                            >
                              <Eye size={15} />
                            </button>

                            <button
                              type="button"
                              onClick={() => setReviewToDelete(review)}
                              disabled={isRowMutating || deleting}
                              title="Delete review"
                              aria-label={`Delete review ${review.id}`}
                              className="rounded-lg bg-[#FFF0F1] p-2 text-[#D94B5B] transition hover:bg-[#D94B5B] hover:text-white disabled:opacity-50"
                            >
                              <Trash2 size={15} />
                            </button>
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
          <div className="flex flex-col gap-4 border-t border-[#EAE4DC] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="text-xs text-[#99918A]">
              Showing{" "}
              <span className="font-bold text-[#171717]">
                {totalCount === 0 ? 0 : (queryState.page - 1) * PAGE_SIZE + 1}
                {"–"}
                {Math.min(queryState.page * PAGE_SIZE, totalCount)}
              </span>{" "}
              of <span className="font-bold text-[#171717]">{totalCount}</span>{" "}
              reviews
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handlePageChange(Math.max(1, queryState.page - 1))}
                disabled={!hasPrevious || loading}
                aria-label="Previous page"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#EAE4DC] text-[#686868] hover:border-[#F62440] hover:text-[#F62440] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft size={17} />
              </button>

              <span className="min-w-[105px] text-center text-xs font-semibold text-[#686868]">
                Page {totalPages === 0 ? 0 : queryState.page} of {totalPages}
              </span>

              <button
                type="button"
                onClick={() => handlePageChange(queryState.page + 1)}
                disabled={!hasNext || loading}
                aria-label="Next page"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#EAE4DC] text-[#686868] hover:border-[#F62440] hover:text-[#F62440] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronRight size={17} />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Review Detail Modal */}
      {selectedReview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-lg rounded-2xl border border-[#EAE4DC] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-heading text-lg font-bold text-[#171717]">
                  Review #{selectedReview.id}
                </h3>
                <p className="mt-0.5 text-xs text-[#686868]">
                  {selectedReview.product_name} · {formatDate(selectedReview.created_at)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReview(null)}
                aria-label="Close review details"
                className="rounded-lg p-1.5 text-[#686868] hover:bg-[#F3EEE7] hover:text-[#171717]"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-4 space-y-3 rounded-xl border border-[#EAE4DC] bg-[#FFFAF3] p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <RatingStars rating={selectedReview.rating} />
                <div className="flex items-center gap-2">
                  {selectedReview.order_item !== null && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF5EE] px-2.5 py-0.5 text-[11px] font-semibold text-[#27804A]">
                      <BadgeCheck size={12} />
                      Verified Purchase
                    </span>
                  )}
                  <StatusBadge status={selectedReview.status} />
                </div>
              </div>

              <div>
                <p className="font-semibold text-[#171717]">
                  {selectedReview.customer_name || selectedReview.customer_username}
                </p>
                <p className="text-[#686868]">{selectedReview.customer_email}</p>
              </div>

              {selectedReview.title && (
                <p className="text-sm font-bold text-[#171717]">
                  {selectedReview.title}
                </p>
              )}

              <p className="whitespace-pre-line text-sm leading-relaxed text-[#171717]">
                {selectedReview.comment}
              </p>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {MODERATION_STATUSES.map((opt) => {
                  const isCurrent = selectedReview.status === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={isCurrent || moderatingId === selectedReview.id}
                      onClick={() => handleModerate(selectedReview, opt.value)}
                      className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${
                        isCurrent
                          ? "cursor-not-allowed bg-[#F3EEE7] text-[#686868]"
                          : "border border-[#EAE4DC] bg-white text-[#171717] hover:border-[#F62440] hover:text-[#F62440]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setSelectedReview(null)}
                className="rounded-xl bg-[#171717] px-4 py-2 text-xs font-semibold text-white hover:bg-[#333333]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {reviewToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-2xl border border-[#EAE4DC] bg-white p-6 shadow-xl">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#FFF0F1] text-[#D94B5B]">
              <Trash2 size={22} />
            </div>

            <h3 className="mt-5 font-heading text-xl font-bold text-[#171717]">
              Delete Review?
            </h3>

            <p className="mt-2 text-sm leading-6 text-[#686868]">
              Are you sure you want to delete review{" "}
              <span className="font-bold text-[#171717]">
                #{reviewToDelete.id}
              </span>{" "}
              by{" "}
              <span className="font-bold text-[#171717]">
                {reviewToDelete.customer_name || reviewToDelete.customer_username}
              </span>{" "}
              on{" "}
              <span className="font-bold text-[#171717]">
                {reviewToDelete.product_name}
              </span>
              ?
            </p>

            <p className="mt-3 rounded-xl bg-[#FFF8F0] p-3 text-xs leading-5 text-[#9A632A]">
              This deletion is permanent and cannot be undone.
            </p>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setReviewToDelete(null)}
                disabled={deleting}
                className="rounded-xl border border-[#EAE4DC] px-4 py-2.5 text-sm font-semibold text-[#686868] transition hover:bg-[#F3EEE7] disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="inline-flex items-center gap-2 rounded-xl bg-[#D94B5B] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#BE3546] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {deleting && <LoaderCircle size={15} className="animate-spin" />}
                {deleting ? "Deleting..." : "Delete Permanently"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminReviewsPage;
