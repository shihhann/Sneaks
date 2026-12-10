import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import {
  Search,
  X,
  Users,
  UserCheck,
  UserX,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  RefreshCw,
  SlidersHorizontal,
  Eye,
  Pencil,
  ArrowUpRight,
} from "lucide-react";

import { getAdminCustomers } from "../../services/adminUserService";

const PAGE_SIZE = 10;

function getCustomerName(customer) {
  const fullName =
    `${customer.first_name || ""} ${customer.last_name || ""}`.trim();

  return fullName || customer.username || "Unnamed customer";
}

function getInitials(customer) {
  return getCustomerName(customer)
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function formatDate(dateString) {
  if (!dateString) return "—";

  const date = new Date(dateString);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function StatCard({ label, value, icon: Icon, description, tone }) {
  const tones = {
    neutral: "bg-[#F5F0E9] text-[#684E49]",
    success: "bg-[#E8F4EC] text-[#27804A]",
    danger: "bg-[#FCEAEC] text-[#C8102E]",
  };

  return (
    <div className="rounded-2xl border border-[#EAE4DC] bg-white p-5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm font-medium text-[#806F68]">{label}</p>

          <p className="mt-3 text-3xl font-bold tracking-tight text-[#171717]">
            {value}
          </p>

          <p className="mt-2 text-xs text-[#806F68]">{description}</p>
        </div>

        <div
          className={`flex h-11 w-11 items-center justify-center rounded-xl ${tones[tone]}`}
        >
          <Icon size={21} />
        </div>
      </div>
    </div>
  );
}

function AdminCustomersPage() {
  const navigate = useNavigate();

  const [customers, setCustomers] = useState([]);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const data = await getAdminCustomers({
        search,
        page,
        pageSize: PAGE_SIZE,
      });

      setCustomers(data.results || []);
      setTotalCount(data.count || 0);
    } catch (err) {
      setCustomers([]);
      setTotalCount(0);

      setError(
        err.response?.data?.detail ||
          "Unable to load customers. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }, [search, page]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const filteredCustomers = useMemo(() => {
    if (statusFilter === "active") {
      return customers.filter((customer) => customer.is_active);
    }

    if (statusFilter === "blocked") {
      return customers.filter((customer) => !customer.is_active);
    }

    return customers;
  }, [customers, statusFilter]);

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  const handleSearch = (event) => {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  const clearSearch = () => {
    setSearchInput("");
    setSearch("");
    setPage(1);
  };

  const handleStatusChange = (value) => {
    setStatusFilter(value);
    setPage(1);
  };

  // Open customer details in read-only view mode.
  const handleViewCustomer = (customerId) => {
    navigate(`/admin/customers/${customerId}`);
  };

  // Open the same details page with edit mode enabled.
  const handleEditCustomer = (customerId) => {
    navigate(`/admin/customers/${customerId}`, {
      state: { openEdit: true },
    });
  };

  const activeCount = customers.filter((customer) => customer.is_active).length;

  const blockedCount = customers.filter(
    (customer) => !customer.is_active,
  ).length;

  return (
    <div className="mx-auto w-full max-w-[1500px] space-y-7">
      {/* Page Heading */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#F62440]">
            Customer Management
          </p>

          <h1 className="font-heading text-3xl font-extrabold tracking-tight text-[#171717]">
            Customers
          </h1>

          <p className="mt-2 text-sm text-[#806F68]">
            Manage your registered customers and their account information.
          </p>
        </div>

        <button
          type="button"
          onClick={loadCustomers}
          disabled={loading}
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#EAE4DC] bg-white px-4 text-sm font-semibold text-[#684E49] shadow-sm transition-all duration-200 hover:border-[#D8CCC2] hover:bg-[#FAF7F2] hover:shadow disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {/* Statistics */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          label="Total Customers"
          value={totalCount}
          description="Matching registered customers"
          icon={Users}
          tone="neutral"
        />

        <StatCard
          label="Active on Current Page"
          value={activeCount}
          description="Active customers on this page"
          icon={UserCheck}
          tone="success"
        />

        <StatCard
          label="Blocked on Current Page"
          value={blockedCount}
          description="Blocked customers on this page"
          icon={UserX}
          tone="danger"
        />
      </section>

      {/* Customers Table Card */}
      <section className="overflow-hidden rounded-2xl border border-[#EAE4DC] bg-white shadow-sm">
        {/* Toolbar */}
        <div className="flex flex-col gap-4 border-b border-[#EAE4DC] p-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-heading text-lg font-bold text-[#171717]">
              Customer Directory
            </h2>

            <p className="mt-1 text-xs text-[#806F68]">
              {totalCount} registered customers
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <form
              onSubmit={handleSearch}
              className="flex h-11 min-w-0 items-center gap-2 rounded-xl border border-[#EAE4DC] bg-white px-3 transition focus-within:border-[#F62440] focus-within:ring-2 focus-within:ring-[#F62440]/10 sm:w-[320px]"
            >
              <Search size={17} className="shrink-0 text-[#806F68]" />

              <input
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search name, email or phone..."
                className="min-w-0 flex-1 bg-transparent text-sm text-[#171717] outline-none placeholder:text-[#A69A93]"
              />

              {searchInput && (
                <button
                  type="button"
                  onClick={clearSearch}
                  aria-label="Clear search"
                  className="rounded-lg p-1.5 text-[#806F68] transition hover:bg-[#F5F0E9] hover:text-[#171717]"
                >
                  <X size={16} />
                </button>
              )}

              <button
                type="submit"
                className="inline-flex h-8 items-center justify-center rounded-lg bg-[#F62440] px-3 text-xs font-bold text-white shadow-sm transition-all duration-200 hover:bg-[#D91D36] hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#F62440]/30 focus:ring-offset-2"
              >
                Search
              </button>
            </form>

            <div className="flex h-11 items-center gap-2 rounded-xl border border-[#EAE4DC] bg-white px-3 transition focus-within:border-[#F62440]">
              <SlidersHorizontal size={16} className="text-[#806F68]" />

              <select
                value={statusFilter}
                onChange={(event) => handleStatusChange(event.target.value)}
                className="bg-transparent text-sm font-medium text-[#684E49] outline-none"
                aria-label="Filter customers by status"
              >
                <option value="all">All Status</option>
                <option value="active">Active</option>
                <option value="blocked">Blocked</option>
              </select>
            </div>
          </div>
        </div>

        {/* Error */}
        {error && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-red-100 bg-red-50 px-5 py-3">
            <p className="text-sm text-red-700">{error}</p>

            <button
              type="button"
              onClick={loadCustomers}
              className="rounded-lg px-3 py-1.5 text-sm font-semibold text-red-700 transition hover:bg-red-100"
            >
              Retry
            </button>
          </div>
        )}

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1050px] border-collapse text-left">
            <thead>
              <tr className="bg-[#FAF7F2] text-[11px] font-bold uppercase tracking-[0.12em] text-[#806F68]">
                <th className="px-6 py-4">Customer</th>
                <th className="px-6 py-4">Customer ID</th>
                <th className="px-6 py-4">Phone</th>
                <th className="px-6 py-4">Joined Date</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[#F0EBE5]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-16 text-center">
                    <LoaderCircle
                      size={25}
                      className="mx-auto animate-spin text-[#F62440]"
                    />

                    <p className="mt-3 text-sm text-[#806F68]">
                      Loading customers...
                    </p>
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-6 py-14 text-center text-sm text-[#806F68]"
                  >
                    Customer data could not be loaded.
                  </td>
                </tr>
              ) : filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-16 text-center">
                    <Users size={28} className="mx-auto text-[#B9A9A0]" />

                    <p className="mt-3 text-sm font-semibold text-[#684E49]">
                      No customers found
                    </p>

                    <p className="mt-1 text-xs text-[#806F68]">
                      Try changing your search or status filter.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredCustomers.map((customer) => (
                  <tr
                    key={customer.id}
                    className="transition-colors duration-150 hover:bg-[#FFFCF8]"
                  >
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#F2D9DC] bg-[#FCEAEC] text-xs font-bold text-[#F62440]">
                          {getInitials(customer)}
                        </div>

                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#171717]">
                            {getCustomerName(customer)}
                          </p>

                          <p className="mt-1 max-w-[230px] truncate text-xs text-[#806F68]">
                            {customer.email || "No email"}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-6 py-4 text-sm font-semibold text-[#684E49]">
                      #{customer.id}
                    </td>

                    <td className="px-6 py-4 text-sm text-[#684E49]">
                      {customer.phone_number || "—"}
                    </td>

                    <td className="px-6 py-4 text-sm text-[#684E49]">
                      {formatDate(customer.date_joined)}
                    </td>

                    <td className="px-6 py-4">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${
                          customer.is_active
                            ? "bg-[#E8F4EC] text-[#27804A]"
                            : "bg-[#FCEAEC] text-[#C8102E]"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            customer.is_active ? "bg-[#27804A]" : "bg-[#C8102E]"
                          }`}
                        />

                        {customer.is_active ? "Active" : "Blocked"}
                      </span>
                    </td>

                    {/* Customer Actions */}
                    <td className="px-6 py-4">
                      <div className="flex items-center justify-end gap-2.5">
                        {/* View Button */}
                        <button
                          type="button"
                          onClick={() => handleViewCustomer(customer.id)}
                          title="View customer details"
                          aria-label={`View ${getCustomerName(customer)}`}
                          className="group inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-[#EAE4DC] bg-white px-3.5 text-xs font-bold text-[#684E49] shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-[#D5C6BB] hover:bg-[#FAF7F2] hover:text-[#171717] hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#684E49]/20 focus:ring-offset-2"
                        >
                          <Eye
                            size={15}
                            className="transition-transform duration-200 group-hover:scale-110"
                          />
                          View
                        </button>

                        {/* Edit Button */}
                        <button
                          type="button"
                          onClick={() => handleEditCustomer(customer.id)}
                          title="Edit customer information"
                          aria-label={`Edit ${getCustomerName(customer)}`}
                          className="group inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#F62440] px-4 text-xs font-bold text-white shadow-sm shadow-[#F62440]/20 transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#D91D36] hover:shadow-md hover:shadow-[#F62440]/25 focus:outline-none focus:ring-2 focus:ring-[#F62440]/40 focus:ring-offset-2"
                        >
                          <Pencil
                            size={14}
                            className="transition-transform duration-200 group-hover:rotate-[-8deg]"
                          />
                          Edit
                          <ArrowUpRight
                            size={13}
                            className="opacity-70 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                          />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex flex-col gap-3 border-t border-[#EAE4DC] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-[#806F68]">
            Showing{" "}
            <span className="font-semibold text-[#684E49]">
              {totalCount === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}
              {"–"}
              {Math.min(page * PAGE_SIZE, totalCount)}
            </span>{" "}
            of{" "}
            <span className="font-semibold text-[#684E49]">{totalCount}</span>{" "}
            customers
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page <= 1 || loading}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#EAE4DC] bg-white text-[#684E49] transition-all hover:border-[#D5C6BB] hover:bg-[#F5F0E9] disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft size={17} />
            </button>

            <span className="min-w-[100px] text-center text-xs font-semibold text-[#684E49]">
              Page {totalPages === 0 ? 0 : page} of {totalPages}
            </span>

            <button
              type="button"
              onClick={() =>
                setPage((current) => Math.min(totalPages, current + 1))
              }
              disabled={page >= totalPages || loading}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#EAE4DC] bg-white text-[#684E49] transition-all hover:border-[#D5C6BB] hover:bg-[#F5F0E9] disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight size={17} />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

export default AdminCustomersPage;
