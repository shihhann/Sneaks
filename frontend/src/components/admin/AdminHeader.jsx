
import { useLocation } from "react-router";
import { Menu, Bell, ChevronRight, LogOut } from "lucide-react";

const pageTitles = {
  "/admin/dashboard": "Dashboard",
  "/admin/customers": "Customers",
  "/admin/products": "Products",
  "/admin/categories": "Categories",
  "/admin/orders": "Orders",
  "/admin/inventory": "Inventory",
  "/admin/coupons": "Coupons",
  "/admin/reviews": "Reviews",
  "/admin/returns": "Returns",
  "/admin/notifications": "Notifications",
  "/admin/settings": "Settings",
};

function AdminHeader({ user, onToggleSidebar, onLogout }) {
  const location = useLocation();

  const currentPage =
    pageTitles[location.pathname] || "Admin";

  const initials = user
    ? `${user.first_name?.[0] || ""}${user.last_name?.[0] || ""}`
        .toUpperCase() || user.username?.slice(0, 2).toUpperCase()
    : "AD";

  const displayName =
    [user?.first_name, user?.last_name].filter(Boolean).join(" ") ||
    user?.username ||
    "Administrator";

  return (
    <header className="relative z-20 flex h-[76px] w-full shrink-0 items-center justify-between border-b border-[#EAE4DC] bg-white px-4 sm:px-6 lg:px-8">

      {/* Left Section */}
      <div className="flex min-w-0 items-center gap-4">

        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Toggle sidebar"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#686868] transition hover:bg-[#F3EEE7] hover:text-[#F62440]"
        >
          <Menu size={21} />
        </button>

        <div className="min-w-0">
          <div className="hidden items-center gap-2 text-xs text-[#99918A] sm:flex">
            <span>Admin</span>
            <ChevronRight size={13} />
            <span className="font-medium text-[#F62440]">
              {currentPage}
            </span>
          </div>

          <h1 className="truncate font-heading text-lg font-bold text-[#171717] sm:mt-1 sm:text-xl">
            {currentPage}
          </h1>
        </div>
      </div>

      {/* Right Section */}
      <div className="flex shrink-0 items-center gap-3 sm:gap-5">

        {/* Notifications - functionality will be integrated later */}
        <div
          className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-[#F3EEE7] text-[#686868]"
          aria-label="Notifications"
          title="Notifications"
        >
          <Bell size={19} />
        </div>

        <div className="h-9 w-px bg-[#EAE4DC]" />

        {/* Admin Profile */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F62440] text-sm font-bold text-white">
            {initials}
          </div>

          <div className="hidden min-w-0 sm:block">
            <p className="max-w-[150px] truncate text-sm font-semibold text-[#171717]">
              {displayName}
            </p>
            <p className="mt-0.5 text-xs capitalize text-[#686868]">
              {user?.role || "Admin"}
            </p>
          </div>
        </div>

        {onLogout && (
          <button
            type="button"
            onClick={onLogout}
            aria-label="Logout"
            title="Logout"
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#EAE4DC] bg-white px-3 text-xs font-semibold text-[#686868] transition hover:border-[#F62440] hover:bg-[#FFF0F1] hover:text-[#F62440]"
          >
            <LogOut size={16} />
            <span className="hidden sm:inline">Logout</span>
          </button>
        )}
      </div>
    </header>
  );
}

export default AdminHeader;
