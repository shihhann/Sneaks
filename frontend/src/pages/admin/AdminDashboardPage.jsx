import { useEffect, useState } from "react";
import { Link } from "react-router";
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  IndianRupee,
  Layers,
  LoaderCircle,
  Package,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
  Users,
} from "lucide-react";

import { getAdminDashboard } from "../../services/dashboardService";

const RANGE_OPTIONS = [
  { value: "7d", label: "7 Days" },
  { value: "30d", label: "30 Days" },
  { value: "90d", label: "90 Days" },
  { value: "all", label: "All Time" },
];

const ORDER_STATUS_META = [
  { key: "pending", label: "Pending", barClass: "bg-[#B7791F]", badgeClass: "bg-[#FFF7E8] text-[#B7791F]" },
  { key: "confirmed", label: "Confirmed", barClass: "bg-[#4F46A5]", badgeClass: "bg-[#EEF2FF] text-[#4F46A5]" },
  { key: "processing", label: "Processing", barClass: "bg-[#7E22CE]", badgeClass: "bg-[#F3E8FF] text-[#7E22CE]" },
  { key: "shipped", label: "Shipped", barClass: "bg-[#2563EB]", badgeClass: "bg-[#EAF2FF] text-[#2563EB]" },
  { key: "out_for_delivery", label: "Out for Delivery", barClass: "bg-[#0284C7]", badgeClass: "bg-[#EAF2FF] text-[#2563EB]" },
  { key: "delivered", label: "Delivered", barClass: "bg-[#27804A]", badgeClass: "bg-[#EAF5EE] text-[#27804A]" },
  { key: "cancelled", label: "Cancelled", barClass: "bg-[#D94B5B]", badgeClass: "bg-[#FFF0F1] text-[#D94B5B]" },
];

const PAYMENT_STATUS_META = {
  pending: { label: "Pending", badgeClass: "bg-[#FFF7E8] text-[#B7791F]" },
  paid: { label: "Paid", badgeClass: "bg-[#EAF5EE] text-[#27804A]" },
  failed: { label: "Failed", badgeClass: "bg-[#FFF0F1] text-[#D94B5B]" },
  refunded: { label: "Refunded", badgeClass: "bg-[#F3E8FF] text-[#7E22CE]" },
};

function formatPrice(value) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
}

function formatShortDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
  });
}

function formatDateTime(value) {
  if (!value) return "—";
  let date;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-").map(Number);
    date = new Date(year, month - 1, day);
  } else {
    date = new Date(value);
  }
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function getErrorMessage(error) {
  const data = error?.response?.data;
  if (!data) return "Failed to load dashboard metrics. Please try again.";
  if (typeof data.detail === "string") return data.detail;
  if (Array.isArray(data)) return data.join(" ");
  return Object.entries(data)
    .map(([field, messages]) => {
      const msg = Array.isArray(messages) ? messages.join(" ") : String(messages);
      return `${field}: ${msg}`;
    })
    .join(" ");
}

function KpiCard({ title, value, subtitle, icon: Icon, accent = "default" }) {
  const iconWrapClass =
    accent === "primary"
      ? "bg-[#FFF0F1] text-[#F62440]"
      : accent === "success"
        ? "bg-[#EAF5EE] text-[#27804A]"
        : accent === "warning"
          ? "bg-[#FFF7E8] text-[#B7791F]"
          : "bg-[#F3EEE7] text-[#686868]";

  return (
    <div className="rounded-2xl border border-[#EAE4DC] bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#686868]">
            {title}
          </p>
          <p className="mt-2 truncate font-heading text-2xl font-extrabold text-[#171717]">
            {value}
          </p>
          {subtitle && (
            <p className="mt-1.5 text-xs text-[#686868]">{subtitle}</p>
          )}
        </div>
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconWrapClass}`}>
          <Icon size={19} />
        </div>
      </div>
    </div>
  );
}

function NetSalesChart({ series }) {
  const [hoveredIndex, setHoveredIndex] = useState(null);

  if (!Array.isArray(series) || series.length === 0) {
    return (
      <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-[#EAE4DC] bg-[#FFFAF3] px-4 text-center">
        <TrendingUp size={26} className="text-[#686868]" />
        <p className="mt-2 text-sm font-semibold text-[#171717]">
          No sales activity in this period
        </p>
        <p className="mt-1 text-xs text-[#686868]">
          Orders placed within the selected date range will appear here.
        </p>
      </div>
    );
  }

  const width = 640;
  const height = 220;
  const padLeft = 16;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 28;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;

  const revenues = series.map((item) => {
    const num = Number(item.revenue || 0);
    return Number.isFinite(num) && num >= 0 ? num : 0;
  });
  const rawMax = Math.max(...revenues, 0);
  const safeMax = rawMax > 0 ? rawMax : 1;

  const count = series.length;
  const slotWidth = plotWidth / count;
  const barWidth = Math.max(8, Math.min(34, slotWidth * 0.56));

  const points = series.map((item, idx) => {
    const rev = revenues[idx];
    const ratio = rawMax > 0 ? rev / safeMax : 0;
    const barHeight = Math.max(ratio * plotHeight, rev > 0 ? 4 : 0);
    const xCenter = padLeft + slotWidth * idx + slotWidth / 2;
    const yTop = padTop + (plotHeight - barHeight);
    return {
      ...item,
      rev,
      xCenter,
      barX: xCenter - barWidth / 2,
      yTop,
      barHeight,
    };
  });

  const activePoint =
    hoveredIndex !== null && points[hoveredIndex] ? points[hoveredIndex] : null;

  const labelStep = count > 10 ? Math.ceil(count / 6) : 1;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#686868]">
        <span>
          Peak daily net sales:{" "}
          <strong className="font-semibold text-[#171717]">
            {formatPrice(rawMax)}
          </strong>
        </span>
        {activePoint ? (
          <span className="rounded-lg bg-[#FFFAF3] px-2.5 py-1 font-medium text-[#171717] ring-1 ring-[#EAE4DC]">
            {formatShortDate(activePoint.date)}: {formatPrice(activePoint.rev)} (
            {activePoint.orders} {activePoint.orders === 1 ? "order" : "orders"})
          </span>
        ) : (
          <span>Hover a bar for daily breakdown</span>
        )}
      </div>

      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-56 w-full"
          role="img"
          aria-label="Net Sales daily chart"
        >
          {[0, 0.5, 1].map((tick) => {
            const y = padTop + plotHeight * (1 - tick);
            return (
              <line
                key={tick}
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#EAE4DC"
                strokeDasharray={tick === 0 ? undefined : "4 4"}
                strokeWidth="1"
              />
            );
          })}

          {points.map((pt, idx) => {
            const isHovered = hoveredIndex === idx;
            return (
              <g
                key={pt.date}
                onMouseEnter={() => setHoveredIndex(idx)}
                onMouseLeave={() => setHoveredIndex(null)}
                className="cursor-pointer"
              >
                <rect
                  x={pt.barX}
                  y={pt.yTop}
                  width={barWidth}
                  height={pt.barHeight}
                  rx="4"
                  fill={isHovered ? "#D91D36" : "#F62440"}
                  opacity={pt.rev > 0 ? (isHovered ? 1 : 0.88) : 0.15}
                />
                {idx % labelStep === 0 && (
                  <text
                    x={pt.xCenter}
                    y={height - 8}
                    textAnchor="middle"
                    fontSize="10"
                    fill="#686868"
                  >
                    {formatShortDate(pt.date)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

function AdminDashboardPage() {
  const [queryState, setQueryState] = useState({
    range: "30d",
    startDate: "",
    endDate: "",
    reloadToken: 0,
  });

  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [filterError, setFilterError] = useState("");

  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadDashboard() {
      try {
        const data = await getAdminDashboard({
          range: queryState.range,
          startDate: queryState.startDate,
          endDate: queryState.endDate,
        });
        if (!cancelled) {
          setDashboard(data);
          setError("");
        }
      } catch (err) {
        if (!cancelled) {
          setError(getErrorMessage(err));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadDashboard();

    return () => {
      cancelled = true;
    };
  }, [queryState]);

  const handleRangeSelect = (nextRange) => {
    setFilterError("");
    setCustomStart("");
    setCustomEnd("");
    setLoading(true);
    setQueryState((prev) => ({
      range: nextRange,
      startDate: "",
      endDate: "",
      reloadToken: prev.reloadToken + 1,
    }));
  };

  const handleCustomApply = (event) => {
    event.preventDefault();
    if (!customStart || !customEnd) {
      setFilterError("Select both start and end dates.");
      return;
    }
    if (customStart > customEnd) {
      setFilterError("Start date cannot be after end date.");
      return;
    }
    setFilterError("");
    setLoading(true);
    setQueryState((prev) => ({
      range: "custom",
      startDate: customStart,
      endDate: customEnd,
      reloadToken: prev.reloadToken + 1,
    }));
  };

  const handleRefresh = () => {
    setLoading(true);
    setQueryState((prev) => ({
      ...prev,
      reloadToken: prev.reloadToken + 1,
    }));
  };

  if (loading && !dashboard) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <LoaderCircle className="animate-spin text-[#F62440]" size={30} />
      </div>
    );
  }

  if (error && !dashboard) {
    return (
      <div className="rounded-2xl border border-[#EAE4DC] bg-white p-8 text-center shadow-sm">
        <p className="text-sm text-red-600">{error}</p>
        <button
          type="button"
          onClick={handleRefresh}
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#F62440] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#D91D36]"
        >
          <RefreshCw size={15} />
          Retry
        </button>
      </div>
    );
  }

  const filters = dashboard?.filters || {};
  const period = dashboard?.period || {};
  const snapshot = dashboard?.snapshot || {};

  const statusBreakdown = period.order_status_breakdown || {};
  const totalPeriodOrders = Number(period.total_orders || 0);
  const recentOrders = snapshot.recent_orders || [];
  const lowStockVariants = snapshot.low_stock_variants || [];
  const manualRefundReviews = Number(
    snapshot.outstanding_manual_refund_reviews || 0
  );

  const periodLabel =
    filters.range === "all"
      ? "All Time"
      : filters.start_date && filters.end_date
        ? `${formatDateTime(filters.start_date)} – ${formatDateTime(filters.end_date)}`
        : "Selected Period";

  return (
    <div className="w-full space-y-6">
      {/* Header & Date Filter Bar */}
      <section className="rounded-2xl border border-[#EAE4DC] bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-heading text-lg font-bold text-[#171717]">
              Store Overview
            </h2>
            <p className="mt-1 text-xs text-[#686868]">
              Period metrics ({periodLabel}) are separated from live store snapshot counts.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {RANGE_OPTIONS.map((option) => {
              const isActive =
                queryState.range === option.value &&
                !queryState.startDate &&
                !queryState.endDate;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => handleRangeSelect(option.value)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                    isActive
                      ? "bg-[#F62440] text-white"
                      : "border border-[#EAE4DC] bg-[#FFFAF3] text-[#686868] hover:text-[#171717]"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}

            <button
              type="button"
              onClick={handleRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE4DC] bg-white px-3.5 py-2 text-xs font-semibold text-[#686868] transition hover:bg-[#F3EEE7] hover:text-[#171717] disabled:opacity-60"
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
              Refresh
            </button>
          </div>
        </div>

        <form
          onSubmit={handleCustomApply}
          className="mt-4 grid grid-cols-1 gap-3 border-t border-[#EAE4DC] pt-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
        >
          <div className="min-w-0">
            <label
              htmlFor="dashboard-start-date"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#686868]"
            >
              <Calendar size={13} />
              <span>Start Date</span>
            </label>
            <input
              id="dashboard-start-date"
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="h-10 w-full min-w-0 rounded-xl border border-[#EAE4DC] bg-[#FFFAF3] px-3 text-xs text-[#171717] outline-none transition focus:border-[#F62440]"
            />
          </div>

          <div className="min-w-0">
            <label
              htmlFor="dashboard-end-date"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#686868]"
            >
              <Calendar size={13} />
              <span>End Date</span>
            </label>
            <input
              id="dashboard-end-date"
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="h-10 w-full min-w-0 rounded-xl border border-[#EAE4DC] bg-[#FFFAF3] px-3 text-xs text-[#171717] outline-none transition focus:border-[#F62440]"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex h-10 w-full min-w-[120px] shrink-0 items-center justify-center whitespace-nowrap rounded-xl bg-[#171717] px-5 text-xs font-semibold text-white transition hover:bg-[#333333] disabled:opacity-60 sm:w-auto"
          >
            Apply Range
          </button>
        </form>

        {(filterError || error) && (
          <p className="mt-3 rounded-xl border border-red-100 bg-red-50 px-3.5 py-2 text-xs text-red-700">
            {filterError || error}
          </p>
        )}
      </section>

      {/* Manual Refund Review Alert */}
      {manualRefundReviews > 0 && (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[#F5D0A9] bg-[#FFF7E8] p-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <AlertTriangle size={20} className="mt-0.5 shrink-0 text-[#B7791F]" />
            <div>
              <p className="text-sm font-bold text-[#171717]">
                {manualRefundReviews}{" "}
                {manualRefundReviews === 1
                  ? "payment requires manual refund review"
                  : "payments require manual refund review"}
              </p>
              <p className="mt-0.5 text-xs text-[#686868]">
                Late or duplicate Razorpay captures flagged for admin refund review.
              </p>
            </div>
          </div>
          <Link
            to="/admin/orders"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-[#171717] ring-1 ring-[#EAE4DC] transition hover:bg-[#FFFAF3]"
          >
            Review Orders
            <ArrowRight size={14} />
          </Link>
        </div>
      )}

      {/* Period Performance KPIs */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-heading text-sm font-bold uppercase tracking-wider text-[#686868]">
            Period Performance ({periodLabel})
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <KpiCard
            title="Net Collected Revenue"
            value={formatPrice(period.collected_revenue)}
            subtitle="Paid, non-cancelled orders minus processed refunds"
            icon={IndianRupee}
            accent="primary"
          />
          <KpiCard
            title="Period Orders"
            value={totalPeriodOrders}
            subtitle="All orders placed in selected period"
            icon={ShoppingBag}
          />
          <KpiCard
            title="Delivered Orders"
            value={Number(period.delivered_orders || 0)}
            subtitle="Orders delivered in selected period"
            icon={CheckCircle2}
            accent="success"
          />
        </div>
      </section>

      {/* Current Store Snapshot KPIs */}
      <section className="space-y-3">
        <h3 className="font-heading text-sm font-bold uppercase tracking-wider text-[#686868]">
          Current Store Snapshot
        </h3>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard
            title="Pending Orders"
            value={Number(snapshot.current_pending_orders || 0)}
            subtitle="Awaiting confirmation right now"
            icon={Clock}
            accent="warning"
          />
          <KpiCard
            title="Total Customers"
            value={Number(snapshot.total_customers || 0)}
            subtitle={`${Number(snapshot.active_customers || 0)} active accounts`}
            icon={Users}
          />
          <KpiCard
            title="Total Products"
            value={Number(snapshot.total_products || 0)}
            subtitle={`${Number(snapshot.active_products || 0)} active products`}
            icon={Package}
          />
          <KpiCard
            title="Categories"
            value={Number(snapshot.total_categories || 0)}
            subtitle="Non-deleted catalog categories"
            icon={Layers}
          />
        </div>
      </section>

      {/* Net Sales Chart & Order Status Breakdown */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="rounded-2xl border border-[#EAE4DC] bg-white p-5 shadow-sm xl:col-span-8">
          <div className="mb-4">
            <h3 className="font-heading text-base font-bold text-[#171717]">
              Net Sales
            </h3>
            <p className="mt-0.5 text-xs text-[#686868]">
              Order-date net revenue (processed refunds deducted against the corresponding order date)
            </p>
          </div>
          <NetSalesChart series={period.sales_series || []} />
        </div>

        <div className="rounded-2xl border border-[#EAE4DC] bg-white p-5 shadow-sm xl:col-span-4">
          <div className="mb-4">
            <h3 className="font-heading text-base font-bold text-[#171717]">
              Order Status Breakdown
            </h3>
            <p className="mt-0.5 text-xs text-[#686868]">
              Distribution across {totalPeriodOrders}{" "}
              {totalPeriodOrders === 1 ? "order" : "orders"} in period
            </p>
          </div>

          <div className="space-y-3">
            {ORDER_STATUS_META.map((item) => {
              const count = Number(statusBreakdown[item.key] || 0);
              const pct =
                totalPeriodOrders > 0
                  ? Math.round((count / totalPeriodOrders) * 100)
                  : 0;
              return (
                <div key={item.key}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-medium text-[#171717]">
                      {item.label}
                    </span>
                    <span className="font-semibold text-[#686868]">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#F3EEE7]">
                    <div
                      className={`h-full rounded-full transition-all ${item.barClass}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Recent Orders & Low-Stock Variants */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Recent Orders */}
        <div className="min-w-0 rounded-2xl border border-[#EAE4DC] bg-white p-5 shadow-sm xl:col-span-8">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h3 className="font-heading text-base font-bold text-[#171717]">
                Recent Orders
              </h3>
              <p className="mt-0.5 text-xs text-[#686868]">
                Latest 8 orders across the store
              </p>
            </div>
            <Link
              to="/admin/orders"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#F62440] hover:underline"
            >
              View All
              <ArrowRight size={13} />
            </Link>
          </div>

          {recentOrders.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#EAE4DC] bg-[#FFFAF3] p-8 text-center">
              <p className="text-sm font-semibold text-[#171717]">
                No orders yet
              </p>
              <p className="mt-1 text-xs text-[#686868]">
                New customer orders will appear here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EAE4DC] text-xs font-semibold uppercase tracking-wide text-[#686868]">
                    <th className="w-[155px] pb-3 pr-3">Order</th>
                    <th className="pb-3 pr-3">Customer</th>
                    <th className="whitespace-nowrap pb-3 pr-3">Total</th>
                    <th className="whitespace-nowrap pb-3 pr-3">Payment</th>
                    <th className="whitespace-nowrap pb-3 pr-3">Status</th>
                    <th className="whitespace-nowrap pb-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE4DC]">
                  {recentOrders.map((order) => {
                    const orderMeta = ORDER_STATUS_META.find(
                      (s) => s.key === order.order_status
                    );
                    const payMeta =
                      PAYMENT_STATUS_META[order.payment_status] || {
                        label: order.payment_status,
                        badgeClass: "bg-[#F3EEE7] text-[#686868]",
                      };
                    const customerLabel =
                      order.shipping_full_name ||
                      order.customer_username ||
                      order.customer_email ||
                      "Customer";

                    return (
                      <tr key={order.id} className="hover:bg-[#FFFAF3]">
                        <td className="py-3 pr-3">
                          <p
                            title={order.order_number}
                            className="block w-[140px] truncate font-mono text-xs font-semibold text-[#171717]"
                          >
                            {order.order_number}
                          </p>
                          <p className="mt-0.5 whitespace-nowrap text-xs text-[#686868]">
                            {formatDateTime(order.created_at)}
                          </p>
                        </td>
                        <td className="max-w-[190px] py-3 pr-3 text-xs text-[#171717]">
                          <p className="truncate font-medium" title={customerLabel}>
                            {customerLabel}
                          </p>
                          {order.customer_email && (
                            <p
                              className="truncate text-[#686868]"
                              title={order.customer_email}
                            >
                              {order.customer_email}
                            </p>
                          )}
                        </td>
                        <td className="whitespace-nowrap py-3 pr-3 font-semibold text-[#171717]">
                          {formatPrice(order.total_amount)}
                        </td>
                        <td className="whitespace-nowrap py-3 pr-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${payMeta.badgeClass}`}
                          >
                            {payMeta.label}
                          </span>
                        </td>
                        <td className="whitespace-nowrap py-3 pr-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                              orderMeta?.badgeClass ||
                              "bg-[#F3EEE7] text-[#686868]"
                            }`}
                          >
                            {orderMeta?.label || order.order_status}
                          </span>
                        </td>
                        <td className="whitespace-nowrap py-3 text-right">
                          <Link
                            to={`/admin/orders/${order.id}`}
                            aria-label={`View order ${order.order_number}`}
                            title={`View order ${order.order_number}`}
                            className="inline-flex rounded-lg border border-[#EAE4DC] p-2 text-[#686868] transition hover:bg-[#F3EEE7] hover:text-[#171717]"
                          >
                            <Eye size={15} />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Low-Stock Variants */}
        <div className="min-w-0 rounded-2xl border border-[#EAE4DC] bg-white p-5 shadow-sm xl:col-span-4">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h3 className="font-heading text-base font-bold text-[#171717]">
                Low-Stock Alerts
              </h3>
              <p className="mt-0.5 text-xs text-[#686868]">
                Active variants at or below threshold
              </p>
            </div>
            <Link
              to="/admin/inventory"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#F62440] hover:underline"
            >
              Inventory
              <ArrowRight size={13} />
            </Link>
          </div>

          {lowStockVariants.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#EAE4DC] bg-[#FFFAF3] p-8 text-center">
              <p className="text-sm font-semibold text-[#171717]">
                All variants stocked
              </p>
              <p className="mt-1 text-xs text-[#686868]">
                No active variants are currently at or below their low-stock threshold.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {lowStockVariants.map((variant) => {
                const isOut = Number(variant.stock_quantity) === 0;
                return (
                  <div
                    key={variant.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#EAE4DC] bg-[#FFFAF3] p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#171717]">
                        {variant.product_name}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-[#686868]">
                        {variant.sku} · Size {variant.size} · {variant.color}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${
                        isOut
                          ? "bg-[#FFF0F1] text-[#D94B5B]"
                          : "bg-[#FFF7E8] text-[#B7791F]"
                      }`}
                    >
                      {variant.stock_quantity} left
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

export default AdminDashboardPage;
