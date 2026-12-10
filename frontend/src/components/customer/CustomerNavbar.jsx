
import { useState } from "react";
import { NavLink, Link, useNavigate } from "react-router";
import {
  Search,
  Heart,
  ShoppingBag,
  UserRound,
  Menu,
  X,
} from "lucide-react";

const navigationLinks = [
  { label: "Home", path: "/" },
  { label: "Shop", path: "/shop" },
];

function CustomerNavbar() {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    const trimmed = searchQuery.trim();
    setMobileMenuOpen(false);
    navigate(trimmed ? `/shop?search=${encodeURIComponent(trimmed)}` : "/shop");
  };

  return (
    <header className="sticky top-0 z-40 w-full border-b border-[#EAE4DC] bg-[#FFFAF3]">
      <div className="mx-auto flex h-[72px] max-w-[1440px] items-center justify-between px-5 sm:px-8 lg:px-12">

        {/* Logo */}
        <Link
          to="/"
          className="shrink-0 font-heading text-[25px] font-extrabold tracking-tight text-[#171717]"
          aria-label="Sneaks Home"
        >
          SNEAKS
        </Link>

        {/* Desktop Navigation */}
        <nav className="hidden items-center gap-7 lg:flex">
          {navigationLinks.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === "/"}
              className={({ isActive }) =>
                `text-[13px] font-medium transition-colors ${
                  isActive
                    ? "text-[#F62440]"
                    : "text-[#343434] hover:text-[#F62440]"
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* Search */}
        <form
          onSubmit={handleSearchSubmit}
          className="hidden h-[38px] w-[190px] items-center gap-2 rounded-md border border-[#EAE4DC] bg-white px-3 xl:flex"
        >
          <Search size={15} className="shrink-0 text-[#686868]" />

          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search sneakers..."
            aria-label="Search sneakers"
            className="w-full min-w-0 bg-transparent text-[11px] outline-none placeholder:text-[#929292]"
          />
        </form>

        {/* Action Icons */}
        <div className="flex items-center gap-4 sm:gap-6">

          <Link
            to="/wishlist"
            aria-label="Wishlist"
            className="text-[#171717] transition-colors hover:text-[#F62440]"
          >
            <Heart size={20} strokeWidth={1.8} />
          </Link>

          <Link
            to="/cart"
            aria-label="Shopping cart"
            className="text-[#171717] transition-colors hover:text-[#F62440]"
          >
            <ShoppingBag size={20} strokeWidth={1.8} />
          </Link>

          <Link
            to="/profile"
            aria-label="My profile"
            className="text-[#171717] transition-colors hover:text-[#F62440]"
          >
            <UserRound size={20} strokeWidth={1.8} />
          </Link>

          {/* Mobile Menu Button */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((current) => !current)}
            className="text-[#171717] lg:hidden"
            aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation */}
      {mobileMenuOpen && (
        <nav className="border-t border-[#EAE4DC] bg-[#FFFAF3] px-6 py-4 lg:hidden">
          <div className="flex flex-col gap-4">
            {navigationLinks.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === "/"}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `text-sm font-medium ${
                    isActive ? "text-[#F62440]" : "text-[#343434]"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}

            <form
              onSubmit={handleSearchSubmit}
              className="flex h-10 items-center gap-2 rounded-md border border-[#EAE4DC] bg-white px-3"
            >
              <Search size={16} className="text-[#686868]" />

              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search sneakers..."
                className="w-full bg-transparent text-sm outline-none"
              />
            </form>
          </div>
        </nav>
      )}
    </header>
  );
}

export default CustomerNavbar;
