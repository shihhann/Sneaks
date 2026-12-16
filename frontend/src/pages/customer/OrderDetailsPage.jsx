import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import {
  ArrowLeft,
  Package,
  MapPin,
  CreditCard,
  X,
  AlertTriangle,
  Check,
  RotateCcw,
  LoaderCircle,
  Download,
} from "lucide-react";

import CustomerNavbar from "../../components/customer/CustomerNavbar";
import CustomerFooter from "../../components/customer/CustomerFooter";
import { getOrderDetails, cancelOrder, downloadOrderInvoice } from "../../services/orderService";
import {
  createReturnRequest,
  getMyReturns,
} from "../../services/returnService";

const statusStyles = {
  pending: "bg-amber-100 text-amber-700",
  confirmed: "bg-blue-100 text-blue-700",
  processing: "bg-amber-100 text-amber-700",
  shipped: "bg-sky-100 text-sky-700",
  out_for_delivery: "bg-violet-100 text-violet-700",
  delivered: "bg-green-100 text-green-700",
  cancelled: "bg-red-100 text-red-700",
};

const trackingSteps = [
  { key: "pending", label: "Order Placed" },
  { key: "confirmed", label: "Confirmed" },
  { key: "processing", label: "Processing" },
  { key: "shipped", label: "Shipped" },
  { key: "out_for_delivery", label: "Out for Delivery" },
  { key: "delivered", label: "Delivered" },
];

const formatPrice = (amount) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(amount || 0));

const formatDate = (date) => {
  if (!date) return "N/A";

  return new Date(date).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
};

const formatDateTime = (date) => {
  if (!date) return "";

  return new Date(date).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const returnStatusStyles = {
  requested: "bg-amber-100 text-amber-700",
  approved: "bg-blue-100 text-blue-700",
  rejected: "bg-red-100 text-red-700",
  cancelled: "bg-stone-100 text-stone-600",
  received: "bg-violet-100 text-violet-700",
  refunded: "bg-green-100 text-green-700",
};

const RETURN_REASONS = [
  { value: "size_fit", label: "Size / Fit" },
  { value: "wrong_item", label: "Wrong Item" },
  { value: "damaged_defective", label: "Damaged / Defective" },
  { value: "other", label: "Other" },
];

const ACTIVE_RETURN_STATUSES = [
  "requested",
  "approved",
  "received",
  "refunded",
];

const OPEN_RETURN_STATUSES = ["requested", "approved", "received"];

function extractReturnErrorMessage(err) {
  const data = err?.response?.data;
  if (!data) return "Unable to submit return request. Please try again.";
  if (typeof data.detail === "string") return data.detail;
  if (Array.isArray(data)) return data.join(" ");
  return Object.entries(data)
    .map(([field, msgs]) => {
      const msg = Array.isArray(msgs) ? msgs.join(" ") : String(msgs);
      return field === "detail" || field === "non_field_errors"
        ? msg
        : `${field}: ${msg}`;
    })
    .join(" ");
}

function OrderDetailsPage() {
  const { orderId } = useParams();

  const [order, setOrder] = useState(null);
  const [orderReturns, setOrderReturns] = useState([]);
  const [isWithinReturnWindow, setIsWithinReturnWindow] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancellationReason, setCancellationReason] = useState("");
  const [downloadingInvoice, setDownloadingInvoice] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);

  const [returnModalItem, setReturnModalItem] = useState(null);
  const [returnRemainingQty, setReturnRemainingQty] = useState(1);
  const [returnQuantity, setReturnQuantity] = useState(1);
  const [returnCategory, setReturnCategory] = useState("size_fit");
  const [returnReason, setReturnReason] = useState("");
  const [returnError, setReturnError] = useState("");
  const [isSubmittingReturn, setIsSubmittingReturn] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const fetchOrder = async () => {
      try {
        const fetchAllOrderReturns = async () => {
          const collected = [];
          let page = 1;
          while (true) {
            const pageData = await getMyReturns({
              page,
              pageSize: 50,
              order: orderId,
            });
            const rows = Array.isArray(pageData?.results)
              ? pageData.results
              : Array.isArray(pageData)
                ? pageData
                : [];
            collected.push(...rows);
            if (!pageData?.next || rows.length === 0 || page >= 20) {
              break;
            }
            page += 1;
          }
          return collected;
        };

        const [orderData, allReturns] = await Promise.all([
          getOrderDetails(orderId),
          fetchAllOrderReturns().catch(() => []),
        ]);
        if (cancelled) return;
        setOrder(orderData);
        const deliveredTs = orderData?.delivered_at
          ? new Date(orderData.delivered_at).getTime()
          : null;
        const deadlineTs = deliveredTs
          ? deliveredTs + 7 * 24 * 60 * 60 * 1000
          : null;
        setIsWithinReturnWindow(
          deadlineTs !== null &&
            !Number.isNaN(deadlineTs) &&
            Date.now() <= deadlineTs
        );
        setOrderReturns(
          allReturns.filter((r) => Number(r.order) === Number(orderData?.id))
        );
        setError("");
      } catch (err) {
        if (cancelled) return;
        setError(
          err.response?.data?.detail || "Unable to load order details."
        );
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    fetchOrder();

    return () => {
      cancelled = true;
    };
  }, [orderId]);

  const handleCancelOrder = async () => {
    if (isCancelling) return;
    try {
      setIsCancelling(true);
      setActionError("");

      const updatedOrder = await cancelOrder(
        order.id,
        cancellationReason.trim()
      );

      setOrder(updatedOrder);
      setCancellationReason("");
      setShowCancelModal(false);
    } catch (err) {
      setActionError(
        err.response?.data?.detail ||
        err.response?.data?.cancellation_reason?.[0] ||
        err.response?.data?.[0] ||
        "Unable to cancel this order."
      );
    } finally {
      setIsCancelling(false);
    }
  };

  const handleDownloadInvoice = async () => {
    if (!order || downloadingInvoice) return;
    try {
      setDownloadingInvoice(true);
      setActionError("");
      await downloadOrderInvoice(order.id, { orderNumber: order.order_number });
    } catch (err) {
      setActionError(
        err.response?.data?.detail || "Unable to download invoice right now."
      );
    } finally {
      setDownloadingInvoice(false);
    }
  };

  const orderStatus = order?.order_status?.toLowerCase() || "";
  const canCancel = ["pending", "confirmed"].includes(orderStatus);

  const isPaidOrder = order?.payment_status?.toLowerCase() === "paid";
  const isOrderReturnEligible =
    orderStatus === "delivered" && isWithinReturnWindow && isPaidOrder;

  const openReturnModal = (item, remainingQty) => {
    setReturnModalItem(item);
    setReturnRemainingQty(remainingQty);
    setReturnQuantity(1);
    setReturnCategory("size_fit");
    setReturnReason("");
    setReturnError("");
  };

  const closeReturnModal = () => {
    if (isSubmittingReturn) return;
    setReturnModalItem(null);
    setReturnError("");
  };

  const handleSubmitReturn = async (e) => {
    e.preventDefault();
    if (!returnModalItem || isSubmittingReturn) return;

    if (!returnReason.trim()) {
      setReturnError("Please enter a return reason.");
      return;
    }

    try {
      setIsSubmittingReturn(true);
      setReturnError("");

      const created = await createReturnRequest({
        order_item_id: returnModalItem.id,
        quantity: Number(returnQuantity),
        reason_category: returnCategory,
        reason: returnReason.trim(),
      });

      const returnsData = await getMyReturns({ page: 1, pageSize: 50 }).catch(
        () => null
      );
      if (returnsData && Array.isArray(returnsData.results)) {
        setOrderReturns(
          returnsData.results.filter(
            (r) => Number(r.order) === Number(order.id)
          )
        );
      } else if (created) {
        setOrderReturns((prev) => [created, ...prev]);
      }

      setReturnModalItem(null);
      setActionSuccess(
        `Return request #${created?.id || ""} submitted successfully.`
      );
    } catch (err) {
      setReturnError(extractReturnErrorMessage(err));
    } finally {
      setIsSubmittingReturn(false);
    }
  };

  const currentTrackingIndex = trackingSteps.findIndex(
    (step) => step.key === orderStatus
  );

  return (
    <div className="min-h-screen bg-[#FFFAF3]">
      <CustomerNavbar />

      <main className="mx-auto min-h-[70vh] max-w-[1100px] px-5 pb-16 pt-10 sm:px-8">
        <Link
          to="/orders"
          className="mb-7 inline-flex items-center gap-2 text-sm font-medium text-[#686868] transition hover:text-[#F62440]"
        >
          <ArrowLeft size={17} />
          Back to My Orders
        </Link>

        {/* Loading */}
        {isLoading && (
          <div className="flex min-h-[300px] items-center justify-center">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#EAE4DC] border-t-[#F62440]" />
          </div>
        )}

        {/* Error */}
        {!isLoading && error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-8 text-center">
            <p className="text-sm text-red-700">{error}</p>

            <Link
              to="/orders"
              className="mt-5 inline-block text-sm font-semibold text-[#F62440]"
            >
              Return to My Orders
            </Link>
          </div>
        )}

        {!isLoading && order && (
          <>
            {/* Header */}
            <section className="mb-7 flex flex-wrap items-start justify-between gap-5">
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-[2px] text-[#F62440]">
                  Order information
                </p>

                <h1 className="font-heading text-2xl font-bold text-[#171717] sm:text-3xl">
                  Order #{order.order_number}
                </h1>

                <p className="mt-2 text-sm text-[#686868]">
                  Placed on {formatDate(order.created_at)}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {order.payment_method === "razorpay" &&
                  order.payment_status === "pending" &&
                  orderStatus === "pending" && (
                    <Link
                      to={`/checkout?retry_order=${order.id}`}
                      state={{ retryOrderId: order.id }}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#F62440] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#dc1d36]"
                    >
                      <CreditCard size={14} />
                      Retry Payment
                    </Link>
                  )}

                <button
                  type="button"
                  onClick={handleDownloadInvoice}
                  disabled={downloadingInvoice}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#EAE4DC] bg-white px-4 py-2 text-xs font-semibold text-[#171717] transition hover:border-[#F62440] hover:text-[#F62440] disabled:opacity-50"
                >
                  <Download size={14} />
                  {downloadingInvoice ? "Downloading..." : "Download Invoice"}
                </button>

                <span
                  className={`rounded-full px-5 py-2 text-xs font-semibold capitalize ${statusStyles[orderStatus] || "bg-gray-100 text-gray-700"
                    }`}
                >
                  {orderStatus.replace(/_/g, " ")}
                </span>
              </div>
            </section>

            {/* Cancellation Error */}
            {actionError && (
              <div className="mb-6 flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4">
                <p className="text-sm text-red-700">{actionError}</p>

                <button
                  type="button"
                  onClick={() => setActionError("")}
                  aria-label="Dismiss error"
                >
                  <X size={17} className="text-red-600" />
                </button>
              </div>
            )}

            {actionSuccess && (
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-green-200 bg-green-50 p-4">
                <p className="text-sm text-green-700">{actionSuccess}</p>
                <div className="flex items-center gap-3">
                  <Link
                    to="/returns"
                    className="text-sm font-semibold text-green-800 underline"
                  >
                    View My Returns
                  </Link>
                  <button
                    type="button"
                    onClick={() => setActionSuccess("")}
                    aria-label="Dismiss success"
                  >
                    <X size={17} className="text-green-700" />
                  </button>
                </div>
              </div>
            )}

            {/* Products */}
            <section className="mb-6 rounded-xl border border-[#EAE4DC] bg-white p-5 sm:p-7">
              <h2 className="mb-6 font-heading text-lg font-bold text-[#171717]">
                Ordered Items
              </h2>

              <div className="divide-y divide-[#EAE4DC]">
                {order.items?.map((item) => {
                  const itemReturns = orderReturns.filter(
                    (r) => Number(r.order_item) === Number(item.id)
                  );
                  const usedQty = itemReturns
                    .filter((r) => ACTIVE_RETURN_STATUSES.includes(r.status))
                    .reduce((sum, r) => sum + Number(r.quantity || 0), 0);
                  const remainingQty = Math.max(
                    0,
                    Number(item.quantity || 0) - usedQty
                  );
                  const hasOpenReturn = itemReturns.some((r) =>
                    OPEN_RETURN_STATUSES.includes(r.status)
                  );

                  return (
                    <div
                      key={item.id}
                      className="flex flex-col gap-4 py-5 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
                    >
                      {item.product_image ? (
                        <img
                          src={item.product_image}
                          alt={item.product_name}
                          className="h-24 w-24 rounded-lg bg-[#F3EEE7] object-contain"
                        />
                      ) : (
                        <div className="flex h-24 w-24 items-center justify-center rounded-lg bg-[#F3EEE7]">
                          <Package size={28} className="text-[#929292]" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <h3 className="font-semibold text-[#171717]">
                          {item.product_name}
                        </h3>

                        <p className="mt-2 text-sm text-[#686868]">
                          SKU: {item.product_sku || "N/A"}
                        </p>

                        <p className="mt-1 text-sm text-[#686868]">
                          Size: {item.size || "N/A"} · Color: {item.color || "N/A"}
                        </p>

                        <p className="mt-1 text-sm text-[#686868]">
                          Quantity: {item.quantity}
                          {orderStatus === "delivered" && usedQty > 0 && (
                            <span className="ml-2 text-xs text-[#686868]">
                              ({remainingQty} returnable remaining)
                            </span>
                          )}
                        </p>

                        {itemReturns.length > 0 && (
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            {itemReturns.map((ret) => (
                              <Link
                                key={ret.id}
                                to="/returns"
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                                  returnStatusStyles[ret.status] ||
                                  "bg-stone-100 text-stone-700"
                                }`}
                              >
                                Return #{ret.id} (Qty {ret.quantity}):{" "}
                                {ret.status}
                              </Link>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col items-start gap-2 sm:items-end sm:text-right">
                        <div>
                          <p className="text-xs text-[#686868]">Unit price</p>

                          <p className="mt-1 font-semibold text-[#171717]">
                            {formatPrice(item.unit_price)}
                          </p>

                          <p className="mt-2 text-sm font-bold text-[#171717]">
                            {formatPrice(item.line_total)}
                          </p>
                        </div>

                        {isOrderReturnEligible &&
                          !hasOpenReturn &&
                          remainingQty > 0 && (
                            <button
                              type="button"
                              onClick={() => openReturnModal(item, remainingQty)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#EAE4DC] bg-[#FFFAF3] px-3 py-1.5 text-xs font-semibold text-[#171717] transition hover:border-[#F62440] hover:text-[#F62440]"
                            >
                              <RotateCcw size={13} />
                              Request Return
                            </button>
                          )}

                        {orderStatus === "delivered" &&
                          !isPaidOrder &&
                          order?.payment_method === "cod" && (
                            <p className="text-xs text-[#686868]">
                              Return available once COD payment is marked paid
                            </p>
                          )}

                        {orderStatus === "delivered" &&
                          isPaidOrder &&
                          !isWithinReturnWindow &&
                          remainingQty > 0 &&
                          !hasOpenReturn && (
                            <p className="text-xs text-[#686868]">
                              7-day return window closed
                            </p>
                          )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Order Tracking - Horizontal */}
            <section className="mb-6 rounded-xl border border-[#EAE4DC] bg-white p-5 sm:p-7">
              <div className="mb-8">
                <p className="text-xs font-semibold uppercase tracking-[2px] text-[#F62440]">
                  Order Updates
                </p>

                <h2 className="mt-2 font-heading text-xl font-bold text-[#171717]">
                  Track Your Order
                </h2>

                <p className="mt-2 text-sm text-[#686868]">
                  Follow your order journey from placement to delivery.
                </p>
              </div>

              {orderStatus === "cancelled" ? (
                <div className="rounded-xl border border-red-200 bg-red-50 p-5">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-red-100">
                      <X size={22} className="text-red-600" />
                    </div>

                    <div>
                      <h3 className="font-semibold text-red-700">
                        Order Cancelled
                      </h3>

                      <p className="mt-1 text-sm text-red-600">
                        This order has been cancelled.
                      </p>
                    </div>
                  </div>

                  {order.cancelled_at && (
                    <p className="mt-4 border-t border-red-200 pt-3 text-xs text-red-600">
                      Cancelled on {formatDateTime(order.cancelled_at)}
                    </p>
                  )}
                </div>
              ) : (
                <>
                  {/* Horizontal Timeline */}
                  <div className="overflow-x-auto pb-3">
                    <div className="min-w-[650px] px-3">
                      <div className="relative">
                        {/* Background line */}
                        <div className="absolute left-0 right-0 top-5 h-1 -translate-y-1/2 rounded-full bg-[#EAE4DC]" />

                        {/* Completed line */}
                        <div
                          className="absolute left-0 top-5 h-1 -translate-y-1/2 rounded-full bg-[#F62440] transition-all duration-500"
                          style={{
                            width:
                              currentTrackingIndex <= 0
                                ? "0%"
                                : `${(currentTrackingIndex /
                                  (trackingSteps.length - 1)) *
                                100
                                }%`,
                          }}
                        />

                        <div className="relative flex justify-between">
                          {trackingSteps.map((step, index) => {
                            const isCompleted =
                              currentTrackingIndex >= 0 &&
                              index <= currentTrackingIndex;

                            const isCurrent = index === currentTrackingIndex;

                            return (
                              <div
                                key={step.key}
                                className="flex w-24 flex-col items-center text-center"
                              >
                                <div
                                  className={`z-10 flex h-10 w-10 items-center justify-center rounded-full border-2 transition-colors duration-300 ${isCompleted
                                      ? "border-[#F62440] bg-[#F62440] text-white"
                                      : "border-[#EAE4DC] bg-white text-[#929292]"
                                    }`}
                                >
                                  {isCompleted ? (
                                    <Check size={19} strokeWidth={3} />
                                  ) : (
                                    <span className="text-sm font-semibold">
                                      {index + 1}
                                    </span>
                                  )}
                                </div>

                                <h3
                                  className={`mt-4 text-xs font-semibold sm:text-sm ${isCurrent
                                      ? "text-[#F62440]"
                                      : isCompleted
                                        ? "text-[#171717]"
                                        : "text-[#929292]"
                                    }`}
                                >
                                  {step.label}
                                </h3>

                                <p className="mt-2 text-[11px] text-[#929292]">
                                  {isCurrent
                                    ? "Current Status"
                                    : isCompleted
                                      ? "Completed"
                                      : "Pending"}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Tracking Dates */}
                  <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-t border-[#EAE4DC] pt-5">
                    <div>
                      <p className="text-xs text-[#686868]">Order Placed</p>

                      <p className="mt-1 text-sm font-semibold text-[#171717]">
                        {formatDateTime(order.placed_at || order.created_at)}
                      </p>
                    </div>

                    {order.delivered_at && (
                      <div>
                        <p className="text-xs text-[#686868]">Delivered On</p>

                        <p className="mt-1 text-sm font-semibold text-[#171717]">
                          {formatDateTime(order.delivered_at)}
                        </p>
                      </div>
                    )}

                    <div>
                      <p className="text-xs text-[#686868]">
                        Last Order Update
                      </p>

                      <p className="mt-1 text-sm font-semibold text-[#171717]">
                        {formatDateTime(order.updated_at) || "N/A"}
                      </p>
                    </div>
                  </div>
                </>
              )}
            </section>

            {/* Shipping and Payment */}
            <div className="mb-6 grid gap-6 md:grid-cols-2">
              <section className="rounded-xl border border-[#EAE4DC] bg-white p-6">
                <div className="mb-5 flex items-center gap-3">
                  <MapPin size={19} className="text-[#F62440]" />

                  <h2 className="font-heading font-bold text-[#171717]">
                    Shipping Address
                  </h2>
                </div>

                <p className="font-semibold text-[#171717]">
                  {order.shipping_full_name}
                </p>

                <p className="mt-2 text-sm leading-6 text-[#686868]">
                  {order.shipping_phone}
                  <br />
                  {order.shipping_address_line_1}

                  {order.shipping_address_line_2 && (
                    <>
                      <br />
                      {order.shipping_address_line_2}
                    </>
                  )}

                  {order.shipping_landmark && (
                    <>
                      <br />
                      {order.shipping_landmark}
                    </>
                  )}

                  <br />
                  {order.shipping_city}, {order.shipping_state}
                  <br />
                  {order.shipping_postal_code}, {order.shipping_country}
                </p>
              </section>

              <section className="rounded-xl border border-[#EAE4DC] bg-white p-6">
                <div className="mb-5 flex items-center gap-3">
                  <CreditCard size={19} className="text-[#F62440]" />

                  <h2 className="font-heading font-bold text-[#171717]">
                    Payment Information
                  </h2>
                </div>

                <p className="text-sm text-[#686868]">Payment Method</p>

                <p className="mt-2 font-semibold text-[#171717]">
                  {order.payment_method === "cod"
                    ? "Cash on Delivery"
                    : order.payment_method === "wallet"
                      ? "Sneaks Wallet"
                      : order.payment_method === "razorpay"
                        ? "Razorpay"
                        : order.payment_method || "N/A"}
                </p>

                <p className="mt-4 text-sm text-[#686868]">Payment Status</p>

                <p className="mt-2 font-semibold capitalize text-[#171717]">
                  {order.payment_status}
                </p>

                <div className="mt-5 border-t border-[#EAE4DC] pt-4">
                  <div className="flex justify-between py-2 text-sm">
                    <span className="text-[#686868]">Subtotal</span>
                    <span className="font-medium text-[#171717]">
                      {formatPrice(order.subtotal)}
                    </span>
                  </div>

                  <div className="flex justify-between py-2 text-sm">
                    <span className="text-[#686868]">Discount</span>
                    <span className="font-medium text-[#171717]">
                      - {formatPrice(order.discount_amount)}
                    </span>
                  </div>

                  <div className="flex justify-between py-2 text-sm">
                    <span className="text-[#686868]">Shipping Fee</span>
                    <span className="font-medium text-[#171717]">
                      {formatPrice(order.shipping_fee)}
                    </span>
                  </div>

                  <div className="flex justify-between py-2 text-sm">
                    <span className="text-[#686868]">Tax</span>
                    <span className="font-medium text-[#171717]">
                      {formatPrice(order.tax_amount)}
                    </span>
                  </div>

                  <div className="mt-3 flex justify-between border-t border-[#EAE4DC] pt-4">
                    <span className="font-bold text-[#171717]">Total</span>
                    <span className="text-lg font-bold text-[#F62440]">
                      {formatPrice(order.total_amount)}
                    </span>
                  </div>

                  {Number(order.wallet_amount_used || 0) > 0 && (
                    <div className="mt-2 flex justify-between text-sm">
                      <span className="text-[#686868]">Wallet Used</span>
                      <span className="font-medium text-emerald-700">
                        - {formatPrice(order.wallet_amount_used)}
                      </span>
                    </div>
                  )}

                  {order.payable_amount !== undefined &&
                    order.payable_amount !== null && (
                      <div className="mt-2 flex justify-between text-sm">
                        <span className="font-semibold text-[#171717]">
                          Payable Amount
                        </span>
                        <span className="font-bold text-[#171717]">
                          {formatPrice(order.payable_amount)}
                        </span>
                      </div>
                    )}
                </div>
              </section>
            </div>

            {/* Order Notes */}
            {order.notes && (
              <section className="mb-6 rounded-xl border border-[#EAE4DC] bg-white p-6">
                <h2 className="font-semibold text-[#171717]">Order Notes</h2>
                <p className="mt-2 text-sm text-[#686868]">{order.notes}</p>
              </section>
            )}

            {/* Cancellation Reason */}
            {order.cancellation_reason && (
              <section className="mb-6 rounded-xl border border-red-200 bg-red-50 p-6">
                <h2 className="font-semibold text-red-700">
                  Cancellation Reason
                </h2>

                <p className="mt-2 text-sm text-red-600">
                  {order.cancellation_reason}
                </p>
              </section>
            )}

            {/* Actions */}
            <div className="flex flex-wrap justify-end gap-3">
              {canCancel && (
                <button
                  type="button"
                  onClick={() => setShowCancelModal(true)}
                  disabled={isCancelling}
                  className="rounded-md bg-[#F62440] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#D91D36] disabled:opacity-60"
                >
                  Cancel Order
                </button>
              )}

              <Link
                to="/orders"
                className="rounded-md border border-[#EAE4DC] bg-white px-6 py-3 text-sm font-semibold text-[#171717] transition hover:border-[#F62440] hover:text-[#F62440]"
              >
                Back to My Orders
              </Link>
            </div>
          </>
        )}
      </main>

      {/* Cancel Confirmation Modal */}
      {showCancelModal && order && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 px-4 py-6"
          onClick={() => {
            if (!isCancelling) setShowCancelModal(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-order-title"
            className="relative w-full max-w-md rounded-2xl border border-[#EAE4DC] bg-white p-6 shadow-xl sm:p-8"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowCancelModal(false)}
              disabled={isCancelling}
              aria-label="Close confirmation"
              className="absolute right-5 top-5 rounded-full p-2 text-[#686868] transition hover:bg-[#F3EEE7] hover:text-[#171717] disabled:opacity-50"
            >
              <X size={19} />
            </button>

            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-red-50">
              <AlertTriangle size={28} className="text-[#F62440]" />
            </div>

            <h2
              id="cancel-order-title"
              className="mt-5 text-center font-heading text-xl font-bold text-[#171717]"
            >
              Cancel This Order?
            </h2>

            <p className="mt-3 text-center text-sm leading-6 text-[#686868]">
              Are you sure you want to cancel this order? This action cannot
              be undone.
            </p>

            <div className="mt-5 rounded-lg bg-[#FFFAF3] px-4 py-3 text-center">
              <p className="text-xs text-[#686868]">Order Number</p>

              <p className="mt-1 break-all text-sm font-semibold text-[#171717]">
                {order.order_number}
              </p>
            </div>

            <div className="mt-4">
              <label
                htmlFor="cancellation-reason-input"
                className="block text-xs font-semibold text-[#686868]"
              >
                Reason for cancellation (optional)
              </label>
              <textarea
                id="cancellation-reason-input"
                rows={3}
                maxLength={1000}
                value={cancellationReason}
                onChange={(e) => {
                  setCancellationReason(e.target.value);
                  setActionError("");
                }}
                placeholder="Tell us why you are cancelling this order..."
                disabled={isCancelling}
                className="mt-1.5 w-full rounded-lg border border-[#EAE4DC] bg-[#FFFAF3] p-3 text-sm text-[#171717] outline-none focus:border-[#F62440]"
              />
            </div>

            {actionError && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {actionError}
              </div>
            )}

            <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => setShowCancelModal(false)}
                disabled={isCancelling}
                className="flex-1 rounded-lg border border-[#EAE4DC] px-5 py-3 text-sm font-semibold text-[#171717] transition hover:bg-[#F3EEE7] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Keep Order
              </button>

              <button
                type="button"
                onClick={handleCancelOrder}
                disabled={isCancelling}
                className="flex-1 rounded-lg bg-[#F62440] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#D91D36] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isCancelling ? "Cancelling..." : "Yes, Cancel Order"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Return Request Modal */}
      {returnModalItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="request-return-title"
        >
          <form
            onSubmit={handleSubmitReturn}
            className="relative w-full max-w-md rounded-2xl border border-[#EAE4DC] bg-white p-6 shadow-xl"
          >
            <button
              type="button"
              onClick={closeReturnModal}
              disabled={isSubmittingReturn}
              aria-label="Close return modal"
              className="absolute right-4 top-4 rounded-full p-2 text-[#686868] hover:bg-[#F3EEE7] hover:text-[#171717] disabled:opacity-50"
            >
              <X size={18} />
            </button>

            <h2
              id="request-return-title"
              className="font-heading text-xl font-bold text-[#171717]"
            >
              Request Return
            </h2>
            <p className="mt-1 text-xs text-[#686868]">
              Approved returns are refunded directly to your Sneaks Wallet after
              inspection.
            </p>

            <div className="mt-4 flex items-center gap-3 rounded-xl border border-[#EAE4DC] bg-[#FFFAF3] p-3">
              {returnModalItem.product_image ? (
                <img
                  src={returnModalItem.product_image}
                  alt={returnModalItem.product_name}
                  className="h-14 w-14 rounded-lg bg-[#F3EEE7] object-contain"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-lg bg-[#F3EEE7]">
                  <Package size={20} className="text-[#929292]" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-[#171717]">
                  {returnModalItem.product_name}
                </p>
                <p className="text-xs text-[#686868]">
                  Size: {returnModalItem.size} · Color: {returnModalItem.color}
                </p>
                <p className="text-xs text-[#686868]">
                  Returnable quantity: {returnRemainingQty}
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="return-quantity"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#686868]"
                >
                  Quantity *
                </label>
                <select
                  id="return-quantity"
                  value={returnQuantity}
                  onChange={(e) => setReturnQuantity(Number(e.target.value))}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#EAE4DC] bg-[#FFFAF3] px-3 text-sm text-[#171717] focus:border-[#F62440] focus:outline-none"
                >
                  {Array.from(
                    { length: returnRemainingQty },
                    (_, idx) => idx + 1
                  ).map((qty) => (
                    <option key={qty} value={qty}>
                      {qty}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="return-category"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#686868]"
                >
                  Reason Category *
                </label>
                <select
                  id="return-category"
                  value={returnCategory}
                  onChange={(e) => setReturnCategory(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#EAE4DC] bg-[#FFFAF3] px-3 text-sm text-[#171717] focus:border-[#F62440] focus:outline-none"
                >
                  {RETURN_REASONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="return-reason"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#686868]"
                >
                  Reason Description *
                </label>
                <textarea
                  id="return-reason"
                  rows={3}
                  maxLength={2000}
                  value={returnReason}
                  onChange={(e) => {
                    setReturnReason(e.target.value);
                    setReturnError("");
                  }}
                  placeholder="Describe why you are returning this item..."
                  className="mt-1.5 w-full rounded-lg border border-[#EAE4DC] bg-[#FFFAF3] p-3 text-sm text-[#171717] focus:border-[#F62440] focus:outline-none"
                  required
                />
              </div>
            </div>

            {returnError && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {returnError}
              </div>
            )}

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={closeReturnModal}
                disabled={isSubmittingReturn}
                className="h-10 rounded-lg border border-[#EAE4DC] bg-white px-4 text-sm font-semibold text-[#686868] hover:text-[#171717] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmittingReturn}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#F62440] px-4 text-sm font-semibold text-white hover:bg-[#d91d36] disabled:opacity-50"
              >
                {isSubmittingReturn && (
                  <LoaderCircle size={15} className="animate-spin" />
                )}
                Submit Return
              </button>
            </div>
          </form>
        </div>
      )}

      <CustomerFooter />
    </div>
  );
}

export default OrderDetailsPage;