
import {
  Heart,
  Search,
  ShoppingBag,
  UserRound,
} from 'lucide-react'

import { Link, NavLink } from 'react-router'

const navigationLinks = [
  { label: 'Home', path: '/' },
  { label: 'Shop', path: '/shop' },
  { label: 'New Arrivals', path: '/new-arrivals' },
  { label: 'About', path: '/about' },
]

function Navbar() {
  return (
    <header className="w-full bg-[var(--color-background)]">
      <nav
        aria-label="Main navigation"
        className="mx-auto flex h-20 w-full max-w-[1280px] items-center justify-between px-5 sm:px-8 lg:px-0"
      >
        {/* Logo */}
        <Link
          to="/"
          aria-label="Sneaks home"
          className="shrink-0 font-heading text-[24px] font-bold tracking-tight text-[var(--color-text-primary)]"
        >
          SNEAKS
        </Link>

        {/* Navigation Links */}
        <div className="hidden items-center gap-5 md:flex lg:gap-6">
          {navigationLinks.map((item) => (
            <NavLink
              key={item.label}
              to={item.path}
              className={({ isActive }) =>
                `whitespace-nowrap text-[14px] font-medium transition-colors duration-200 hover:text-[var(--color-primary)] ${
                  isActive
                    ? 'text-[var(--color-text-primary)]'
                    : 'text-[var(--color-text-primary)]'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </div>

        {/* Search */}
        <form
          role="search"
          onSubmit={(event) => event.preventDefault()}
          className="hidden h-10 w-[220px] items-center gap-2 rounded-[8px] border border-[var(--color-border)] bg-white px-3 transition-colors focus-within:border-[var(--color-primary)] sm:flex"
        >
          <Search
            size={18}
            strokeWidth={1.8}
            className="shrink-0 text-[var(--color-text-secondary)]"
          />

          <input
            type="search"
            name="search"
            placeholder="Search sneakers..."
            aria-label="Search sneakers"
            className="w-full bg-transparent text-[13px] text-[var(--color-text-primary)] outline-none placeholder:text-[var(--color-text-secondary)]"
          />
        </form>

        {/* Action Icons */}
        <div className="flex shrink-0 items-center gap-6">
          <Link
            to="/wishlist"
            aria-label="Wishlist"
            className="rounded-full p-1 text-[var(--color-text-primary)] transition-colors duration-200 hover:text-[var(--color-primary)] focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]"
          >
            <Heart size={22} strokeWidth={1.8} />
          </Link>

          <Link
            to="/cart"
            aria-label="Shopping cart"
            className="rounded-full p-1 text-[var(--color-text-primary)] transition-colors duration-200 hover:text-[var(--color-primary)] focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]"
          >
            <ShoppingBag size={22} strokeWidth={1.8} />
          </Link>

          <Link
            to="/profile"
            aria-label="My account"
            className="rounded-full p-1 text-[var(--color-text-primary)] transition-colors duration-200 hover:text-[var(--color-primary)] focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]"
          >
            <UserRound size={21} strokeWidth={1.8} />
          </Link>
        </div>
      </nav>
    </header>
  )
}

export default Navbar
