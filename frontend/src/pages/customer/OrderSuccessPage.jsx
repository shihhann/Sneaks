
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
    CheckCircle2,
    Package,
    ShoppingBag,
    ArrowRight,
} from "lucide-react";

import CustomerNavbar from "../../components/customer/CustomerNavbar";
import CustomerFooter from "../../components/customer/CustomerFooter";
import { getOrderDetails } from "../../services/orderService";

const formatPrice = (amount) =>
    `₹${Number(amount || 0).toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;

function OrderSuccessPage() {
    const { orderId } = useParams();
    const navigate = useNavigate();

    const [order, setOrder] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let isMounted = true;

        const fetchOrder = async () => {
            try {
                setLoading(true);
                setError("");

                // Always fetch the latest order from the backend.
                const data = await getOrderDetails(orderId);

                if (isMounted) {
                    setOrder(data);
                }
            } catch (err) {
                console.error("Failed to fetch order confirmation:", err);

                if (isMounted) {
                    setError(
                        err.response?.data?.detail ||
                        "Unable to load your latest order details. Please try again."
                    );
                }
            } finally {
                if (isMounted) {
                    setLoading(false);
                }
            }
        };

        if (orderId) {
            fetchOrder();
        } else {
            setError("Invalid order ID.");
            setLoading(false);
        }

        return () => {
            isMounted = false;
        };
    }, [orderId]);

    const paymentStatus = String(order?.payment_status || "").toLowerCase();

    const paymentStatusColor =
        paymentStatus === "paid"
            ? "text-green-600"
            : paymentStatus === "failed"
                ? "text-red-600"
                : "text-amber-600";

    return (
        <div className="flex min-h-screen flex-col bg-[#FFFAF3]">
            <CustomerNavbar />

            <main className="flex flex-1 items-center justify-center px-5 py-14 sm:px-8">
                {loading ? (
                    <div className="text-center">
                        <div className="mx-auto mb-4 h-9 w-9 animate-spin rounded-full border-2 border-[#EAE4DC] border-t-[#F62440]" />

                        <p className="text-sm text-[#686868]">
                            Loading latest order details...
                        </p>
                    </div>
                ) : error ? (
                    <div className="w-full max-w-lg rounded-xl border border-red-200 bg-white p-8 text-center">
                        <p className="text-sm text-red-600">
                            {error}
                        </p>

                        <button
                            type="button"
                            onClick={() => window.location.reload()}
                            className="mt-5 rounded-lg border border-[#EAE4DC] px-5 py-2.5 text-sm font-semibold text-[#171717] hover:bg-[#F3EEE7]"
                        >
                            Try Again
                        </button>

                        <div>
                            <Link
                                to="/orders"
                                className="mt-5 inline-flex rounded-lg bg-[#F62440] px-6 py-3 text-sm font-semibold text-white hover:bg-[#D91D36]"
                            >
                                Go to My Orders
                            </Link>
                        </div>
                    </div>
                ) : order ? (
                    order.order_status?.toLowerCase() === "cancelled" ? (
                        <section className="w-full max-w-[620px] rounded-2xl border border-amber-200 bg-white px-6 py-10 text-center shadow-sm sm:px-12">
                            <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-700">
                                Order Cancelled
                            </p>

                            <h1 className="mt-3 font-heading text-2xl font-bold text-[#171717] sm:text-3xl">
                                {order.payment_status?.toLowerCase() === "paid"
                                    ? "Payment Flagged for Refund Review"
                                    : "This Order Was Cancelled"}
                            </h1>

                            <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-[#686868]">
                                {order.payment_status?.toLowerCase() === "paid"
                                    ? "Your payment was captured after this order was cancelled and has been flagged for refund review. Please check your order details."
                                    : "This order is cancelled and cannot be confirmed."}
                            </p>

                            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center">
                                <Link
                                    to={`/orders/${order.id}`}
                                    className="inline-flex items-center justify-center rounded-lg bg-[#F62440] px-6 py-3 text-sm font-semibold text-white hover:bg-[#D91D36]"
                                >
                                    View Order Details
                                </Link>
                                <Link
                                    to="/shop"
                                    className="inline-flex items-center justify-center rounded-lg border border-[#EAE4DC] px-6 py-3 text-sm font-semibold text-[#171717] hover:border-[#F62440]"
                                >
                                    Continue Shopping
                                </Link>
                            </div>
                        </section>
                    ) : (
                    <section className="w-full max-w-[620px] rounded-2xl border border-[#EAE4DC] bg-white px-6 py-10 text-center shadow-sm sm:px-12">
                        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-green-50">
                            <CheckCircle2
                                size={48}
                                strokeWidth={1.8}
                                className="text-green-600"
                            />
                        </div>

                        <p className="mt-7 text-xs font-bold uppercase tracking-[0.2em] text-green-600">
                            Order Confirmed
                        </p>

                        <h1 className="mt-3 font-heading text-2xl font-bold text-[#171717] sm:text-3xl">
                            Thank You for Your Order!
                        </h1>

                        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-[#686868]">
                            Your order has been placed successfully. We're getting your
                            sneakers ready for delivery.
                        </p>

                        <div className="mt-8 rounded-xl bg-[#FFFAF3] p-5 text-left">
                            <div className="flex items-center gap-3">
                                <Package size={21} className="text-[#F62440]" />

                                <span className="text-sm font-semibold text-[#171717]">
                                    Order Information
                                </span>
                            </div>

                            <div className="mt-5 space-y-4">
                                <div className="flex justify-between gap-4 text-sm">
                                    <span className="text-[#686868]">
                                        Order Number
                                    </span>

                                    <span className="break-all text-right font-semibold text-[#171717]">
                                        {order.order_number}
                                    </span>
                                </div>

                                <div className="flex justify-between gap-4 text-sm">
                                    <span className="text-[#686868]">
                                        Total Amount
                                    </span>

                                    <span className="font-bold text-[#F62440]">
                                        {formatPrice(order.total_amount)}
                                    </span>
                                </div>

                                <div className="flex justify-between gap-4 text-sm">
                                    <span className="text-[#686868]">
                                        Payment Method
                                    </span>

                                    <span className="font-semibold capitalize text-[#171717]">
                                        {order.payment_method === "cod"
                                            ? "Cash on Delivery"
                                            : order.payment_method}
                                    </span>
                                </div>

                                <div className="flex justify-between gap-4 text-sm">
                                    <span className="text-[#686868]">
                                        Payment Status
                                    </span>

                                    <span className={`font-semibold capitalize ${paymentStatusColor}`}>
                                        {order.payment_status || "Pending"}
                                    </span>
                                </div>
                            </div>
                        </div>

                        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                            <button
                                type="button"
                                onClick={() => navigate(`/orders/${order.id}`)}
                                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#F62440] px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-[#D91D36]"
                            >
                                View Order
                                <ArrowRight size={17} />
                            </button>

                            <Link
                                to="/shop"
                                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-[#EAE4DC] px-5 py-3.5 text-sm font-semibold text-[#171717] transition hover:bg-[#F3EEE7]"
                            >
                                <ShoppingBag size={17} />
                                Continue Shopping
                            </Link>
                        </div>
                    </section>
                    )
                ) : (
                    <div className="text-center">
                        <p className="text-sm text-[#686868]">
                            Order details are unavailable.
                        </p>

                        <Link
                            to="/orders"
                            className="mt-5 inline-flex text-sm font-semibold text-[#F62440]"
                        >
                            Go to My Orders
                        </Link>
                    </div>
                )}
            </main>

            <CustomerFooter />
        </div>
    );
}

export default OrderSuccessPage;
