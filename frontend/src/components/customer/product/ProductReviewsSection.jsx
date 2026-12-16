import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import {
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  MessageSquare,
  Pencil,
  RefreshCw,
  Star,
  Trash2,
} from "lucide-react";

import { useAuth } from "../../../context/AuthContext";
import {
  createProductReview,
  deleteCustomerReview,
  getProductReviews,
  updateCustomerReview,
} from "../../../services/reviewService";

const PAGE_SIZE = 10;

const STATUS_META = {
  pending: {
    label: "Pending approval",
    badgeClass: "bg-[#FFF7E8] text-[#B7791F]",
  },
  approved: {
    label: "Approved",
    badgeClass: "bg-[#EAF5EE] text-[#27804A]",
  },
  hidden: {
    label: "Hidden",
    badgeClass: "bg-[#F3EEE7] text-[#686868]",
  },
  rejected: {
    label: "Rejected",
    badgeClass: "bg-[#FFF0F1] text-[#D94B5B]",
  },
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
  const status = error?.response?.status;
  const data = error?.response?.data;

  if (!error?.response) {
    return "Network error. Please check your connection and try again.";
  }
  if (status === 401) {
    return "Please log in as a customer to continue.";
  }
  if (status === 403) {
    return data?.detail || "You do not have permission to perform this action.";
  }
  if (typeof data?.detail === "string") {
    return data.detail;
  }
  if (Array.isArray(data)) {
    return data.join(" ");
  }
  if (data && typeof data === "object") {
    return Object.entries(data)
      .map(([field, messages]) => {
        const msg = Array.isArray(messages) ? messages.join(" ") : String(messages);
        return field === "non_field_errors" ? msg : `${field}: ${msg}`;
      })
      .join(" ");
  }
  return "Something went wrong. Please try again.";
}

function StaticStars({ rating, size = 15 }) {
  const value = Number(rating || 0);
  return (
    <div
      className="inline-flex items-center gap-0.5"
      aria-label={`${value} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          size={size}
          className={
            star <= Math.round(value)
              ? "fill-[#F59E0B] text-[#F59E0B]"
              : "text-[#D9D2C9]"
          }
        />
      ))}
    </div>
  );
}

function InteractiveStarSelector({ value, onChange, disabled = false }) {
  return (
    <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((star) => {
        const active = star <= value;
        return (
          <button
            key={star}
            type="button"
            disabled={disabled}
            onClick={() => onChange(star)}
            aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
            aria-checked={value === star}
            role="radio"
            className="rounded-lg p-1 transition hover:scale-110 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Star
              size={22}
              className={
                active
                  ? "fill-[#F59E0B] text-[#F59E0B]"
                  : "text-[#D9D2C9] hover:text-[#F59E0B]"
              }
            />
          </button>
        );
      })}
      <span className="ml-2 text-xs font-semibold text-[#686868]">
        {value}/5
      </span>
    </div>
  );
}

function ProductReviewsSection({ productId }) {
  const location = useLocation();
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();

  const [page, setPage] = useState(1);
  const [reloadToken, setReloadToken] = useState(0);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Create form state
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState("");
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [feedbackMessage, setFeedbackMessage] = useState("");

  // Edit state
  const [isEditing, setIsEditing] = useState(false);
  const [editRating, setEditRating] = useState(5);
  const [editTitle, setEditTitle] = useState("");
  const [editComment, setEditComment] = useState("");
  const [updating, setUpdating] = useState(false);
  const [editError, setEditError] = useState("");

  // Delete state
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const requestIdRef = useRef(0);

  useEffect(() => {
    if (!productId) return undefined;

    let cancelled = false;
    const currentRequestId = ++requestIdRef.current;

    async function loadReviews() {
      try {
        const res = await getProductReviews(productId, {
          page,
          pageSize: PAGE_SIZE,
        });
        if (cancelled || currentRequestId !== requestIdRef.current) return;
        setData(res);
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
  }, [productId, page, reloadToken, isAuthenticated]);

  const refreshReviews = (targetPage = page) => {
    setLoading(true);
    setPage(targetPage);
    setReloadToken((prev) => prev + 1);
  };

  const handleCreateSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;

    const trimmedComment = comment.trim();
    const trimmedTitle = title.trim();

    if (!trimmedComment) {
      setFormError("Please enter a review comment.");
      return;
    }
    if (trimmedTitle.length > 150) {
      setFormError("Title cannot exceed 150 characters.");
      return;
    }

    setSubmitting(true);
    setFormError("");
    setFeedbackMessage("");

    try {
      await createProductReview(productId, {
        rating,
        title: trimmedTitle,
        comment: trimmedComment,
      });
      setRating(5);
      setTitle("");
      setComment("");
      setFeedbackMessage(
        "Thank you! Your review has been submitted and is pending approval."
      );
      refreshReviews(1);
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const startEditing = (myReview) => {
    setEditRating(myReview.rating);
    setEditTitle(myReview.title || "");
    setEditComment(myReview.comment || "");
    setEditError("");
    setConfirmDelete(false);
    setIsEditing(true);
  };

  const handleEditSubmit = async (event, myReview) => {
    event.preventDefault();
    if (updating) return;

    const trimmedComment = editComment.trim();
    const trimmedTitle = editTitle.trim();

    if (!trimmedComment) {
      setEditError("Review comment cannot be blank.");
      return;
    }
    if (trimmedTitle.length > 150) {
      setEditError("Title cannot exceed 150 characters.");
      return;
    }

    const payload = {};
    if (editRating !== myReview.rating) payload.rating = editRating;
    if (trimmedTitle !== (myReview.title || "")) payload.title = trimmedTitle;
    if (trimmedComment !== (myReview.comment || "")) payload.comment = trimmedComment;

    if (Object.keys(payload).length === 0) {
      setEditError("Make at least one change before saving.");
      return;
    }

    setUpdating(true);
    setEditError("");
    setFeedbackMessage("");

    try {
      await updateCustomerReview(myReview.id, payload);
      setIsEditing(false);
      setFeedbackMessage(
        "Your review has been updated and sent back to pending approval."
      );
      refreshReviews(1);
    } catch (err) {
      setEditError(getErrorMessage(err));
    } finally {
      setUpdating(false);
    }
  };

  const handleDelete = async (myReview) => {
    if (deleting) return;
    setDeleting(true);
    setEditError("");
    setFeedbackMessage("");

    try {
      await deleteCustomerReview(myReview.id);
      setConfirmDelete(false);
      setIsEditing(false);
      setFeedbackMessage("Your review has been deleted.");
      refreshReviews(1);
    } catch (err) {
      setEditError(getErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const approvedReviews = Array.isArray(data?.results) ? data.results : [];
  const totalApprovedCount = Number(data?.review_count ?? data?.count ?? 0);
  const averageRating = Number(data?.average_rating || 0);
  const canReview = Boolean(data?.can_review);
  const myReview = data?.my_review || null;
  const hasNext = Boolean(data?.next);
  const hasPrevious = Boolean(data?.previous);
  const totalPages = Math.ceil(Number(data?.count || 0) / PAGE_SIZE);

  const isAdmin = isAuthenticated && user?.role === "admin";
  const isCustomer = isAuthenticated && user?.role === "customer";

  return (
    <section
      id="product-reviews"
      className="mt-12 border-t border-[#EAE4DC] pt-10"
    >
      {/* Rating Summary Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-heading text-xl font-bold text-[#171717]">
            Customer Reviews ({totalApprovedCount})
          </h2>
          {totalApprovedCount > 0 ? (
            <div className="mt-2 flex items-center gap-2.5">
              <StaticStars rating={averageRating} size={17} />
              <span className="text-sm font-bold text-[#171717]">
                {averageRating.toFixed(2)} out of 5
              </span>
              <span className="text-xs text-[#686868]">
                ({totalApprovedCount}{" "}
                {totalApprovedCount === 1 ? "approved review" : "approved reviews"})
              </span>
            </div>
          ) : (
            <p className="mt-1.5 text-sm text-[#686868]">
              No ratings yet for this product.
            </p>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {feedbackMessage && (
        <div className="mt-5 rounded-xl border border-emerald-200 bg-[#EAF5EE] px-4 py-3 text-xs font-semibold text-[#27804A]">
          {feedbackMessage}
        </div>
      )}

      {/* Initial Loading State */}
      {loading && !data ? (
        <div className="mt-6 flex min-h-[140px] items-center justify-center rounded-2xl border border-[#EAE4DC] bg-white">
          <LoaderCircle className="animate-spin text-[#F62440]" size={24} />
        </div>
      ) : error && !data ? (
        <div className="mt-6 rounded-2xl border border-[#EAE4DC] bg-white p-6 text-center">
          <p className="text-sm text-red-600">{error}</p>
          <button
            type="button"
            onClick={() => refreshReviews(page)}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[#F62440] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#D91D36]"
          >
            <RefreshCw size={14} />
            Retry
          </button>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left Column: Customer Eligibility / Own Review / Form */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-[#EAE4DC] bg-white p-5 shadow-sm">
              {authLoading ? (
                <p className="text-xs text-[#686868]">Checking account status...</p>
              ) : !isAuthenticated ? (
                <div>
                  <h3 className="font-heading text-base font-bold text-[#171717]">
                    Write a Review
                  </h3>
                  <p className="mt-2 text-xs leading-5 text-[#686868]">
                    Please log in with your customer account to check review eligibility or manage your review.
                  </p>
                  <Link
                    to="/login"
                    state={{ from: location }}
                    className="mt-4 inline-flex items-center justify-center rounded-xl bg-[#F62440] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#D91D36]"
                  >
                    Log In to Review
                  </Link>
                </div>
              ) : isAdmin ? (
                <div>
                  <h3 className="font-heading text-base font-bold text-[#171717]">
                    Customer Reviews Only
                  </h3>
                  <p className="mt-2 text-xs leading-5 text-[#686868]">
                    Admin accounts cannot submit customer product reviews. Use the Admin Reviews page to moderate reviews.
                  </p>
                </div>
              ) : isCustomer && myReview ? (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-heading text-base font-bold text-[#171717]">
                      Your Review
                    </h3>
                    <span
                      className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                        STATUS_META[myReview.status]?.badgeClass ||
                        "bg-[#F3EEE7] text-[#686868]"
                      }`}
                    >
                      {STATUS_META[myReview.status]?.label || myReview.status}
                    </span>
                  </div>

                  {!isEditing ? (
                    <div className="mt-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <StaticStars rating={myReview.rating} size={15} />
                        <span className="text-xs text-[#686868]">
                          {formatDate(myReview.created_at)}
                        </span>
                      </div>

                      {myReview.title && (
                        <p className="text-sm font-bold text-[#171717]">
                          {myReview.title}
                        </p>
                      )}

                      <p className="whitespace-pre-line text-xs leading-6 text-[#686868]">
                        {myReview.comment}
                      </p>

                      {editError && (
                        <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">
                          {editError}
                        </p>
                      )}

                      {!confirmDelete ? (
                        <div className="flex flex-wrap gap-2 pt-2">
                          <button
                            type="button"
                            onClick={() => startEditing(myReview)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE4DC] bg-white px-3.5 py-2 text-xs font-semibold text-[#171717] transition hover:border-[#F62440] hover:text-[#F62440]"
                          >
                            <Pencil size={13} />
                            Edit Review
                          </button>

                          <button
                            type="button"
                            onClick={() => setConfirmDelete(true)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFF0F1] px-3.5 py-2 text-xs font-semibold text-[#D94B5B] transition hover:bg-[#D94B5B] hover:text-white"
                          >
                            <Trash2 size={13} />
                            Delete
                          </button>
                        </div>
                      ) : (
                        <div className="rounded-xl border border-[#FAD4D8] bg-[#FFF0F1] p-3">
                          <p className="text-xs font-semibold text-[#171717]">
                            Delete your review permanently?
                          </p>
                          <div className="mt-2.5 flex gap-2">
                            <button
                              type="button"
                              disabled={deleting}
                              onClick={() => handleDelete(myReview)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D94B5B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#BE3546] disabled:opacity-60"
                            >
                              {deleting && (
                                <LoaderCircle size={12} className="animate-spin" />
                              )}
                              {deleting ? "Deleting..." : "Confirm Delete"}
                            </button>
                            <button
                              type="button"
                              disabled={deleting}
                              onClick={() => setConfirmDelete(false)}
                              className="rounded-lg border border-[#EAE4DC] bg-white px-3 py-1.5 text-xs font-semibold text-[#686868]"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <form
                      onSubmit={(e) => handleEditSubmit(e, myReview)}
                      className="mt-4 space-y-3"
                    >
                      <p className="rounded-lg bg-[#FFF7E8] px-3 py-2 text-[11px] text-[#B7791F]">
                        Editing your review will reset its status to pending approval.
                      </p>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#686868]">
                          Rating
                        </label>
                        <InteractiveStarSelector
                          value={editRating}
                          onChange={setEditRating}
                          disabled={updating}
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="edit-review-title"
                          className="mb-1 block text-xs font-semibold text-[#686868]"
                        >
                          Title (optional)
                        </label>
                        <input
                          id="edit-review-title"
                          type="text"
                          maxLength={150}
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          disabled={updating}
                          placeholder="Short summary"
                          className="h-10 w-full rounded-xl border border-[#EAE4DC] bg-[#FFFAF3] px-3 text-xs text-[#171717] outline-none focus:border-[#F62440]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="edit-review-comment"
                          className="mb-1 block text-xs font-semibold text-[#686868]"
                        >
                          Comment *
                        </label>
                        <textarea
                          id="edit-review-comment"
                          rows={4}
                          required
                          maxLength={2000}
                          value={editComment}
                          onChange={(e) => setEditComment(e.target.value)}
                          disabled={updating}
                          placeholder="Share your experience with this pair..."
                          className="w-full rounded-xl border border-[#EAE4DC] bg-[#FFFAF3] p-3 text-xs text-[#171717] outline-none focus:border-[#F62440]"
                        />
                      </div>

                      {editError && (
                        <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">
                          {editError}
                        </p>
                      )}

                      <div className="flex gap-2">
                        <button
                          type="submit"
                          disabled={updating}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#F62440] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#D91D36] disabled:opacity-60"
                        >
                          {updating && (
                            <LoaderCircle size={13} className="animate-spin" />
                          )}
                          {updating ? "Saving..." : "Save Changes"}
                        </button>
                        <button
                          type="button"
                          disabled={updating}
                          onClick={() => setIsEditing(false)}
                          className="rounded-xl border border-[#EAE4DC] bg-white px-4 py-2 text-xs font-semibold text-[#686868]"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              ) : isCustomer && canReview ? (
                <form onSubmit={handleCreateSubmit} className="space-y-3">
                  <h3 className="font-heading text-base font-bold text-[#171717]">
                    Write a Review
                  </h3>
                  <p className="text-xs text-[#686868]">
                    Your review will be published once approved by an admin.
                  </p>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#686868]">
                      Rating
                    </label>
                    <InteractiveStarSelector
                      value={rating}
                      onChange={setRating}
                      disabled={submitting}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="new-review-title"
                      className="mb-1 block text-xs font-semibold text-[#686868]"
                    >
                      Title (optional)
                    </label>
                    <input
                      id="new-review-title"
                      type="text"
                      maxLength={150}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      disabled={submitting}
                      placeholder="Short summary"
                      className="h-10 w-full rounded-xl border border-[#EAE4DC] bg-[#FFFAF3] px-3 text-xs text-[#171717] outline-none focus:border-[#F62440]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="new-review-comment"
                      className="mb-1 block text-xs font-semibold text-[#686868]"
                    >
                      Comment *
                    </label>
                    <textarea
                      id="new-review-comment"
                      rows={4}
                      required
                      maxLength={2000}
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      disabled={submitting}
                      placeholder="Share your thoughts on comfort, sizing, and quality..."
                      className="w-full rounded-xl border border-[#EAE4DC] bg-[#FFFAF3] p-3 text-xs text-[#171717] outline-none focus:border-[#F62440]"
                    />
                  </div>

                  {formError && (
                    <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">
                      {formError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#F62440] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#D91D36] disabled:opacity-60"
                  >
                    {submitting && (
                      <LoaderCircle size={14} className="animate-spin" />
                    )}
                    {submitting ? "Submitting..." : "Submit Review"}
                  </button>
                </form>
              ) : (
                <div>
                  <h3 className="font-heading text-base font-bold text-[#171717]">
                    Verified Buyers Only
                  </h3>
                  <p className="mt-2 text-xs leading-5 text-[#686868]">
                    Only customers who have purchased this product in a delivered order can submit a review.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Approved Reviews List */}
          <div className="lg:col-span-7">
            {approvedReviews.length === 0 ? (
              <div className="flex min-h-[180px] flex-col items-center justify-center rounded-2xl border border-dashed border-[#EAE4DC] bg-white p-8 text-center">
                <MessageSquare size={26} className="text-[#686868]" />
                <h3 className="mt-3 text-sm font-semibold text-[#171717]">
                  No approved reviews yet
                </h3>
                <p className="mt-1 text-xs text-[#686868]">
                  Approved customer reviews will appear here.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {approvedReviews.map((review) => (
                  <article
                    key={review.id}
                    className="rounded-2xl border border-[#EAE4DC] bg-white p-5 shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#171717]">
                          {review.user_name}
                        </span>
                        {review.is_verified_purchase && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF5EE] px-2.5 py-0.5 text-[11px] font-semibold text-[#27804A]">
                            <BadgeCheck size={12} />
                            Verified Purchase
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-[#686868]">
                        {formatDate(review.created_at)}
                      </span>
                    </div>

                    <div className="mt-2">
                      <StaticStars rating={review.rating} size={14} />
                    </div>

                    {review.title && (
                      <h4 className="mt-2.5 text-sm font-bold text-[#171717]">
                        {review.title}
                      </h4>
                    )}

                    <p className="mt-1.5 whitespace-pre-line text-sm leading-6 text-[#686868]">
                      {review.comment}
                    </p>
                  </article>
                ))}

                {(hasPrevious || hasNext) && (
                  <div className="flex items-center justify-between pt-2">
                    <button
                      type="button"
                      disabled={!hasPrevious || loading}
                      onClick={() => {
                        setLoading(true);
                        setPage((p) => Math.max(1, p - 1));
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE4DC] bg-white px-3.5 py-2 text-xs font-semibold text-[#171717] transition hover:border-[#F62440] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronLeft size={15} />
                      Previous
                    </button>

                    <span className="text-xs font-semibold text-[#686868]">
                      Page {page} of {Math.max(1, totalPages)}
                    </span>

                    <button
                      type="button"
                      disabled={!hasNext || loading}
                      onClick={() => {
                        setLoading(true);
                        setPage((p) => p + 1);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE4DC] bg-white px-3.5 py-2 text-xs font-semibold text-[#171717] transition hover:border-[#F62440] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Next
                      <ChevronRight size={15} />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

export default ProductReviewsSection;
