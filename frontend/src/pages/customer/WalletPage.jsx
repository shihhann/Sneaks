import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  Package,
  RefreshCw,
  RotateCcw,
  Wallet,
} from "lucide-react";

import CustomerNavbar from "../../components/customer/CustomerNavbar";
import CustomerFooter from "../../components/customer/CustomerFooter";
import {
  getWalletSummary,
  getWalletTransactions,
} from "../../services/walletService";

const PAGE_SIZE = 10;

const REFERENCE_META = {
  return_refund: {
    label: "Return Refund",
    badgeClass: "bg-emerald-100 text-emerald-700",
  },
  order_reversal: {
    label: "Order Reversal",
    badgeClass: "bg-blue-100 text-blue-700",
  },
  order_payment: {
    label: "Order Payment",
    badgeClass: "bg-stone-100 text-stone-700",
  },
  admin_adjustment: {
    label: "Wallet Adjustment",
    badgeClass: "bg-amber-100 text-amber-700",
  },
};

function formatCurrency(value) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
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
  if (!data) return "Unable to load wallet information. Please try again.";
  if (typeof data.detail === "string") return data.detail;
  if (Array.isArray(data)) return data.join(" ");
  return "Unable to load wallet information. Please try again.";
}

function WalletPage() {
  const [balance, setBalance] = useState("0.00");
  const [updatedAt, setUpdatedAt] = useState(null);

  const [transactions, setTransactions] = useState([]);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrevious, setHasPrevious] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const requestIdRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const reqId = ++requestIdRef.current;

    async function loadWallet() {
      try {
        const [summaryData, txData] = await Promise.all([
          getWalletSummary(),
          getWalletTransactions({ page, pageSize: PAGE_SIZE }),
        ]);

        if (cancelled || reqId !== requestIdRef.current) return;

        setBalance(summaryData?.balance ?? "0.00");
        setUpdatedAt(summaryData?.updated_at ?? null);
        setTransactions(Array.isArray(txData?.results) ? txData.results : []);
        setTotalCount(Number(txData?.count || 0));
        setHasNext(Boolean(txData?.next));
        setHasPrevious(Boolean(txData?.previous));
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

    loadWallet();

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

  const startIndex = totalCount === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const endIndex = Math.min(page * PAGE_SIZE, totalCount);

  return (
    <div className="min-h-screen bg-[#FFFAF3]">
      <CustomerNavbar />

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[2px] text-[#F62440]">
              Store Credit
            </p>
            <h1 className="mt-1 font-heading text-2xl font-bold text-[#171717] sm:text-3xl">
              Sneaks Wallet
            </h1>
            <p className="mt-1 text-sm text-[#686868]">
              View your available store credit balance and transaction history.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={loading}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#EAE4DC] bg-white px-4 text-sm font-semibold text-[#171717] transition hover:border-[#F62440] hover:text-[#F62440] disabled:opacity-50"
            >
              <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
              Refresh
            </button>
            <Link
              to="/returns"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#EAE4DC] bg-white px-4 text-sm font-semibold text-[#171717] transition hover:border-[#F62440] hover:text-[#F62440]"
            >
              <RotateCcw size={15} />
              My Returns
            </Link>
          </div>
        </div>

        {/* Balance Card */}
        <section className="mb-6 rounded-2xl border border-[#EAE4DC] bg-white p-6 sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FFF0F1] text-[#F62440]">
                <Wallet size={26} />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#686868]">
                  Available Balance
                </p>
                <p className="mt-1 font-heading text-3xl font-extrabold text-[#171717]">
                  {formatCurrency(balance)}
                </p>
                <p className="mt-1 text-xs text-[#686868]">
                  {updatedAt
                    ? `Last updated ${formatDateTime(updatedAt)}`
                    : "No wallet activity yet"}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-[#EAE4DC] bg-[#FFFAF3] px-4 py-3 text-xs text-[#686868] sm:max-w-xs">
              Sneaks Wallet balance is store credit earned from approved return
              refunds and order reversals. It can be applied to future orders
              and cannot be withdrawn as cash.
            </div>
          </div>
        </section>

        {/* Transaction History */}
        <section className="overflow-hidden rounded-2xl border border-[#EAE4DC] bg-white">
          <div className="border-b border-[#EAE4DC] px-6 py-4">
            <h2 className="font-heading text-lg font-bold text-[#171717]">
              Transaction History
            </h2>
          </div>

          {loading && transactions.length > 0 && (
            <div className="flex items-center justify-center gap-2 border-b border-[#EAE4DC] bg-[#FFFAF3] py-3 text-xs text-[#686868]">
              <LoaderCircle size={14} className="animate-spin text-[#F62440]" />
              Loading page...
            </div>
          )}

          {loading && transactions.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-[#686868]">
              <LoaderCircle size={18} className="animate-spin text-[#F62440]" />
              Loading wallet transactions...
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
          ) : transactions.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
              <Package size={28} className="text-[#686868]" />
              <h3 className="font-heading text-base font-bold text-[#171717]">
                No transactions yet
              </h3>
              <p className="max-w-md text-sm text-[#686868]">
                Your wallet credits from return refunds and order reversals, as
                well as wallet payments, will appear here.
              </p>
              <Link
                to="/shop"
                className="mt-1 rounded-lg bg-[#F62440] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#d91d36]"
              >
                Explore Sneakers
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-[#EAE4DC]">
              {transactions.map((tx) => {
                const isCredit = tx.transaction_type === "credit";
                const refMeta = REFERENCE_META[tx.reference_type] || {
                  label: tx.reference_type?.replace("_", " ") || "Transaction",
                  badgeClass: "bg-stone-100 text-stone-700",
                };

                return (
                  <div
                    key={tx.id}
                    className="flex flex-col gap-3 px-6 py-4 transition hover:bg-[#FFFAF3]/60 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-3.5">
                      <div
                        className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                          isCredit
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-red-50 text-[#F62440]"
                        }`}
                      >
                        {isCredit ? (
                          <ArrowDownLeft size={18} />
                        ) : (
                          <ArrowUpRight size={18} />
                        )}
                      </div>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${refMeta.badgeClass}`}
                          >
                            {refMeta.label}
                          </span>
                          <span className="text-xs font-medium capitalize text-[#686868]">
                            {tx.transaction_type}
                          </span>
                          {tx.reference_id && (
                            <span className="text-xs text-[#686868]">
                              Ref #{tx.reference_id}
                            </span>
                          )}
                        </div>

                        <p className="text-sm font-medium text-[#171717]">
                          {tx.description}
                        </p>

                        <p className="text-xs text-[#686868]">
                          {formatDateTime(tx.created_at)}
                        </p>
                      </div>
                    </div>

                    <div className="sm:text-right">
                      <p
                        className={`font-heading text-base font-bold ${
                          isCredit ? "text-emerald-700" : "text-[#F62440]"
                        }`}
                      >
                        {isCredit ? "+" : "-"}{" "}
                        {formatCurrency(tx.amount)}
                      </p>
                      {tx.balance_after !== undefined &&
                        tx.balance_after !== null && (
                          <p className="mt-0.5 text-xs text-[#686868]">
                            Balance after: {formatCurrency(tx.balance_after)}
                          </p>
                        )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {totalCount > 0 && (
            <div className="flex flex-col gap-3 border-t border-[#EAE4DC] bg-[#FFFAF3] px-6 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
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
                transactions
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
        </section>
      </main>

      <CustomerFooter />
    </div>
  );
}

export default WalletPage;
