import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";

import CustomerNavbar from "../../components/customer/CustomerNavbar";
import CustomerFooter from "../../components/customer/CustomerFooter";

import {
  getCart,
  updateCartItem,
  removeCartItem,
} from "../../services/cartService";

const formatPrice = (price) => `₹${Number(price || 0).toLocaleString("en-IN")}`;
const MAX_CART_ITEM_QUANTITY = 10;

function CartPage() {
  const [cart, setCart] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionItemId, setActionItemId] = useState(null);

  // Fetch customer's cart
  useEffect(() => {
    let isMounted = true;

    const fetchCart = async () => {
      try {
        setLoading(true);
        setError("");

        const data = await getCart();

        if (isMounted) {
          setCart(data);
        }
      } catch (err) {
        console.error("Failed to fetch cart:", err);

        if (isMounted) {
          setError(
            err.response?.data?.detail ||
              "Unable to load your cart. Please try again.",
          );
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    fetchCart();

    return () => {
      isMounted = false;
    };
  }, []);

  // Update item quantity
  const handleQuantityChange = async (item, newQuantity) => {
    if (
      !Number.isInteger(newQuantity) ||
      newQuantity < 1 ||
      actionItemId !== null
    ) {
      return;
    }

    if (
      newQuantity > item.quantity &&
      (!item.is_available ||
        newQuantity > item.available_stock ||
        newQuantity > MAX_CART_ITEM_QUANTITY)
    ) {
      return;
    }

    try {
      setActionItemId(item.id);
      setError("");

      const updatedCart = await updateCartItem(item.id, newQuantity);

      setCart(updatedCart);
    } catch (err) {
      console.error("Failed to update cart quantity:", err);

      setError(
        err.response?.data?.quantity?.[0] ||
          err.response?.data?.detail ||
          "Unable to update quantity. Please try again.",
      );
    } finally {
      setActionItemId(null);
    }
  };

  // Remove item from cart
  const handleRemoveItem = async (itemId) => {
    if (actionItemId !== null) return;

    try {
      setActionItemId(itemId);
      setError("");

      const updatedCart = await removeCartItem(itemId);

      setCart(updatedCart);
    } catch (err) {
      console.error("Failed to remove cart item:", err);

      setError(
        err.response?.data?.detail ||
          "Unable to remove this item. Please try again.",
      );
    } finally {
      setActionItemId(null);
    }
  };

  const items = cart?.items || [];
  const subtotal = cart?.summary?.subtotal || "0.00";
  const isEmpty = !loading && items.length === 0;
  const hasUnavailableItems = items.some((item) => !item.is_available);
  const canProceedToCheckout =
    items.length > 0 && !hasUnavailableItems && actionItemId === null;

  return (
    <div className="flex min-h-screen flex-col bg-[#FFFAF3]">
      <CustomerNavbar />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-5 py-10 sm:px-8 lg:px-12">
        <h1 className="mb-10 text-center font-heading text-2xl font-bold text-[#171717] sm:text-left sm:text-3xl">
          Your Shopping Cart
        </h1>

        {/* Loading */}
        {loading && (
          <div className="flex min-h-[300px] items-center justify-center">
            <p className="text-sm text-[#686868]">Loading your cart...</p>
          </div>
        )}

        {/* Error */}
        {!loading && error && (
          <div
            role="alert"
            className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600"
          >
            {error}
          </div>
        )}

        {/* Empty Cart */}
        {isEmpty && (
          <div className="flex min-h-[350px] flex-col items-center justify-center text-center">
            <ShoppingBag
              size={48}
              strokeWidth={1.3}
              className="text-[#929292]"
            />

            <h2 className="mt-5 font-heading text-xl font-semibold text-[#171717]">
              Your cart is empty
            </h2>

            <p className="mt-2 text-sm text-[#686868]">
              Looks like you haven't added anything to your cart yet.
            </p>

            <Link
              to="/shop"
              className="mt-6 rounded-lg bg-[#F62440] px-8 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#dc1d36]"
            >
              Explore Sneakers
            </Link>
          </div>
        )}

        {/* Cart Content */}
        {!loading && items.length > 0 && (
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(300px,0.95fr)] lg:gap-10">
            {/* Cart Items */}
            <section className="space-y-5">
              {items.map((item) => {
                const product = item.product || {};
                const variant = item.variant || {};
                const isUpdating = actionItemId === item.id;

                const canIncrease =
                  item.is_available &&
                  item.quantity <
                    Math.min(item.available_stock, MAX_CART_ITEM_QUANTITY);

                return (
                  <article
                    key={item.id}
                    className="flex flex-col gap-4 rounded-xl border border-[#EAE4DC] bg-white p-4 sm:flex-row sm:gap-5"
                  >
                    {/* Product Image */}
                    <div className="h-[168px] w-full shrink-0 overflow-hidden rounded-lg bg-[#F3EEE7] sm:h-[168px] sm:w-[168px]">
                      {item.image ? (
                        <img
                          src={item.image}
                          alt={product.name || "Product"}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-sm text-[#929292]">
                          No image available
                        </div>
                      )}
                    </div>

                    {/* Product Information */}
                    <div className="flex min-w-0 flex-1 flex-col">
                      <h2 className="font-heading text-lg font-semibold text-[#171717]">
                        {product.name}
                      </h2>

                      <p className="mt-1 text-lg font-semibold text-[#F62440]">
                        {formatPrice(item.unit_price)}
                      </p>

                      <p className="mt-1 text-xs font-semibold text-[#171717]">
                        Line Total: {formatPrice(item.line_total)}
                      </p>

                      <p className="mt-2 text-sm text-[#686868]">
                        Color: {variant.color || "N/A"}
                        {" | "}
                        Size: {variant.size || "N/A"}
                      </p>

                      {!item.is_available && (
                        <p className="mt-2 text-xs font-medium text-red-600">
                          {item.availability_message ||
                            "This item is currently unavailable."}
                        </p>
                      )}

                      {/* Quantity Controls */}
                      <div className="mt-5 flex items-center gap-5">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleQuantityChange(item, item.quantity - 1)
                            }
                            disabled={item.quantity <= 1 || isUpdating}
                            aria-label="Decrease quantity"
                            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#EAE4DC] text-[#171717] transition-colors hover:border-[#F62440] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Minus size={15} />
                          </button>

                          <span className="min-w-[32px] text-center text-sm font-medium text-[#171717]">
                            {item.quantity}
                          </span>

                          <button
                            type="button"
                            onClick={() =>
                              handleQuantityChange(item, item.quantity + 1)
                            }
                            disabled={!canIncrease || isUpdating}
                            aria-label="Increase quantity"
                            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#EAE4DC] text-[#171717] transition-colors hover:border-[#F62440] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Plus size={15} />
                          </button>
                        </div>

                        {isUpdating && (
                          <span className="text-xs text-[#929292]">
                            Updating...
                          </span>
                        )}

                        {item.quantity >= MAX_CART_ITEM_QUANTITY && (
                          <span className="text-xs text-[#686868]">
                            Max {MAX_CART_ITEM_QUANTITY} per item
                          </span>
                        )}
                      </div>

                      {/* Remove */}
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(item.id)}
                        disabled={isUpdating}
                        className="mt-3 flex w-fit items-center gap-1 text-sm font-medium text-[#F62440] transition-colors hover:text-[#dc1d36] disabled:opacity-50"
                      >
                        <Trash2 size={14} />
                        Remove
                      </button>
                    </div>
                  </article>
                );
              })}

              {/* Continue Shopping */}
              <Link
                to="/shop"
                className="inline-flex min-h-[46px] min-w-[187px] items-center justify-center rounded-lg border border-[#F62440] px-6 py-3 text-sm font-semibold text-[#F62440] transition-colors hover:bg-[#F62440] hover:text-white"
              >
                Continue Shopping
              </Link>
            </section>

            {/* Order Summary */}
            <aside className="rounded-xl border border-[#EAE4DC] bg-white p-5 sm:p-6">
              <h2 className="font-heading text-lg font-semibold text-[#171717]">
                Order Summary
              </h2>

              <div className="mt-6 space-y-5">
                {/* Subtotal */}
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-[#686868]">Subtotal</span>

                  <span className="font-semibold text-[#171717]">
                    {formatPrice(subtotal)}
                  </span>
                </div>

                {/* Shipping */}
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-[#686868]">Shipping</span>

                  <span className="font-medium text-[#F62440]">Free</span>
                </div>

                <div className="border-t border-[#EAE4DC]" />

                {/* Total */}
                <div className="flex items-center justify-between gap-3">
                  <span className="font-heading text-2xl font-bold text-[#171717]">
                    Total
                  </span>

                  <span className="text-lg font-semibold text-[#F62440]">
                    {formatPrice(subtotal)}
                  </span>
                </div>

                {/* Checkout */}
                {hasUnavailableItems && (
                  <p
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
                  >
                    Some items in your cart are unavailable or exceed available
                    stock. Please update or remove them to proceed to checkout.
                  </p>
                )}

                {canProceedToCheckout ? (
                  <Link
                    to="/checkout"
                    className="block w-full rounded-lg bg-[#F62440] px-5 py-3.5 text-center text-sm font-semibold text-white transition-colors hover:bg-[#dc1d36]"
                  >
                    Proceed to Checkout
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    className="block w-full cursor-not-allowed rounded-lg bg-[#F62440]/50 px-5 py-3.5 text-center text-sm font-semibold text-white opacity-70"
                  >
                    Proceed to Checkout
                  </button>
                )}
              </div>
            </aside>
          </div>
        )}
      </main>

      <CustomerFooter />
    </div>
  );
}

export default CartPage;
