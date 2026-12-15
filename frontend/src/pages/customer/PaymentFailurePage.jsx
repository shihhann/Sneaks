import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { AlertCircle, ArrowLeft, CreditCard, RefreshCw, ShoppingBag } from "lucide-react";

import CustomerNavbar from "../../components/customer/CustomerNavbar";
import CustomerFooter from "../../components/customer/CustomerFooter";

const formatPrice = (amount) =>
  `₹${Number(amount || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

function PaymentFailurePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const state = location.state || {};
  const orderId = state.orderId || searchParams.get("order_id");
  const orderNumber = state.orderNumber || searchParams.get("order_number");
  const reason =
    state.reason ||
    searchParams.get("reason") ||
    "Your online payment could not be completed or verified. No unverified payment has been marked as paid.";
  const amount = state.amount;
  const reviewRequired = Boolean(state.reviewRequired);

  return (
    <div className="flex min-h-screen flex-col bg-[#FFFAF3]">
      <CustomerNavbar />

      <main className="mx-auto flex w-full max-w-[760px] flex-1 items-center px-5 py-12 sm:px-8">
        <div className="w-full rounded-2xl border border-[#EAE4DC] bg-white p-7 shadow-sm sm:p-10">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#FFF0F1] text-[#F62440]">
            <AlertCircle size={32} />
          </div>

          <h1 className="mt-5 text-center font-heading text-2xl font-bold text-[#171717] sm:text-3xl">
            {reviewRequired
              ? "Order Cancelled — Payment Under Review"
              : "Payment Not Completed"}
          </h1>

          <p className="mt-3 text-center text-sm leading-6 text-[#686868]">
            {reason}
          </p>

          {(orderNumber || amount !== undefined) && (
            <div className="mt-6 rounded-xl border border-[#EAE4DC] bg-[#FFFAF3] p-4 text-sm">
              {orderNumber && (
                <div className="flex items-center justify-between gap-3 py-1">
                  <span className="text-[#686868]">Order Reference</span>
                  <span className="font-semibold text-[#171717]">
                    {orderNumber}
                  </span>
                </div>
              )}

              {amount !== undefined && amount !== null && (
                <div className="flex items-center justify-between gap-3 py-1">
                  <span className="text-[#686868]">Payable Amount</span>
                  <span className="font-semibold text-[#F62440]">
                    {formatPrice(amount)}
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            {!reviewRequired && (
              <button
                type="button"
                onClick={() =>
                  navigate(
                    orderId ? `/checkout?retry_order=${orderId}` : "/checkout",
                    orderId ? { state: { retryOrderId: orderId } } : undefined
                  )
                }
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#F62440] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#dc1d36]"
              >
                <RefreshCw size={16} />
                {orderId ? "Retry Payment" : "Return to Checkout"}
              </button>
            )}

            {orderId ? (
              <Link
                to={`/orders/${orderId}`}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-[#EAE4DC] bg-white px-5 py-3 text-sm font-semibold text-[#171717] transition hover:border-[#F62440] hover:text-[#F62440]"
              >
                <CreditCard size={16} />
                View Order Details
              </Link>
            ) : (
              <Link
                to="/orders"
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-[#EAE4DC] bg-white px-5 py-3 text-sm font-semibold text-[#171717] transition hover:border-[#F62440] hover:text-[#F62440]"
              >
                <ArrowLeft size={16} />
                My Orders
              </Link>
            )}
          </div>

          <div className="mt-4 text-center">
            <Link
              to="/shop"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#686868] transition hover:text-[#F62440]"
            >
              <ShoppingBag size={14} />
              Continue Shopping
            </Link>
          </div>
        </div>
      </main>

      <CustomerFooter />
    </div>
  );
}

export default PaymentFailurePage;
