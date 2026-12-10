
import { Link } from "react-router";

const quickLinks = [
  { label: "Home", to: "/" },
  { label: "Shop Sneakers", to: "/shop" },
  { label: "My Orders", to: "/orders" },
  { label: "Sneaks Wallet", to: "/wallet" },
];

const serviceLinks = [
  { label: "My Profile", to: "/profile" },
  { label: "Wishlist", to: "/wishlist" },
  { label: "Returns & Refunds", to: "/returns" },
  { label: "Shopping Cart", to: "/cart" },
];

const socialLinks = [
  { label: "Email Us", href: "mailto:support@sneaks.com" },
];

function CustomerFooter() {
  return (
    <footer className="bg-[#171717] text-white">
      <div className="mx-auto max-w-[1440px] px-6 pb-7 pt-12 sm:px-10 lg:px-14 lg:pt-14">
        {/* Main Footer Content */}
        <div className="grid grid-cols-2 gap-x-8 gap-y-10 border-b border-white/15 pb-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-12 lg:pb-12">

          {/* Brand */}
          <div className="col-span-2 lg:col-span-1">
            <Link
              to="/"
              className="inline-block font-heading text-3xl font-extrabold tracking-tight text-white transition hover:text-[#F62440]"
            >
              SNEAKS<span className="text-[#F62440]"> //</span>
            </Link>

            <p className="mt-5 max-w-[260px] text-sm leading-7 text-white/55">
              Step into style with premium sneakers made for every journey.
            </p>
          </div>

          {/* Quick Links */}
          <div>
            <h3 className="text-sm font-bold tracking-wide text-white">
              Quick Links
            </h3>

            <ul className="mt-5 space-y-3">
              {quickLinks.map((link) => (
                <li key={link.label}>
                  <Link
                    to={link.to}
                    className="text-sm text-white/55 transition-colors duration-200 hover:text-[#F62440]"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Customer Service */}
          <div>
            <h3 className="text-sm font-bold tracking-wide text-white">
              Customer Service
            </h3>

            <ul className="mt-5 space-y-3">
              {serviceLinks.map((link) => (
                <li key={link.label}>
                  <Link
                    to={link.to}
                    className="text-sm text-white/55 transition-colors duration-200 hover:text-[#F62440]"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Connect With Us */}
          <div>
            <h3 className="text-sm font-bold tracking-wide text-white">
              Connect With Us
            </h3>

            <ul className="mt-5 space-y-3">
              {socialLinks.map((link) => (
                <li key={link.label}>
                  <a
                    href={link.href}
                    onClick={
                      link.href === "#"
                        ? (event) => event.preventDefault()
                        : undefined
                    }
                    className="text-sm text-white/55 transition-colors duration-200 hover:text-[#F62440]"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Copyright */}
        <div className="flex flex-col items-center justify-center gap-3 pt-7 text-center">
          <p className="text-xs text-white/45">
            © {new Date().getFullYear()} SNEAKS. All rights reserved.
          </p>

          <p className="text-[11px] font-medium tracking-wider text-white/35">
            STEP INTO STYLE.
          </p>
        </div>
      </div>
    </footer>
  );
}

export default CustomerFooter;
