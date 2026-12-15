import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Eye,
  LoaderCircle,
  Package,
  RotateCcw,
  Wallet,
  X,
} from "lucide-react";

import CustomerNavbar from "../../components/customer/CustomerNavbar";
import CustomerFooter from "../../components/customer/CustomerFooter";
import {
  cancelMyReturn,
  getMyReturnDetail,
  getMyReturns,
} from "../../services/returnService";

const STATUS_BADGE_STYLES = {
  requested: "bg-amber-100 text-amber-700",
  approved: "bg-blue-100 text-blue-700",
  rejected: "bg-red-100 text-red-700",
  cancelled: "bg-stone-100 text-stone-600",
  received: "bg-violet-100 text-violet-700",
  refunded: "bg-green-100 text-green-700",
};

const INSPECTION_BADGE_STYLES = {
  pending: "bg-amber-50 text-amber-700",
  restockable: "bg-emerald-50 text-emerald-700",
  non_restockable: "bg-red-50 text-red-700",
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
  if (!value) return "N/A";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "N/A";
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(value) {
  if (!value) return "N/A";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "N/A";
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

function MyReturnsPage() {
  const [returnsList, setReturnsList] = useState([]);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrevious, setHasPrevious] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState({ type: "", message: "" });

  const [detailItem, setDetailItem] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelError, setCancelError] = useState("");
  const [cancelling, setCancelling] = useState(false);

  const requestIdRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const reqId = ++requestIdRef.current;

    async function loadReturns() {
      try {
        const data = await getMyReturns({ page, pageSize: 10 });
        if (cancelled || reqId !== requestIdRef.current) return;
        setReturnsList(Array.isArray(data?.results) ? data.results : []);
        setTotalCount(Number(data?.count || 0));
        setHasNext(Boolean(data?.next));
        setHasPrevious(Boolean(data?.previous));
        setError("");
      } catch (err) {
        if (cancelled || reqId !== requestIdRef.current) return;
        setError(getErrorMessage(err));
      } finally {
        if (!cancelled && reqId === requestIdRef.current) {
          setLoading(false);
        }
      }
    }

    loadReturns();

    return () => {
      cancelled = true;
    };
  }, [page, reloadToken]);

  const handleRefresh = () => {
    setLoading(true);
    setReloadToken((prev) => prev + 1);
  };

  const handlePageChange = (newPage) => {
    setLoading(true);
    setPage(newPage);
  };

  const openDetailModal = async (ret) => {
    setDetailItem(ret);
    setDetailLoading(true);
    try {
      const fresh = await getMyReturnDetail(ret.id);
      setDetailItem(fresh);
    } catch {
      // Keep list snapshot if detail fetch fails
    } finally {
      setDetailLoading(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget || cancelling) return;

    try {
      setCancelling(true);
      setCancelError("");
      const updated = await cancelMyReturn(cancelTarget.id);

      if (detailItem && detailItem.id === cancelTarget.id) {
        setDetailItem(updated);
      }
      setCancelTarget(null);
      setFeedback({
        type: "success",
        message: `Return request #${updated.id} cancelled.`,
      });
      setLoading(true);
      setReloadToken((prev) => prev + 1);
    } catch (err) {
      setCancelError(getErrorMessage(err));
    } finally {
      setCancelling(false);
    }
  };

  const startIndex = totalCount === 0 ? 0 : (page - 1) * 10 + 1;
  const endIndex = Math.min(page * 10, totalCount);

  return (
    <div className="min-h-screen bg-[#FFFAF3]">
      <CustomerNavbar />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[2px] text-[#F62440]">
              Returns & Refunds
            </p>
            <h1 className="mt-1 font-heading text-2xl font-bold text-[#171717] sm:text-3xl">
              My Return Requests
            </h1>
            <p className="mt-1 text-sm text-[#686868]">
              Track your return requests and Sneaks Wallet refund status.
            </p>
          </div>

          <Link
            to="/orders"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[#EAE4DC] bg-white px-4 text-sm font-semibold text-[#171717] transition hover:border-[#F62440] hover:text-[#F62440]"
          >
            <Package size={16} />
            My Orders
          </Link>
        </div>

        {feedback.message && (
          <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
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

        <div className="overflow-hidden rounded-2xl border border-[#EAE4DC] bg-white">
          {loading && returnsList.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-[#686868]">
              <LoaderCircle size={18} className="animate-spin text-[#F62440]" />
              Loading your return requests...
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
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
              <RotateCcw size={30} className="text-[#686868]" />
              <h2 className="font-heading text-lg font-bold text-[#171717]">
                No return requests yet
              </h2>
              <p className="max-w-md text-sm text-[#686868]">
                Eligible delivered orders can be returned within 7 days of
                delivery from your order details page.
              </p>
              <Link
                to="/orders"
                className="mt-1 rounded-lg bg-[#F62440] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#d91d36]"
              >
                Go to My Orders
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-[#EAE4DC]">
              {returnsList.map((ret) => {
                const showInspection =
                  ret.status === "received" || ret.status === "refunded";
                const isRefunded = ret.status === "refunded";

                return (
                  <div
                    key={ret.id}
                    className="flex flex-col gap-4 p-5 transition hover:bg-[#FFFAF3]/60 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-heading text-base font-bold text-[#171717]">
                          Return #{ret.id}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                            STATUS_BADGE_STYLES[ret.status] ||
                            "bg-stone-100 text-stone-700"
                          }`}
                        >
                          {ret.status}
                        </span>
                        {showInspection && (
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                              INSPECTION_BADGE_STYLES[ret.inspection_status] ||
                              "bg-stone-100 text-stone-700"
                            }`}
                          >
                            Inspection: {ret.inspection_status?.replace("_", " ")}
                          </span>
                        )}
                      </div>

                      <p className="font-medium text-[#171717]">
                        {ret.product_name}{" "}
                        <span className="text-sm font-normal text-[#686868]">
                          ({ret.size} / {ret.color}) • Qty: {ret.quantity}
                        </span>
                      </p>

                      <p className="text-xs text-[#686868]">
                        Order:{" "}
                        <Link
                          to={`/orders/${ret.order}`}
                          className="font-semibold text-[#171717] underline hover:text-[#F62440]"
                        >
                          {ret.order_number}
                        </Link>{" "}
                        • Reason:{" "}
                        {REASON_LABELS[ret.reason_category] ||
                          ret.reason_category}{" "}
                        • Requested {formatDate(ret.created_at)}
                      </p>
                    </div>

                    <div className="flex flex-col items-start gap-2 sm:items-end">
                      <div className="sm:text-right">
                        <p className="text-xs text-[#686868]">Refund Amount</p>
                        <p className="font-heading text-base font-bold text-[#171717]">
                          {formatCurrency(ret.refund_amount)}
                        </p>
                        {isRefunded && (
                          <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-green-700">
                            <Wallet size={12} />
                            Credited to Sneaks Wallet
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openDetailModal(ret)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#EAE4DC] bg-white px-3 text-xs font-semibold text-[#171717] hover:border-[#F62440] hover:text-[#F62440]"
                        >
                          <Eye size={14} />
                          Details
                        </button>

                        {ret.status === "requested" && (
                          <button
                            type="button"
                            onClick={() => {
                              setCancelError("");
                              setCancelTarget(ret);
                            }}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-semibold text-red-700 hover:bg-red-100"
                          >
                            Cancel Return
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {totalCount > 0 && (
            <div className="flex flex-col gap-3 border-t border-[#EAE4DC] bg-[#FFFAF3] px-5 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[#686868]">
                Showing{" "}
                <span className="font-semibold text-[#171717]">
                  {startIndex}
                </span>
                –
                <span className="font-semibold text-[#171717]">
                  {endIndex}
                </span>{" "}
                of{" "}
                <span className="font-semibold text-[#171717]">
                  {totalCount}
                </span>{" "}
                returns
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!hasPrevious || loading}
                  onClick={() => handlePageChange(page - 1)}
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#EAE4DC] bg-white px-3 text-sm font-semibold text-[#171717] disabled:opacity-40"
                >
                  <ChevronLeft size={15} />
                  Previous
                </button>
                <span className="px-2 text-xs font-semibold text-[#686868]">
                  Page {page}
                </span>
                <button
                  type="button"
                  disabled={!hasNext || loading}
                  onClick={() => handlePageChange(page + 1)}
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#EAE4DC] bg-white px-3 text-sm font-semibold text-[#171717] disabled:opacity-40"
                >
                  Next
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Detail Modal */}
      {detailItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#EAE4DC] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#EAE4DC] pb-4">
              <div>
                <h2 className="font-heading text-xl font-bold text-[#171717]">
                  Return #{detailItem.id}
                </h2>
                <p className="mt-1 text-xs text-[#686868]">
                  Order {detailItem.order_number} • Requested{" "}
                  {formatDateTime(detailItem.created_at)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                aria-label="Close return details"
                className="rounded-lg p-1.5 text-[#686868] hover:bg-[#FFFAF3]"
              >
                <X size={18} />
              </button>
            </div>

            {detailLoading && (
              <div className="mt-3 flex items-center gap-2 text-xs text-[#686868]">
                <LoaderCircle size={14} className="animate-spin" />
                Refreshing...
              </div>
            )}

            <div className="mt-4 space-y-4 text-sm">
              <div className="rounded-xl border border-[#EAE4DC] bg-[#FFFAF3] p-4">
                <p className="font-semibold text-[#171717]">
                  {detailItem.product_name}
                </p>
                <p className="mt-1 text-xs text-[#686868]">
                  SKU: {detailItem.product_sku || "N/A"} • Size:{" "}
                  {detailItem.size} • Color: {detailItem.color}
                </p>
                <p className="mt-2 text-xs text-[#686868]">
                  Returned Quantity:{" "}
                  <span className="font-semibold text-[#171717]">
                    {detailItem.quantity}
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                    STATUS_BADGE_STYLES[detailItem.status] ||
                    "bg-stone-100 text-stone-700"
                  }`}
                >
                  Status: {detailItem.status}
                </span>
                {(detailItem.status === "received" ||
                  detailItem.status === "refunded") && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                      INSPECTION_BADGE_STYLES[detailItem.inspection_status] ||
                      "bg-stone-100 text-stone-700"
                    }`}
                  >
                    Inspection: {detailItem.inspection_status?.replace("_", " ")}
                  </span>
                )}
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#686868]">
                  Reason (
                  {REASON_LABELS[detailItem.reason_category] ||
                    detailItem.reason_category}
                  )
                </p>
                <p className="mt-1 text-[#171717]">{detailItem.reason}</p>
              </div>
              {detailItem.status === "rejected" && detailItem.rejection_reason && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-red-700">
                    Rejection Reason
                  </p>
                  <p className="mt-1 text-sm text-red-900">
                    {detailItem.rejection_reason}
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between rounded-xl border border-[#EAE4DC] p-4">
                <div>
                  <p className="text-xs text-[#686868]">Refund Amount</p>
                  <p className="font-heading text-lg font-bold text-[#F62440]">
                    {formatCurrency(detailItem.refund_amount)}
                  </p>
                </div>
                {detailItem.status === "refunded" ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-700">
                    <Wallet size={13} />
                    Credited to Sneaks Wallet
                  </span>
                ) : (
                  <span className="text-xs text-[#686868]">
                    Refunds are credited to Sneaks Wallet after inspection
                  </span>
                )}
              </div>

              {detailItem.received_at && (
                <p className="text-xs text-[#686868]">
                  Received on {formatDateTime(detailItem.received_at)}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Cancel Return Confirmation Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#EAE4DC] bg-white p-6 shadow-xl">
            <h3 className="font-heading text-lg font-bold text-[#171717]">
              Cancel Return #{cancelTarget.id}?
            </h3>
            <p className="mt-2 text-sm text-[#686868]">
              Are you sure you want to cancel your return request for{" "}
              <span className="font-semibold text-[#171717]">
                {cancelTarget.product_name}
              </span>
              ?
            </p>

            {cancelError && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {cancelError}
              </div>
            )}

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={cancelling}
                onClick={() => setCancelTarget(null)}
                className="h-10 rounded-lg border border-[#EAE4DC] bg-white px-4 text-sm font-semibold text-[#686868] hover:text-[#171717] disabled:opacity-50"
              >
                Keep Request
              </button>
              <button
                type="button"
                disabled={cancelling}
                onClick={handleConfirmCancel}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#F62440] px-4 text-sm font-semibold text-white hover:bg-[#d91d36] disabled:opacity-50"
              >
                {cancelling && (
                  <LoaderCircle size={15} className="animate-spin" />
                )}
                Confirm Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      <CustomerFooter />
    </div>
  );
}

export default MyReturnsPage;
