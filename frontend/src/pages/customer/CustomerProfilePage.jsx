import { Link, useNavigate } from "react-router";
import {
  UserRound,
  Package,
  MapPin,
  Heart,
  Settings,
  LogOut,
  Pencil,
  Wallet,
} from "lucide-react";

import CustomerNavbar from "../../components/customer/CustomerNavbar";
import CustomerFooter from "../../components/customer/CustomerFooter";
import { useAuth } from "../../context/AuthContext";
import { useCustomerProfile } from "../../context/CustomerProfileContext";

function CustomerProfilePage() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const { profile, profileImagePreview } = useCustomerProfile();

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const menuItems = [
    { label: "My Profile", icon: UserRound, path: "/profile", active: true },
    { label: "My Orders", icon: Package, path: "/orders" },
    { label: "Sneaks Wallet", icon: Wallet, path: "/wallet" },
    { label: "Address Book", icon: MapPin, path: "/profile/addresses" },
    { label: "Wishlist", icon: Heart, path: "/wishlist" },
    { label: "Account Settings", icon: Settings, path: "/profile/settings" },
  ];

  return (
    <div className="min-h-screen bg-[#FFFAF3]">
      <CustomerNavbar />

      <main className="mx-auto max-w-[1280px] px-5 pb-16 pt-12 sm:px-8">
        {/* Page Heading */}
        <section className="mb-10">
          <h1 className="text-3xl font-bold tracking-tight text-[#171717]">
            My Account
          </h1>
          <p className="mt-2 text-[15px] text-[#686868]">
            Manage your profile, orders, and account settings.
          </p>
        </section>

        {/* Profile Summary */}
        <section className="mb-9 flex min-h-[206px] flex-col items-start justify-between gap-6 rounded-2xl border border-[#EAE4DC] bg-white p-7 sm:flex-row sm:items-center sm:px-9 sm:py-8">
          <div className="flex items-center gap-6">
            {profileImagePreview ? (
              <img
                src={profileImagePreview}
                alt={profile.fullName}
                className="h-24 w-24 shrink-0 rounded-full border border-[#EAE4DC] object-cover"
              />
            ) : (
              <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-full bg-[#F3EEE7] text-[#686868]">
                <UserRound size={34} strokeWidth={1.5} />
              </div>
            )}

            <div className="min-w-0">
              <h2 className="text-xl font-bold text-[#171717] sm:text-2xl">
                {profile.fullName}
              </h2>
              <p className="mt-2 text-sm text-[#686868]">{profile.email}</p>
            </div>
          </div>

          <Link
            to="/profile/edit"
            className="inline-flex min-w-[168px] items-center justify-center gap-2 rounded-lg bg-[#F62440] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#D91D36]"
          >
            <Pencil size={15} />
            Edit Profile
          </Link>
        </section>

        {/* Account Content */}
        <div className="grid grid-cols-1 items-start gap-7 lg:grid-cols-[261px_minmax(0,1fr)]">
          {/* Sidebar */}
          <aside className="rounded-2xl border border-[#EAE4DC] bg-white p-3.5">
            <nav className="space-y-2">
              {menuItems.map((item) => {
                const Icon = item.icon;

                return (
                  <Link
                    key={item.label}
                    to={item.path}
                    className={`flex min-h-[45px] items-center gap-3 rounded-lg px-4 py-3 text-sm font-semibold transition ${
                      item.active
                        ? "bg-[#F62440] text-white"
                        : "text-[#171717] hover:bg-[#F8F3ED]"
                    }`}
                  >
                    <Icon size={19} strokeWidth={1.8} />
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <div className="my-2" />

            <button
              type="button"
              onClick={handleLogout}
              className="flex min-h-[45px] w-full items-center gap-3 rounded-lg px-4 py-3 text-sm font-semibold text-[#F62440] transition hover:bg-red-50"
            >
              <LogOut size={19} strokeWidth={1.8} />
              Logout
            </button>
          </aside>

          {/* Personal Information */}
          <section className="rounded-2xl border border-[#EAE4DC] bg-white px-7 py-8 sm:px-9">
            <div className="mb-6 flex items-center justify-between gap-4">
              <h2 className="text-xl font-bold text-[#171717]">
                Personal Information
              </h2>

              <Link
                to="/profile/edit"
                className="inline-flex items-center gap-2 text-sm font-semibold text-[#F62440] hover:text-[#D91D36]"
              >
                <Pencil size={15} />
                Edit
              </Link>
            </div>

            <div className="space-y-7">
              <ProfileField label="Full Name" value={profile.fullName} />
              <ProfileField label="Email Address" value={profile.email} />
              <ProfileField label="Phone Number" value={profile.phoneNumber} />
              <ProfileField label="Username" value={profile.username} />
            </div>

            <Link
              to="/profile/edit"
              className="mt-9 inline-flex min-w-[150px] items-center justify-center rounded-lg bg-[#F62440] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#D91D36]"
            >
              Edit Profile
            </Link>
          </section>
        </div>
      </main>

      <CustomerFooter />
    </div>
  );
}

function ProfileField({ label, value }) {
  return (
    <div>
      <p className="mb-2 text-sm font-medium text-[#686868]">{label}</p>
      <p className="break-words text-[15px] font-medium text-[#171717]">
        {value || "Not provided"}
      </p>
    </div>
  );
}

export default CustomerProfilePage;
