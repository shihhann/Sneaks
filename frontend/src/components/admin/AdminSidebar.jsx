import { NavLink } from "react-router";
import {
  LayoutDashboard,
  Package,
  Layers,
  ShoppingBag,
  Users,
  Warehouse,
  TicketPercent,
  Star,
  RotateCcw,
  Settings,
} from "lucide-react";

const navigationGroups = [
  {
    title: "OVERVIEW",
    items: [
      { label: "Dashboard", path: "/admin/dashboard", icon: LayoutDashboard },
    ],
  },
  {
    title: "MANAGEMENT",
    items: [
      { label: "Products", path: "/admin/products", icon: Package },
      { label: "Categories", path: "/admin/categories", icon: Layers },
      { label: "Orders", path: "/admin/orders", icon: ShoppingBag },
      { label: "Customers", path: "/admin/customers", icon: Users },
      { label: "Inventory", path: "/admin/inventory", icon: Warehouse },
      { label: "Coupons", path: "/admin/coupons", icon: TicketPercent },
      { label: "Reviews", path: "/admin/reviews", icon: Star },
      { label: "Returns", path: "/admin/returns", icon: RotateCcw },
    ],
  },
];

function AdminSidebar({ collapsed = false }) {
  return (
    <aside
      className={`relative flex h-screen shrink-0 flex-col border-r border-[#EAE4DC] bg-white transition-[width] duration-300 ${
        collapsed ? "w-[82px]" : "w-[260px]"
      }`}
    >
      {/* Brand */}
      <div
        className={`flex h-[76px] shrink-0 items-center border-b border-[#EAE4DC] ${
          collapsed ? "justify-center px-3" : "px-7"
        }`}
      >
        <NavLink
          to="/admin/dashboard"
          className="flex min-w-0 items-center gap-3"
          aria-label="Sneaks Admin"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F62440] font-heading text-xl font-extrabold text-white">
            S
          </span>

          {!collapsed && (
            <span className="min-w-0">
              <span className="block font-heading text-xl font-extrabold tracking-tight text-[#171717]">
                Sneaks
              </span>
              <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-[0.18em] text-[#686868]">
                Admin Panel
              </span>
            </span>
          )}
        </NavLink>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-7 overflow-y-auto px-3 py-6">
        {navigationGroups.map((group) => (
          <div key={group.title}>
            {!collapsed && (
              <p className="mb-3 px-3 text-[10px] font-bold tracking-[0.16em] text-[#A39A92]">
                {group.title}
              </p>
            )}

            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;

                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    title={collapsed ? item.label : undefined}
                    className={({ isActive }) =>
                      `group relative flex h-11 items-center rounded-xl text-sm font-medium transition-all duration-200 ${
                        collapsed ? "justify-center px-2" : "gap-3 px-3"
                      } ${
                        isActive
                          ? "bg-[#FFF0F1] text-[#F62440]"
                          : "text-[#686868] hover:bg-[#F8F5F0] hover:text-[#171717]"
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <span className="absolute bottom-2 left-0 top-2 w-[3px] rounded-r-full bg-[#F62440]" />
                        )}

                        <Icon
                          size={19}
                          strokeWidth={isActive ? 2.3 : 1.8}
                          className="shrink-0"
                        />

                        {!collapsed && (
                          <span className="truncate">{item.label}</span>
                        )}
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="shrink-0 border-t border-[#EAE4DC] p-4">
        <div
          className={`flex items-center rounded-xl bg-[#F8F5F0] p-3 ${
            collapsed ? "justify-center" : "gap-3"
          }`}
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-[#F62440]">
            <Settings size={18} />
          </div>

          {!collapsed && (
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#171717]">
                Sneaks Store
              </p>
              <p className="mt-0.5 text-[10px] text-[#686868]">
                Management Portal
              </p>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

export default AdminSidebar;
