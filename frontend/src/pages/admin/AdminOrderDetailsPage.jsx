import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import {
    ArrowLeft,
    Package,
    UserRound,
    Mail,
    Phone,
    MapPin,
    CreditCard,
    CalendarDays,
    Truck,
    CheckCircle2,
    Clock,
    XCircle,
    LoaderCircle,
    RefreshCw,
    AlertTriangle,
    Save,
    ShoppingBag,
    Receipt,
    Download,
} from "lucide-react";

import {
    getAdminOrderDetails,
    updateAdminOrderStatus,
    markCODOrderAsPaid,
    downloadOrderInvoice,
} from "../../services/orderService";

const STATUS_FLOW = [
    "pending",
    "confirmed",
    "processing",
    "shipped",
    "out_for_delivery",
    "delivered",
];

const STATUS_LABELS = {
    pending: "Pending",
    confirmed: "Confirmed",
    processing: "Processing",
    shipped: "Shipped",
    out_for_delivery: "Out for Delivery",
    delivered: "Delivered",
    cancelled: "Cancelled",
};

const PROGRESSION_STATUSES = [
    "pending",
    "confirmed",
    "processing",
    "shipped",
    "out_for_delivery",
    "delivered",
];

function getAllowedNextStatuses(order) {
    if (!order) return [];

    if (
        order.order_status === "delivered" ||
        order.order_status === "cancelled"
    ) {
        return [];
    }

    const currentIndex = PROGRESSION_STATUSES.indexOf(order.order_status);
    if (currentIndex === -1) return [];

    const forwardStatuses = PROGRESSION_STATUSES.slice(currentIndex + 1);

    const isZeroAmountCouponOrder =
        Number(order.payable_amount || 0) === 0 &&
        Number(order.wallet_amount_used || 0) === 0;
    const canAdminCancel =
        order.payment_status !== "paid" ||
        order.payment_method === "wallet" ||
        order.payment_method === "razorpay" ||
        isZeroAmountCouponOrder;

    if (canAdminCancel) {
        return [...forwardStatuses, "cancelled"];
    }

    return forwardStatuses;
}

function formatPrice(value) {
    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2,
    }).format(Number(value || 0));
}

function formatDate(value) {
    if (!value) return "Not available";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "Not available";

    return date.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
}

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

function InfoItem({ icon: Icon, label, value }) {
    return (
        <div className="flex items-start gap-3">
            <div className="rounded-lg bg-[#F3EEE7] p-2">
                <Icon size={17} className="text-[#686868]" />
            </div>

            <div className="min-w-0">
                <p className="text-xs text-[#686868]">{label}</p>

                <p className="mt-1 break-words text-sm font-medium text-[#171717]">
                    {value || "Not provided"}
                </p>
            </div>
        </div>
    );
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

    return (
        <span
            className={`inline-flex items-center rounded-full px-3 py-1.5 text-xs font-semibold ${styles[status] || "bg-[#F3EEE7] text-[#686868]"
                }`}
        >
            {STATUS_LABELS[status] || status || "Unknown"}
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

    const labels = {
        pending: "Pending",
        paid: "Paid",
        failed: "Failed",
        refunded: "Refunded",
    };

    return (
        <span
            className={`inline-flex items-center rounded-full px-3 py-1.5 text-xs font-semibold ${styles[status] || "bg-[#F3EEE7] text-[#686868]"
                }`}
        >
            {labels[status] || status || "Unknown"}
        </span>
    );
}

function SectionCard({ title, description, icon: Icon, children }) {
    return (
        <section className="rounded-2xl border border-[#EAE4DC] bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-6 flex items-center gap-3">
                <div className="rounded-xl bg-[#FFF0F1] p-2.5">
                    <Icon size={19} className="text-[#F62440]" />
                </div>

                <div>
                    <h3 className="text-base font-bold text-[#171717]">
                        {title}
                    </h3>

                    {description && (
                        <p className="mt-1 text-xs text-[#806F68]">
                            {description}
                        </p>
                    )}
                </div>
            </div>

            {children}
        </section>
    );
}

function AdminOrderDetailsPage() {
    const { orderId } = useParams();
    const navigate = useNavigate();

    const [order, setOrder] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [selectedStatus, setSelectedStatus] = useState("");
    const [showStatusModal, setShowStatusModal] = useState(false);
    const [statusLoading, setStatusLoading] = useState(false);
    const [statusError, setStatusError] = useState("");
    const [successMessage, setSuccessMessage] = useState("");

    const [showPaidModal, setShowPaidModal] = useState(false);
    const [paidLoading, setPaidLoading] = useState(false);
    const [paidError, setPaidError] = useState("");
    const [downloadingInvoice, setDownloadingInvoice] = useState(false);

    // Fetch order details.
    const loadOrder = useCallback(async () => {
        try {
            setLoading(true);
            setError("");

            const data = await getAdminOrderDetails(orderId);

            setOrder(data);
            setSelectedStatus("");
        } catch (err) {
            setError(getErrorMessage(err));
            setOrder(null);
        } finally {
            setLoading(false);
        }
    }, [orderId]);

    useEffect(() => {
        loadOrder();
    }, [loadOrder]);

    // Handle status selection.
    const handleStatusChange = (event) => {
        setSelectedStatus(event.target.value);
        setStatusError("");
        setSuccessMessage("");
    };

    const openStatusConfirmation = () => {
        if (
            !selectedStatus ||
            selectedStatus === order?.order_status ||
            statusLoading
        ) {
            return;
        }

        setStatusError("");
        setShowStatusModal(true);
    };

    // Update order status.
    const handleUpdateStatus = async () => {
        if (!order || !selectedStatus || statusLoading) return;

        setStatusLoading(true);
        setStatusError("");
        setSuccessMessage("");

        try {
            const updatedOrder = await updateAdminOrderStatus(
                order.id,
                selectedStatus
            );

            setOrder(updatedOrder);
            setSelectedStatus("");
            setShowStatusModal(false);

            setSuccessMessage(
                `Order status updated to ${STATUS_LABELS[updatedOrder.order_status]}.`
            );
        } catch (err) {
            setStatusError(getErrorMessage(err));
        } finally {
            setStatusLoading(false);
        }
    };

    // Open COD payment confirmation.
    const openPaidConfirmation = () => {
        if (
            !order ||
            order.payment_method !== "cod" ||
            order.order_status !== "delivered" ||
            order.payment_status !== "pending" ||
            paidLoading
        ) {
            return;
        }

        setPaidError("");
        setShowPaidModal(true);
    };

    // Mark a delivered COD order as paid.
    const handleMarkAsPaid = async () => {
        if (!order || paidLoading) return;

        setPaidLoading(true);
        setPaidError("");
        setSuccessMessage("");

        try {
            const updatedOrder = await markCODOrderAsPaid(order.id);

            setOrder(updatedOrder);
            setShowPaidModal(false);
            setSuccessMessage(
                "COD payment successfully marked as paid."
            );
        } catch (err) {
            setPaidError(getErrorMessage(err));
        } finally {
            setPaidLoading(false);
        }
    };

    // Loading state.
    if (loading) {
        return (
            <div className="flex min-h-[60vh] items-center justify-center">
                <LoaderCircle
                    className="animate-spin text-[#F62440]"
                    size={30}
                />
            </div>
        );
    }

    // Error state.
    if (error || !order) {
        return (
            <div className="rounded-2xl border border-[#EAE4DC] bg-white p-8 text-center">
                <p className="text-sm text-red-600">
                    {error || "Order not found."}
                </p>

                <div className="mt-5 flex justify-center gap-3">
                    <button
                        type="button"
                        onClick={loadOrder}
                        className="inline-flex items-center gap-2 rounded-xl border border-[#EAE4DC] px-5 py-2.5 text-sm font-semibold text-[#686868] hover:bg-[#F3EEE7]"
                    >
                        <RefreshCw size={15} />
                        Retry
                    </button>

                    <button
                        type="button"
                        onClick={() => navigate("/admin/orders")}
                        className="rounded-xl bg-[#F62440] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#D91D36]"
                    >
                        Back to Orders
                    </button>
                </div>
            </div>
        );
    }

    const items = order.items || [];

    const customerName =
        order.shipping_full_name ||
        order.customer_username ||
        "Customer";

    const itemCount = items.reduce(
        (total, item) => total + Number(item.quantity || 0),
        0
    );

    const isCancelled = order.order_status === "cancelled";
    const isDelivered = order.order_status === "delivered";
    const allowedNextStatuses = getAllowedNextStatuses(order);
    const hasNextStatuses = allowedNextStatuses.length > 0;

    const addressLines = [
        order.shipping_address_line_1,
        order.shipping_address_line_2,
        order.shipping_landmark,
        order.shipping_city,
        order.shipping_state,
        order.shipping_postal_code,
        order.shipping_country,
    ].filter(Boolean);

    const currentStatusIndex = STATUS_FLOW.indexOf(order.order_status);

    const canMarkAsPaid =
        order.payment_method === "cod" &&
        order.order_status === "delivered" &&
        order.payment_status === "pending";

    return (
        <div className="mx-auto max-w-6xl space-y-6">
            {/* Back Button */}
            <button
                type="button"
                onClick={() => navigate("/admin/orders")}
                className="group flex items-center gap-2 text-sm font-medium text-[#686868] transition hover:text-[#F62440]"
            >
                <ArrowLeft
                    size={17}
                    className="transition-transform group-hover:-translate-x-1"
                />
                Back to Orders
            </button>

            {/* Page Heading */}
            <section className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#F62440]">
                        Order Management
                    </p>

                    <h1 className="font-heading text-2xl font-extrabold text-[#171717] sm:text-3xl">
                        Order Details
                    </h1>

                    <p className="mt-2 text-sm text-[#686868]">
                        Review order information and manage its fulfillment status.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                    <button
                        type="button"
                        onClick={async () => {
                            if (!order || downloadingInvoice) return;
                            try {
                                setDownloadingInvoice(true);
                                await downloadOrderInvoice(order.id, {
                                    isAdmin: true,
                                    orderNumber: order.order_number,
                                });
                            } catch (err) {
                                setStatusError(getErrorMessage(err));
                            } finally {
                                setDownloadingInvoice(false);
                            }
                        }}
                        disabled={loading || downloadingInvoice}
                        className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#EAE4DC] bg-white px-4 text-sm font-semibold text-[#171717] hover:border-[#F62440] hover:text-[#F62440] disabled:opacity-50"
                    >
                        <Download size={15} />
                        {downloadingInvoice ? "Downloading..." : "Download Invoice"}
                    </button>

                    <button
                        type="button"
                        onClick={loadOrder}
                        disabled={loading}
                        className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#EAE4DC] bg-white px-4 text-sm font-semibold text-[#686868] hover:border-[#F62440] hover:text-[#F62440] disabled:opacity-50"
                    >
                        <RefreshCw size={15} />
                        Refresh
                    </button>
                </div>
            </section>

            {/* Success Message */}
            {successMessage && (
                <div className="rounded-xl border border-green-100 bg-green-50 px-4 py-3 text-sm text-green-700">
                    {successMessage}
                </div>
            )}

            {/* Order Header */}
            <section className="rounded-2xl border border-[#EAE4DC] bg-white p-5 shadow-sm sm:p-6">
                <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
                    <div>
                        <div className="flex flex-wrap items-center gap-3">
                            <h2 className="font-heading text-xl font-extrabold text-[#171717]">
                                {order.order_number}
                            </h2>

                            <StatusBadge status={order.order_status} />
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#806F68]">
                            <span className="inline-flex items-center gap-1.5">
                                <CalendarDays size={14} />
                                Placed: {formatDate(order.placed_at || order.created_at)}
                            </span>

                            <span className="inline-flex items-center gap-1.5">
                                <ShoppingBag size={14} />
                                {itemCount} items
                            </span>
                        </div>
                    </div>

                    <div className="lg:text-right">
                        <p className="text-xs text-[#686868]">Order Total</p>

                        <p className="mt-1 font-heading text-2xl font-extrabold text-[#F62440]">
                            {formatPrice(order.total_amount)}
                        </p>

                        <p className="mt-1 text-xs text-[#99918A]">
                            Order ID: #{order.id}
                        </p>
                    </div>
                </div>
            </section>

            {/* Order Status Tracker */}
            <SectionCard
                title="Order Progress"
                description="Current fulfillment status"
                icon={Truck}
            >
                {isCancelled ? (
                    <div className="flex items-start gap-3 rounded-xl bg-[#FFF0F1] p-4">
                        <XCircle
                            size={22}
                            className="mt-0.5 shrink-0 text-[#D94B5B]"
                        />

                        <div>
                            <p className="text-sm font-bold text-[#D94B5B]">
                                This order has been cancelled.
                            </p>

                            <p className="mt-1 text-xs text-[#806F68]">
                                Cancelled at: {formatDate(order.cancelled_at)}
                            </p>
                        </div>
                    </div>
                ) : (
                    <>
                        <div className="overflow-x-auto pb-3">
                            <div className="flex min-w-[650px] items-start">
                                {STATUS_FLOW.map((status, index) => {
                                    const isCompleted = index < currentStatusIndex;
                                    const isCurrent = index === currentStatusIndex;
                                    const isReached = index <= currentStatusIndex;

                                    return (
                                        <div
                                            key={status}
                                            className="relative flex flex-1 flex-col items-center text-center"
                                        >
                                            {index !== 0 && (
                                                <div
                                                    className={`absolute right-1/2 top-5 h-0.5 w-full ${isCompleted || isCurrent
                                                        ? "bg-[#F62440]"
                                                        : "bg-[#EAE4DC]"
                                                        }`}
                                                />
                                            )}

                                            <div
                                                className={`relative z-10 flex h-10 w-10 items-center justify-center rounded-full border-2 ${isCurrent
                                                    ? "border-[#F62440] bg-[#F62440] text-white"
                                                    : isCompleted
                                                        ? "border-[#27804A] bg-[#27804A] text-white"
                                                        : "border-[#EAE4DC] bg-white text-[#99918A]"
                                                    }`}
                                            >
                                                {isCompleted ? (
                                                    <CheckCircle2 size={19} />
                                                ) : isCurrent ? (
                                                    <Clock size={19} />
                                                ) : (
                                                    <span className="text-xs font-bold">
                                                        {index + 1}
                                                    </span>
                                                )}
                                            </div>

                                            <p
                                                className={`mt-3 text-xs font-semibold ${isReached
                                                    ? "text-[#171717]"
                                                    : "text-[#99918A]"
                                                    }`}
                                            >
                                                {STATUS_LABELS[status]}
                                            </p>

                                            {isCurrent && (
                                                <span className="mt-1 text-[10px] font-bold text-[#F62440]">
                                                    CURRENT
                                                </span>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="mt-3 grid gap-3 border-t border-[#F3EEE7] pt-4 sm:grid-cols-2">
                            <InfoItem
                                icon={CalendarDays}
                                label="Order Placed"
                                value={formatDate(order.placed_at || order.created_at)}
                            />

                            <InfoItem
                                icon={CheckCircle2}
                                label="Delivered At"
                                value={
                                    isDelivered
                                        ? formatDate(order.delivered_at)
                                        : "Not delivered yet"
                                }
                            />
                        </div>
                    </>
                )}
            </SectionCard>

            {/* Status Update */}
            <SectionCard
                title="Update Order Status"
                description="Advance the order to a permitted next status"
                icon={RefreshCw}
            >
                <div className="mb-4 flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-[#684E49]">
                        Current Status:
                    </span>
                    <StatusBadge status={order.order_status} />
                </div>

                <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
                    <div className="min-w-0 flex-1">
                        <label
                            htmlFor="order-status"
                            className="mb-2 block text-sm font-semibold text-[#684E49]"
                        >
                            Next Order Status
                        </label>

                        <select
                            id="order-status"
                            value={selectedStatus}
                            onChange={handleStatusChange}
                            disabled={statusLoading || !hasNextStatuses}
                            className="h-12 w-full rounded-xl border border-[#EAE4DC] bg-[#FFFAF3] px-4 text-sm text-[#171717] outline-none transition focus:border-[#F62440] focus:ring-2 focus:ring-[#F62440]/10 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            <option value="">
                                {hasNextStatuses
                                    ? "Select next order status"
                                    : "No further transitions available"}
                            </option>

                            {allowedNextStatuses.map((status) => (
                                <option key={status} value={status}>
                                    {STATUS_LABELS[status]}
                                </option>
                            ))}
                        </select>

                        <p className="mt-2 text-xs text-[#99918A]">
                            {hasNextStatuses
                                ? order.payment_status === "paid"
                                    ? "You can skip forward to any later status. Backward moves are not allowed, and paid orders require refund processing before cancellation."
                                    : "You can skip forward to any later status or cancel this order. Backward transitions are not allowed."
                                : isDelivered
                                  ? "Delivered orders have reached a terminal status."
                                  : isCancelled
                                    ? "Cancelled orders have reached a terminal status and cannot be reactivated."
                                    : "No further status transitions are available for this order."}
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={openStatusConfirmation}
                        disabled={
                            !hasNextStatuses ||
                            !selectedStatus ||
                            selectedStatus === order.order_status ||
                            statusLoading
                        }
                        className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#F62440] px-6 text-sm font-bold text-white transition hover:bg-[#D91D36] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        <Save size={16} />
                        Update Status
                    </button>
                </div>

                {statusError && (
                    <p className="mt-4 whitespace-pre-line rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">
                        {statusError}
                    </p>
                )}
            </SectionCard>

            {/* Customer Information */}
            <SectionCard
                title="Customer Information"
                description="Customer details associated with this order"
                icon={UserRound}
            >
                <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                    <InfoItem
                        icon={UserRound}
                        label="Customer Name"
                        value={customerName}
                    />

                    <InfoItem
                        icon={UserRound}
                        label="Username"
                        value={order.customer_username}
                    />

                    <InfoItem
                        icon={Mail}
                        label="Email Address"
                        value={order.customer_email}
                    />

                    <InfoItem
                        icon={Phone}
                        label="Phone Number"
                        value={order.shipping_phone}
                    />
                </div>
            </SectionCard>

            {/* Ordered Products */}
            <SectionCard
                title="Ordered Products"
                description={`${items.length} different products · ${itemCount} total units`}
                icon={Package}
            >
                {items.length > 0 ? (
                    <div className="space-y-4">
                        {items.map((item) => (
                            <div
                                key={item.id}
                                className="flex flex-col gap-4 rounded-xl border border-[#EAE4DC] p-4 sm:flex-row sm:items-center"
                            >
                                <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-[#EAE4DC] bg-[#F8F5F0]">
                                    {item.product_image ? (
                                        <img
                                            src={item.product_image}
                                            alt={item.product_name}
                                            className="h-full w-full object-cover"
                                        />
                                    ) : (
                                        <div className="flex h-full items-center justify-center text-[#99918A]">
                                            <Package size={25} />
                                        </div>
                                    )}
                                </div>

                                <div className="min-w-0 flex-1">
                                    <h4 className="text-sm font-bold text-[#171717]">
                                        {item.product_name}
                                    </h4>

                                    <p className="mt-1 text-xs text-[#99918A]">
                                        SKU: {item.product_sku || "—"}
                                    </p>

                                    <div className="mt-2 flex flex-wrap gap-2">
                                        <span className="rounded-lg bg-[#F3EEE7] px-2.5 py-1 text-xs text-[#686868]">
                                            Size: {item.size || "—"}
                                        </span>

                                        <span className="rounded-lg bg-[#F3EEE7] px-2.5 py-1 text-xs text-[#686868]">
                                            Color: {item.color || "—"}
                                        </span>

                                        <span className="rounded-lg bg-[#F3EEE7] px-2.5 py-1 text-xs text-[#686868]">
                                            Qty: {item.quantity}
                                        </span>
                                    </div>
                                </div>

                                <div className="sm:text-right">
                                    <p className="text-sm font-bold text-[#171717]">
                                        {formatPrice(item.line_total)}
                                    </p>

                                    <p className="mt-1 text-xs text-[#99918A]">
                                        {formatPrice(item.unit_price)} each
                                    </p>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <p className="rounded-xl bg-[#FFFAF3] p-5 text-center text-sm text-[#686868]">
                        No order items found.
                    </p>
                )}
            </SectionCard>

            {/* Shipping Address and Payment */}
            <div className="grid gap-6 lg:grid-cols-2">
                <SectionCard
                    title="Shipping Address"
                    description="Delivery destination"
                    icon={MapPin}
                >
                    <div className="space-y-4">
                        <InfoItem
                            icon={UserRound}
                            label="Recipient"
                            value={customerName}
                        />

                        <InfoItem
                            icon={Phone}
                            label="Contact Number"
                            value={order.shipping_phone}
                        />

                        <div className="rounded-xl bg-[#FFFAF3] p-4">
                            <p className="mb-2 text-xs font-semibold text-[#686868]">
                                Delivery Address
                            </p>

                            <p className="whitespace-pre-line text-sm leading-6 text-[#171717]">
                                {addressLines.join(", ") || "Address not available"}
                            </p>
                        </div>
                    </div>
                </SectionCard>

                <SectionCard
                    title="Payment Information"
                    description="Payment method and current payment status"
                    icon={CreditCard}
                >
                    <div className="space-y-5">
                        <InfoItem
                            icon={CreditCard}
                            label="Payment Method"
                            value={
                                order.payment_method === "cod"
                                    ? "Cash on Delivery"
                                    : order.payment_method
                            }
                        />

                        <div>
                            <p className="mb-2 text-xs text-[#686868]">
                                Payment Status
                            </p>

                            <PaymentBadge status={order.payment_status} />
                        </div>

                        {canMarkAsPaid && (
                            <div className="space-y-3">
                                <button
                                    type="button"
                                    onClick={openPaidConfirmation}
                                    disabled={paidLoading}
                                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#27804A] px-5 text-sm font-bold text-white transition hover:bg-[#216B3E] disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                    <CheckCircle2 size={16} />
                                    Mark as Paid
                                </button>

                                {paidError && (
                                    <p className="whitespace-pre-line rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">
                                        {paidError}
                                    </p>
                                )}
                            </div>
                        )}

                        <div className="rounded-xl bg-[#FFFAF3] p-4 space-y-2">
                            <div>
                                <p className="text-xs text-[#686868]">
                                    Total Amount
                                </p>

                                <p className="mt-1 font-heading text-2xl font-extrabold text-[#171717]">
                                    {formatPrice(order.total_amount)}
                                </p>
                            </div>

                            {Number(order.wallet_amount_used || 0) > 0 && (
                                <div className="border-t border-[#EAE4DC] pt-2 text-xs">
                                    <div className="flex justify-between text-[#686868]">
                                        <span>Paid via Wallet</span>
                                        <span className="font-semibold text-[#171717]">
                                            {formatPrice(order.wallet_amount_used)}
                                        </span>
                                    </div>
                                    <div className="mt-1 flex justify-between text-[#686868]">
                                        <span>Payable Amount</span>
                                        <span className="font-bold text-[#F62440]">
                                            {formatPrice(order.payable_amount)}
                                        </span>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </SectionCard>
            </div>

            {/* Price Breakdown */}
            <SectionCard
                title="Price Breakdown"
                description="Order amount calculation"
                icon={Receipt}
            >
                <div className="ml-auto max-w-md space-y-4">
                    <div className="flex justify-between gap-4 text-sm">
                        <span className="text-[#686868]">Subtotal</span>
                        <span className="font-semibold text-[#171717]">
                            {formatPrice(order.subtotal)}
                        </span>
                    </div>

                    <div className="flex justify-between gap-4 text-sm">
                        <span className="text-[#686868]">Discount</span>
                        <span className="font-semibold text-green-700">
                            - {formatPrice(order.discount_amount)}
                        </span>
                    </div>

                    <div className="flex justify-between gap-4 text-sm">
                        <span className="text-[#686868]">Shipping Fee</span>
                        <span className="font-semibold text-[#171717]">
                            {formatPrice(order.shipping_fee)}
                        </span>
                    </div>

                    <div className="flex justify-between gap-4 text-sm">
                        <span className="text-[#686868]">Tax</span>
                        <span className="font-semibold text-[#171717]">
                            {formatPrice(order.tax_amount)}
                        </span>
                    </div>

                    <div className="border-t border-[#EAE4DC] pt-4 space-y-2">
                        <div className="flex justify-between gap-4">
                            <span className="font-bold text-[#171717]">
                                Grand Total
                            </span>

                            <span className="font-heading text-xl font-extrabold text-[#F62440]">
                                {formatPrice(order.total_amount)}
                            </span>
                        </div>

                        {Number(order.wallet_amount_used || 0) > 0 && (
                            <>
                                <div className="flex justify-between gap-4 text-sm">
                                    <span className="text-[#686868]">Wallet Paid</span>
                                    <span className="font-semibold text-green-700">
                                        - {formatPrice(order.wallet_amount_used)}
                                    </span>
                                </div>
                                <div className="flex justify-between gap-4 text-sm">
                                    <span className="font-semibold text-[#171717]">
                                        Net Payable
                                    </span>
                                    <span className="font-bold text-[#171717]">
                                        {formatPrice(order.payable_amount)}
                                    </span>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            </SectionCard>

            {/* Order Notes */}
            {(order.notes || order.cancellation_reason) && (
                <SectionCard
                    title="Order Notes"
                    description="Additional information associated with this order"
                    icon={AlertTriangle}
                >
                    {order.notes && (
                        <div className="mb-4 rounded-xl bg-[#FFFAF3] p-4">
                            <p className="text-xs font-bold text-[#686868]">
                                Customer Notes
                            </p>

                            <p className="mt-2 whitespace-pre-line text-sm leading-6 text-[#171717]">
                                {order.notes}
                            </p>
                        </div>
                    )}

                    {order.cancellation_reason && (
                        <div className="rounded-xl bg-[#FFF0F1] p-4">
                            <p className="text-xs font-bold text-[#D94B5B]">
                                Cancellation Reason
                            </p>

                            <p className="mt-2 whitespace-pre-line text-sm leading-6 text-[#171717]">
                                {order.cancellation_reason}
                            </p>
                        </div>
                    )}
                </SectionCard>
            )}

            {/* Status Confirmation Modal */}
            {showStatusModal && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-[#171717]/40 p-4 backdrop-blur-[3px]"
                    onMouseDown={(event) => {
                        if (
                            event.target === event.currentTarget &&
                            !statusLoading
                        ) {
                            setShowStatusModal(false);
                            setStatusError("");
                        }
                    }}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="order-status-title"
                        className="w-full max-w-[430px] rounded-3xl border border-[#EAE4DC] bg-white p-6 shadow-2xl sm:p-7"
                    >
                        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FFF0F1] text-[#F62440]">
                            <Truck size={25} />
                        </div>

                        <h3
                            id="order-status-title"
                            className="mt-5 font-heading text-xl font-extrabold text-[#171717]"
                        >
                            Update order status?
                        </h3>

                        <p className="mt-3 text-sm leading-6 text-[#686868]">
                            Are you sure you want to update order{" "}
                            <span className="font-bold text-[#171717]">
                                {order.order_number}
                            </span>{" "}
                            from{" "}
                            <span className="font-bold text-[#171717]">
                                {STATUS_LABELS[order.order_status]}
                            </span>{" "}
                            to{" "}
                            <span className="font-bold text-[#F62440]">
                                {STATUS_LABELS[selectedStatus]}
                            </span>
                            ?
                        </p>

                        {statusError && (
                            <p className="mt-4 whitespace-pre-line rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">
                                {statusError}
                            </p>
                        )}

                        <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                            <button
                                type="button"
                                disabled={statusLoading}
                                onClick={() => {
                                    setShowStatusModal(false);
                                    setStatusError("");
                                }}
                                className="rounded-xl border border-[#EAE4DC] px-5 py-3 text-sm font-semibold text-[#686868] transition hover:bg-[#F8F5F0] disabled:opacity-50"
                            >
                                Cancel
                            </button>

                            <button
                                type="button"
                                disabled={statusLoading}
                                onClick={handleUpdateStatus}
                                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#F62440] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#D91D36] disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                {statusLoading ? (
                                    <LoaderCircle
                                        size={16}
                                        className="animate-spin"
                                    />
                                ) : (
                                    <CheckCircle2 size={16} />
                                )}

                                {statusLoading
                                    ? "Updating..."
                                    : "Confirm Update"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* COD Payment Confirmation Modal */}
            {showPaidModal && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-[#171717]/40 p-4 backdrop-blur-[3px]"
                    onMouseDown={(event) => {
                        if (
                            event.target === event.currentTarget &&
                            !paidLoading
                        ) {
                            setShowPaidModal(false);
                            setPaidError("");
                        }
                    }}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="cod-payment-title"
                        className="w-full max-w-[430px] rounded-3xl border border-[#EAE4DC] bg-white p-6 shadow-2xl sm:p-7"
                    >
                        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EAF5EE] text-[#27804A]">
                            <CreditCard size={25} />
                        </div>

                        <h3
                            id="cod-payment-title"
                            className="mt-5 font-heading text-xl font-extrabold text-[#171717]"
                        >
                            Confirm COD payment?
                        </h3>

                        <p className="mt-3 text-sm leading-6 text-[#686868]">
                            Confirm that cash has been collected for order{" "}
                            <span className="font-bold text-[#171717]">
                                {order.order_number}
                            </span>
                            . This will change the payment status to{" "}
                            <span className="font-bold text-[#27804A]">
                                Paid
                            </span>.
                        </p>

                        <div className="mt-4 rounded-xl bg-[#FFFAF3] p-4 space-y-2">
                            <div>
                                <p className="text-xs text-[#686868]">
                                    Amount to collect
                                </p>

                                <p className="mt-1 font-heading text-xl font-extrabold text-[#171717]">
                                    {formatPrice(order.payable_amount ?? order.total_amount)}
                                </p>
                            </div>

                            {Number(order.wallet_amount_used || 0) > 0 && (
                                <p className="text-xs text-[#686868]">
                                    Already paid via Sneaks Wallet:{" "}
                                    <span className="font-semibold text-[#171717]">
                                        {formatPrice(order.wallet_amount_used)}
                                    </span>
                                </p>
                            )}
                        </div>

                        {paidError && (
                            <p className="mt-4 whitespace-pre-line rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">
                                {paidError}
                            </p>
                        )}

                        <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                            <button
                                type="button"
                                disabled={paidLoading}
                                onClick={() => {
                                    setShowPaidModal(false);
                                    setPaidError("");
                                }}
                                className="rounded-xl border border-[#EAE4DC] px-5 py-3 text-sm font-semibold text-[#686868] transition hover:bg-[#F8F5F0] disabled:opacity-50"
                            >
                                Cancel
                            </button>

                            <button
                                type="button"
                                disabled={paidLoading}
                                onClick={handleMarkAsPaid}
                                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#27804A] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#216B3E] disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                {paidLoading ? (
                                    <LoaderCircle
                                        size={16}
                                        className="animate-spin"
                                    />
                                ) : (
                                    <CheckCircle2 size={16} />
                                )}

                                {paidLoading
                                    ? "Updating..."
                                    : "Confirm Payment"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default AdminOrderDetailsPage;