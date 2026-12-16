
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import {
  MapPin,
  ShoppingBag,
  ArrowLeft,
  CheckCircle2,
  TicketPercent,
  X,
  LoaderCircle,
  Tag,
  CreditCard,
  Wallet,
} from "lucide-react";

import CustomerNavbar from "../../components/customer/CustomerNavbar";
import CustomerFooter from "../../components/customer/CustomerFooter";

import { getCart } from "../../services/cartService";
import addressService from "../../services/addressService";
import { placeOrder, getOrderDetails } from "../../services/orderService";
import { getWalletSummary } from "../../services/walletService";
import { validateCoupon } from "../../services/couponService";
import {
  createRazorpayPayment,
  verifyRazorpayPayment,
  reportRazorpayPaymentFailure,
} from "../../services/paymentService";
import {
  normalizeWhitespace,
  validateAddressLine,
  validateHumanName,
  validatePhoneNumber,
  validatePlaceName,
  validatePostalCode,
} from "../../utils/validation";

const formatPrice = (price) =>
  `₹${Number(price || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const loadRazorpayScript = () =>
  new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }

    const existingScript = document.querySelector(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );

    if (existingScript) {
      existingScript.addEventListener(
        "load",
        () => resolve(true),
        { once: true }
      );

      existingScript.addEventListener(
        "error",
        () => resolve(false),
        { once: true }
      );

      return;
    }

    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;

    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);

    document.body.appendChild(script);
  });

const getErrorMessage = (err, fallback) => {
  const responseData = err.response?.data;

  return (
    responseData?.detail ||
    (Array.isArray(responseData)
      ? responseData.join(" ")
      : null) ||
    (responseData && typeof responseData === "object"
      ? Object.values(responseData).flat().join(" ")
      : null) ||
    err.message ||
    fallback
  );
};

function CheckoutPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const retryOrderId =
    location.state?.retryOrderId || searchParams.get("retry_order");

  const [cart, setCart] = useState(null);
  const [addresses, setAddresses] = useState([]);
  const [selectedAddressId, setSelectedAddressId] = useState(null);

  const [loading, setLoading] = useState(true);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [error, setError] = useState("");

  const [paymentMethod, setPaymentMethod] = useState("cod");
  const [walletBalance, setWalletBalance] = useState(0);
  const [walletUnavailable, setWalletUnavailable] = useState(false);
  const [useWallet, setUseWallet] = useState(false);

  // Retain the same order after Razorpay checkout dismissal.
  const [pendingRazorpayOrder, setPendingRazorpayOrder] =
    useState(null);

  // Inline Add / Edit Address modal state
  const [addressModalOpen, setAddressModalOpen] = useState(false);
  const [editingAddress, setEditingAddress] = useState(null);
  const [savingAddress, setSavingAddress] = useState(false);
  const [addressFormError, setAddressFormError] = useState("");
  const [addressForm, setAddressForm] = useState({
    full_name: "",
    phone_number: "",
    address_line_1: "",
    address_line_2: "",
    landmark: "",
    city: "",
    state: "",
    postal_code: "",
    country: "India",
    address_type: "home",
    is_default: false,
  });

  const openAddAddressModal = () => {
    setEditingAddress(null);
    setAddressFormError("");
    setAddressForm({
      full_name: "",
      phone_number: "",
      address_line_1: "",
      address_line_2: "",
      landmark: "",
      city: "",
      state: "",
      postal_code: "",
      country: "India",
      address_type: "home",
      is_default: addresses.length === 0,
    });
    setAddressModalOpen(true);
  };

  const openEditAddressModal = (address) => {
    setEditingAddress(address);
    setAddressFormError("");
    setAddressForm({
      full_name: address.full_name || "",
      phone_number: address.phone_number || "",
      address_line_1: address.address_line_1 || "",
      address_line_2: address.address_line_2 || "",
      landmark: address.landmark || "",
      city: address.city || "",
      state: address.state || "",
      postal_code: address.postal_code || "",
      country: address.country || "India",
      address_type: address.address_type || "home",
      is_default: Boolean(address.is_default),
    });
    setAddressModalOpen(true);
  };

  const handleSaveAddress = async (e) => {
    e.preventDefault();
    if (savingAddress) return;
    setAddressFormError("");

    const validationError =
      validateHumanName(addressForm.full_name, { label: "Full name", minLength: 2, maxLength: 150 }) ||
      validatePhoneNumber(addressForm.phone_number, { required: true }) ||
      validateAddressLine(addressForm.address_line_1, { label: "Address line 1", minLength: 3, maxLength: 255 }) ||
      validateAddressLine(addressForm.address_line_2, { label: "Address line 2", minLength: 1, maxLength: 255, required: false }) ||
      validateAddressLine(addressForm.landmark, { label: "Landmark", minLength: 2, maxLength: 150, required: false }) ||
      validatePlaceName(addressForm.city, { label: "City", minLength: 2, maxLength: 100 }) ||
      validatePlaceName(addressForm.state, { label: "State", minLength: 2, maxLength: 100 }) ||
      validatePlaceName(addressForm.country, { label: "Country", minLength: 2, maxLength: 100 }) ||
      validatePostalCode(addressForm.postal_code, addressForm.country);

    if (validationError) {
      setAddressFormError(validationError);
      return;
    }

    const payload = {
      ...addressForm,
      full_name: normalizeWhitespace(addressForm.full_name),
      phone_number: addressForm.phone_number.trim(),
      address_line_1: normalizeWhitespace(addressForm.address_line_1),
      address_line_2: normalizeWhitespace(addressForm.address_line_2),
      landmark: normalizeWhitespace(addressForm.landmark),
      city: normalizeWhitespace(addressForm.city),
      state: normalizeWhitespace(addressForm.state),
      country: normalizeWhitespace(addressForm.country),
      postal_code: normalizeWhitespace(addressForm.postal_code),
    };

    try {
      setSavingAddress(true);

      const saved = editingAddress
        ? await addressService.updateAddress(editingAddress.id, payload)
        : await addressService.createAddress(payload);

      const refreshed = await addressService.getAddresses();
      const list = Array.isArray(refreshed) ? refreshed : [];
      setAddresses(list);
      if (saved?.id) {
        setSelectedAddressId(saved.id);
      }
      setAddressModalOpen(false);
    } catch (err) {
      setAddressFormError(
        getErrorMessage(err, "Unable to save address. Please check your details.")
      );
    } finally {
      setSavingAddress(false);
    }
  };

  // Coupon state
  const [couponCode, setCouponCode] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [validatingCoupon, setValidatingCoupon] = useState(false);
  const [couponError, setCouponError] = useState("");
  const [couponNotice, setCouponNotice] = useState("");

  useEffect(() => {
    let isMounted = true;

    const loadCheckoutData = async () => {
      try {
        setLoading(true);
        setError("");

        const [cartData, addressData, walletData, retryOrderData] =
          await Promise.all([
            getCart(),
            addressService.getAddresses(),
            getWalletSummary().catch((walletErr) => {
              console.error("Failed to load wallet balance:", walletErr);
              return null;
            }),
            retryOrderId
              ? getOrderDetails(retryOrderId).catch((retryErr) => {
                  console.error("Failed to load pending order for retry:", retryErr);
                  return null;
                })
              : Promise.resolve(null),
          ]);

        if (!isMounted) return;

        setCart(cartData);
        setAddresses(addressData);
        if (
          retryOrderData &&
          retryOrderData.payment_method === "razorpay" &&
          retryOrderData.payment_status !== "paid" &&
          retryOrderData.order_status !== "cancelled"
        ) {
          setPendingRazorpayOrder(retryOrderData);
          setPaymentMethod("razorpay");
        }
        if (walletData) {
          setWalletBalance(Number(walletData.balance || 0));
          setWalletUnavailable(false);
        } else {
          setWalletBalance(0);
          setWalletUnavailable(true);
        }

        const defaultAddress = addressData.find(
          (address) => address.is_default
        );

        if (defaultAddress) {
          setSelectedAddressId(defaultAddress.id);
        } else if (addressData.length > 0) {
          setSelectedAddressId(addressData[0].id);
        }
      } catch (err) {
        console.error("Failed to load checkout:", err);

        if (isMounted) {
          setError(
            err.response?.data?.detail ||
            "Unable to load checkout details. Please try again."
          );
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    loadCheckoutData();

    return () => {
      isMounted = false;
    };
  }, []);

  const items = cart?.items || [];
  const subtotal = Number(cart?.summary?.subtotal || 0);
  const shippingFee = 0;

  const discountAmount = Number(
    appliedCoupon?.discount_amount || 0
  );

  const total = Math.max(
    0,
    subtotal + shippingFee - discountAmount
  );

  const effectiveWalletApplied =
    useWallet && walletBalance > 0
      ? Math.min(walletBalance, total)
      : 0;

  const remainingPayable = Math.max(
    0,
    total - effectiveWalletApplied
  );

  const isFullWalletCoverage =
    useWallet &&
    effectiveWalletApplied > 0 &&
    remainingPayable === 0;

  const effectivePaymentSelection = isFullWalletCoverage
    ? "wallet"
    : paymentMethod || "cod";

  const hasUnavailableItems = items.some(
    (item) =>
      !item.is_available ||
      item.quantity > item.available_stock
  );

  // Apply coupon
  const handleApplyCoupon = async () => {
    const code = couponCode.trim().toUpperCase();

    if (!code) {
      setCouponError("Please enter a coupon code.");
      return;
    }

    if (appliedCoupon) {
      setCouponError(
        "Remove the current coupon before applying another."
      );
      return;
    }

    try {
      setValidatingCoupon(true);
      setCouponError("");
      setCouponNotice("");

      const result = await validateCoupon(code);

      if (!result.valid) {
        setAppliedCoupon(null);
        setCouponError("This coupon is not valid.");
        return;
      }

      setAppliedCoupon(result);
      setCouponCode(result.coupon_code || code);
      setCouponNotice("Coupon applied successfully.");
    } catch (err) {
      console.error("Coupon validation failed:", err);

      const message = getErrorMessage(
        err,
        "Unable to apply this coupon. Please try again."
      );

      setAppliedCoupon(null);
      setCouponError(message);
    } finally {
      setValidatingCoupon(false);
    }
  };

  // Remove coupon
  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponCode("");
    setCouponError("");
    setCouponNotice("Coupon removed.");
  };

  // Open Razorpay Checkout for an existing Sneaks order.
  const openRazorpayCheckout = async (order) => {
    const scriptLoaded = await loadRazorpayScript();

    if (!scriptLoaded || !window.Razorpay) {
      throw new Error(
        "Unable to load Razorpay Checkout. Please check your internet connection and try again."
      );
    }

    const paymentData = await createRazorpayPayment(order.id);

    if (
      !paymentData?.razorpay_order_id ||
      !paymentData?.razorpay_key_id ||
      !paymentData?.amount
    ) {
      throw new Error(
        "Invalid payment details received from the server."
      );
    }

    return new Promise((resolve) => {
      let checkoutFinished = false;
      let verificationStarted = false;

      // Only the final checkout events should finish this Promise.
      const finish = () => {
        if (checkoutFinished) return false;

        checkoutFinished = true;
        return true;
      };

      const options = {
        key: paymentData.razorpay_key_id,
        amount: paymentData.amount,
        currency: paymentData.currency || "INR",
        name: "Sneaks",
        description: "Sneaks — Step Into Style",
        order_id: paymentData.razorpay_order_id,

        theme: {
          color: "#F62440",
        },

        // Successful payment handler.
        handler: async (response) => {
          if (!finish()) return;

          verificationStarted = true;

          try {
            const verificationResult =
              await verifyRazorpayPayment({
                razorpay_order_id:
                  response.razorpay_order_id,
                razorpay_payment_id:
                  response.razorpay_payment_id,
                razorpay_signature:
                  response.razorpay_signature,
              });

            const isCancelledOrReview =
              Boolean(verificationResult?.refund_review_required) ||
              String(verificationResult?.order_status || "").toLowerCase() ===
                "cancelled";

            if (isCancelledOrReview) {
              resolve({
                success: false,
                reviewRequired: true,
                message:
                  verificationResult?.message ||
                  "This order was already cancelled before payment verification completed. Your payment has been flagged for refund review.",
              });

              return;
            }

            const isPaid =
              String(
                verificationResult?.order_payment_status
              ).toLowerCase() === "paid";

            if (!isPaid) {
              resolve({
                success: false,
                message:
                  verificationResult?.message ||
                  "Payment verification is not complete yet. Please contact support before trying again.",
              });

              return;
            }

            resolve({
              success: true,
              order,
              verificationResult,
            });
          } catch (err) {
            console.error(
              "Razorpay verification failed:",
              err
            );

            // Payment may already be captured at Razorpay.
            // Never report this as a confirmed payment failure.
            resolve({
              success: false,
              verificationPending: true,
              message:
                "Payment may have been completed, but verification could not be confirmed. Do not pay again. Please contact support with order ID: " +
                order.id,
            });
          }
        },

        modal: {
          ondismiss: () => {
            if (!finish()) return;

            resolve({
              success: false,
              dismissed: true,
              message:
                "Payment window closed. Your order is still pending. You can retry payment using the same order.",
            });
          },
        },
      };

      const razorpay = new window.Razorpay(options);

      // IMPORTANT:
      // A payment.failed event means an individual payment attempt failed.
      // It does NOT necessarily mean the complete checkout has failed.
      // Do not call finish() or resolve() here.
      razorpay.on("payment.failed", async (response) => {
        if (checkoutFinished || verificationStarted) {
          return;
        }

        const metadata = response?.error?.metadata || {};

        const paymentId = metadata.payment_id;
        const razorpayOrderId = metadata.order_id;

        console.warn(
          "Razorpay individual payment attempt failed:",
          response?.error
        );

        if (!paymentId || !razorpayOrderId) {
          console.warn(
            "Failure event did not contain payment metadata. Checkout remains open."
          );

          return;
        }

        try {
          await reportRazorpayPaymentFailure({
            razorpay_order_id: razorpayOrderId,
            razorpay_payment_id: paymentId,
          });

          console.info(
            "Razorpay failed payment attempt recorded:",
            paymentId
          );
        } catch (err) {
          // Failure reporting must not block another payment method.
          console.error(
            "Failed to report Razorpay payment failure:",
            err
          );
        }

        // Do not finish checkout here.
        // Customer can try another payment method in the same popup.
      });

      try {
        razorpay.open();
      } catch (err) {
        if (!finish()) return;

        resolve({
          success: false,
          message:
            err.message ||
            "Unable to open Razorpay Checkout. Please try again.",
        });
      }
    });
  };

  // Place order
  const handlePlaceOrder = async () => {
    if (placingOrder) return;
    if (!selectedAddressId) {
      setError("Please select a delivery address.");
      return;
    }

    if (items.length === 0 && !pendingRazorpayOrder) {
      setError("Your cart is empty.");
      return;
    }

    if (
      hasUnavailableItems &&
      !pendingRazorpayOrder
    ) {
      setError(
        "Please resolve unavailable cart items before ordering."
      );
      return;
    }

    try {
      setPlacingOrder(true);
      setError("");

      // If full wallet coverage applies (and not retrying a pending Razorpay order),
      // submit with wallet payment method and navigate directly on settlement.
      if (effectivePaymentSelection === "wallet" && !pendingRazorpayOrder) {
        const order = await placeOrder(
          selectedAddressId,
          appliedCoupon?.coupon_code || "",
          "wallet",
          true
        );

        const orderPayable = Number(
          order?.payable_amount ?? order?.total_amount ?? 0
        );
        const isSettledByWallet =
          orderPayable <= 0 ||
          order?.payment_method === "wallet" ||
          order?.payment_status === "paid";

        if (isSettledByWallet || order?.payment_method === "cod") {
          navigate(`/order-success/${order.id}`, {
            state: { order },
          });

          return;
        }

        setPendingRazorpayOrder(order);
        const result = await openRazorpayCheckout(order);
        if (result.success) {
          setPendingRazorpayOrder(null);
          navigate(`/order-success/${order.id}`, {
            state: {
              order,
              payment: result.verificationResult,
            },
          });
          return;
        }

        setError(
          result.message || "Payment was not completed."
        );
        return;
      }

      // COD flow (with optional partial wallet).
      if (effectivePaymentSelection === "cod" && !pendingRazorpayOrder) {
        const order = await placeOrder(
          selectedAddressId,
          appliedCoupon?.coupon_code || "",
          "cod",
          useWallet
        );

        navigate(`/order-success/${order.id}`, {
          state: { order },
        });

        return;
      }

      // Reuse the same pending Razorpay order.
      let order = pendingRazorpayOrder;

      if (!order) {
        order = await placeOrder(
          selectedAddressId,
          appliedCoupon?.coupon_code || "",
          "razorpay",
          useWallet
        );

        const orderPayable = Number(
          order?.payable_amount ?? order?.total_amount ?? 0
        );
        const isSettledByWallet =
          orderPayable <= 0 ||
          order?.payment_method === "wallet" ||
          order?.payment_status === "paid";

        if (isSettledByWallet) {
          navigate(`/order-success/${order.id}`, {
            state: { order },
          });

          return;
        }

        setPendingRazorpayOrder(order);
      }

      const result = await openRazorpayCheckout(order);

      if (result.success) {
        setPendingRazorpayOrder(null);

        navigate(`/order-success/${order.id}`, {
          state: {
            order,
            payment: result.verificationResult,
          },
        });

        return;
      }

      navigate("/payment-failure", {
        state: {
          orderId: order.id,
          orderNumber: order.order_number,
          reason: result.message || "Payment was not completed.",
          amount: order.payable_amount ?? order.total_amount,
          paymentMethod: order.payment_method,
          reviewRequired: Boolean(result.reviewRequired),
        },
      });
    } catch (err) {
      console.error("Checkout failed:", err);

      const errMsg = getErrorMessage(
        err,
        "Unable to continue checkout. Please try again."
      );
      if (
        err?.response?.data?.coupon_code ||
        /coupon/i.test(errMsg)
      ) {
        setAppliedCoupon(null);
        setCouponError(errMsg);
      }

      setError(errMsg);
    } finally {
      setPlacingOrder(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#FFFAF3]">
      <CustomerNavbar />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-5 py-10 sm:px-8 lg:px-12">
        {/* Page Header */}
        <div className="mb-8">
          <Link
            to="/cart"
            className="mb-5 inline-flex items-center gap-2 text-sm text-[#686868] transition-colors hover:text-[#F62440]"
          >
            <ArrowLeft size={16} />
            Back to Cart
          </Link>

          <h1 className="font-heading text-2xl font-bold text-[#171717] sm:text-3xl">
            Checkout
          </h1>

          <p className="mt-2 text-sm text-[#686868]">
            Review your order and confirm your delivery details.
          </p>
        </div>

        {/* General Error */}
        {!loading && error && (
          <div
            role="alert"
            className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600"
          >
            {error}
          </div>
        )}

        {/* Pending Razorpay Order Notice */}
        {!loading && pendingRazorpayOrder && (
          <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            You have an existing unpaid order (#
            {pendingRazorpayOrder.id}). Retrying payment will
            use this order instead of creating a new one.
          </div>
        )}

        {/* Loading */}
        {loading && (
          <div className="flex min-h-[300px] items-center justify-center">
            <LoaderCircle
              size={28}
              className="animate-spin text-[#F62440]"
            />
          </div>
        )}

        {/* Empty Cart */}
        {!loading &&
          items.length === 0 &&
          !pendingRazorpayOrder && (
            <div className="flex min-h-[300px] flex-col items-center justify-center text-center">
              <ShoppingBag
                size={44}
                className="text-[#929292]"
              />

              <h2 className="mt-5 font-heading text-xl font-semibold text-[#171717]">
                Your cart is empty
              </h2>

              <p className="mt-2 text-sm text-[#686868]">
                Add some sneakers before proceeding to checkout.
              </p>

              <Link
                to="/shop"
                className="mt-6 rounded-lg bg-[#F62440] px-7 py-3 text-sm font-semibold text-white hover:bg-[#dc1d36]"
              >
                Explore Sneakers
              </Link>
            </div>
          )}

        {/* Checkout Content */}
        {!loading &&
          (items.length > 0 || pendingRazorpayOrder) && (
            <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(320px,0.9fr)]">
              <div className="space-y-7">
                {/* Delivery Address */}
                <section className="rounded-xl border border-[#EAE4DC] bg-white p-5 sm:p-6">
                  <div className="mb-5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <MapPin
                        className="text-[#F62440]"
                        size={21}
                      />

                      <h2 className="font-heading text-lg font-semibold text-[#171717]">
                        Delivery Address
                      </h2>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={openAddAddressModal}
                        disabled={Boolean(pendingRazorpayOrder)}
                        className="rounded-lg border border-[#F62440] px-3 py-1.5 text-xs font-semibold text-[#F62440] transition hover:bg-[#F62440] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        + Add Address
                      </button>

                      <Link
                        to="/profile/addresses"
                        className="text-xs font-semibold text-[#686868] hover:text-[#F62440] hover:underline"
                      >
                        Manage Addresses
                      </Link>
                    </div>
                  </div>

                  {addresses.length === 0 ? (
                    <div className="rounded-lg bg-[#F3EEE7] p-5 text-center">
                      <p className="text-sm text-[#686868]">
                        You haven't added a delivery address yet.
                      </p>

                      <Link
                        to="/profile/addresses"
                        className="mt-4 inline-flex rounded-lg bg-[#F62440] px-5 py-2.5 text-sm font-semibold text-white"
                      >
                        Add Delivery Address
                      </Link>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {addresses.map((address) => {
                        const selected =
                          selectedAddressId === address.id;

                        return (
                          <label
                            key={address.id}
                            className={`flex cursor-pointer gap-3 rounded-lg border p-4 transition-colors ${selected
                                ? "border-[#F62440] bg-[#FFF8F5]"
                                : "border-[#EAE4DC] hover:border-[#F62440]"
                              }`}
                          >
                            <input
                              type="radio"
                              name="deliveryAddress"
                              value={address.id}
                              checked={selected}
                              onChange={() =>
                                setSelectedAddressId(address.id)
                              }
                              disabled={Boolean(
                                pendingRazorpayOrder
                              )}
                              className="mt-1 accent-[#F62440] disabled:cursor-not-allowed"
                            />

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-semibold text-[#171717]">
                                  {address.full_name}
                                </p>

                                {address.is_default && (
                                  <span className="rounded-full bg-[#F3EEE7] px-2 py-1 text-[10px] font-semibold text-[#686868]">
                                    DEFAULT
                                  </span>
                                )}

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.preventDefault();
                                    openEditAddressModal(address);
                                  }}
                                  disabled={Boolean(pendingRazorpayOrder)}
                                  className="ml-auto text-xs font-semibold text-[#F62440] hover:underline disabled:opacity-40"
                                >
                                  Edit
                                </button>
                              </div>

                              <p className="mt-1 text-sm text-[#686868]">
                                {address.phone_number}
                              </p>

                              <p className="mt-2 text-sm leading-6 text-[#686868]">
                                {address.address_line_1}
                                {address.address_line_2 &&
                                  `, ${address.address_line_2}`}
                                {address.landmark &&
                                  `, ${address.landmark}`}
                                {`, ${address.city}, ${address.state} - ${address.postal_code}, ${address.country}`}
                              </p>

                              <p className="mt-1 text-xs capitalize text-[#929292]">
                                {address.address_type}
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Order Items */}
                <section className="rounded-xl border border-[#EAE4DC] bg-white p-5 sm:p-6">
                  <div className="mb-5 flex items-center justify-between">
                    <h2 className="font-heading text-lg font-semibold text-[#171717]">
                      Your Items
                    </h2>

                    <span className="text-xs text-[#686868]">
                      {items.length}{" "}
                      {items.length === 1 ? "item" : "items"}
                    </span>
                  </div>

                  <div className="space-y-5">
                    {items.map((item) => (
                      <div
                        key={item.id}
                        className="flex gap-4 border-b border-[#EAE4DC] pb-5 last:border-0 last:pb-0"
                      >
                        <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-[#F3EEE7]">
                          {item.image ? (
                            <img
                              src={item.image}
                              alt={
                                item.product?.name || "Product"
                              }
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center text-xs text-[#929292]">
                              No image
                            </div>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <h3 className="text-sm font-semibold text-[#171717]">
                            {item.product?.name}
                          </h3>

                          <p className="mt-1 text-xs text-[#686868]">
                            {item.variant?.color || "N/A"} /{" "}
                            {item.variant?.size || "N/A"}
                          </p>

                          <p className="mt-1 text-xs text-[#686868]">
                            Quantity: {item.quantity}
                          </p>

                          <p className="mt-2 text-sm font-semibold text-[#F62440]">
                            {formatPrice(
                              Number(item.unit_price) *
                              item.quantity
                            )}
                          </p>

                          {!item.is_available && (
                            <p className="mt-1 text-xs text-red-600">
                              {item.availability_message ||
                                "This item is unavailable."}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Payment Method */}
                <section className="rounded-xl border border-[#EAE4DC] bg-white p-5 sm:p-6">
                  <h2 className="mb-5 font-heading text-lg font-semibold text-[#171717]">
                    Payment Method
                  </h2>

                  {/* Sneaks Wallet Toggle */}
                  <div
                    className={`mb-4 rounded-lg border p-4 transition-colors ${
                      useWallet && walletBalance > 0
                        ? "border-[#F62440] bg-[#FFF8F5]"
                        : "border-[#EAE4DC] bg-[#FFFCF8]"
                    }`}
                  >
                    <label
                      className={`flex items-start gap-3 ${
                        walletBalance <= 0 ||
                        walletUnavailable ||
                        Boolean(pendingRazorpayOrder)
                          ? "cursor-not-allowed opacity-75"
                          : "cursor-pointer"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={useWallet}
                        onChange={(event) =>
                          setUseWallet(event.target.checked)
                        }
                        disabled={
                          walletBalance <= 0 ||
                          walletUnavailable ||
                          Boolean(pendingRazorpayOrder)
                        }
                        className="mt-1 h-4 w-4 accent-[#F62440] disabled:cursor-not-allowed"
                      />

                      <Wallet
                        size={21}
                        className="mt-0.5 shrink-0 text-[#F62440]"
                      />

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[#171717]">
                            Use Wallet Balance
                          </span>

                          <span className="rounded-full bg-[#F3EEE7] px-2.5 py-0.5 text-xs font-semibold text-[#171717]">
                            Available: {formatPrice(walletBalance)}
                          </span>
                        </div>

                        {walletUnavailable ? (
                          <p className="mt-1 text-xs text-[#686868]">
                            Unable to load Sneaks Wallet balance right now.
                          </p>
                        ) : walletBalance <= 0 ? (
                          <p className="mt-1 text-xs text-[#686868]">
                            No available balance in your Sneaks Wallet.
                          </p>
                        ) : useWallet ? (
                          isFullWalletCoverage ? (
                            <p className="mt-1 text-xs font-medium text-emerald-700">
                              Wallet covers the full order total (
                              {formatPrice(effectiveWalletApplied)}). Remaining
                              payable: {formatPrice(0)}.
                            </p>
                          ) : (
                            <p className="mt-1 text-xs text-[#686868]">
                              Applying{" "}
                              <span className="font-semibold text-[#171717]">
                                {formatPrice(effectiveWalletApplied)}
                              </span>{" "}
                              from Sneaks Wallet. Remaining{" "}
                              <span className="font-semibold text-[#171717]">
                                {formatPrice(remainingPayable)}
                              </span>{" "}
                              via{" "}
                              {paymentMethod === "razorpay"
                                ? "Razorpay"
                                : "Cash on Delivery"}
                              .
                            </p>
                          )
                        ) : (
                          <p className="mt-1 text-xs text-[#686868]">
                            Apply your Sneaks Wallet store credit toward this
                            order.
                          </p>
                        )}
                      </div>
                    </label>
                  </div>

                  {isFullWalletCoverage ? (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
                      <div className="flex items-start gap-3">
                        <CheckCircle2
                          size={20}
                          className="mt-0.5 shrink-0 text-emerald-700"
                        />
                        <div>
                          <p className="text-sm font-semibold text-emerald-900">
                            Sneaks Wallet Selected
                          </p>
                          <p className="mt-1 text-xs leading-5 text-emerald-800">
                            Your Sneaks Wallet covers the full order. No
                            additional payment is required.
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {/* Cash on Delivery */}
                      <label
                        className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors ${effectivePaymentSelection === "cod"
                            ? "border-[#F62440] bg-[#FFF8F5]"
                            : "border-[#EAE4DC] hover:border-[#F62440]"
                          }`}
                      >
                        <input
                          type="radio"
                          name="paymentMethod"
                          value="cod"
                          checked={effectivePaymentSelection === "cod"}
                          onChange={() =>
                            setPaymentMethod("cod")
                          }
                          disabled={Boolean(
                            pendingRazorpayOrder
                          )}
                          className="mt-1 accent-[#F62440] disabled:cursor-not-allowed"
                        />

                        <Wallet
                          size={21}
                          className="mt-0.5 shrink-0 text-[#F62440]"
                        />

                        <div className="flex-1">
                          <p className="text-sm font-semibold text-[#171717]">
                            Cash on Delivery
                          </p>

                          <p className="mt-1 text-xs leading-5 text-[#686868]">
                            Pay for your order when it is delivered
                            to your doorstep.
                          </p>
                        </div>

                        {effectivePaymentSelection === "cod" && (
                          <CheckCircle2
                            size={19}
                            className="shrink-0 text-[#F62440]"
                          />
                        )}
                      </label>

                      {/* Razorpay */}
                      <label
                        className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors ${effectivePaymentSelection === "razorpay"
                            ? "border-[#F62440] bg-[#FFF8F5]"
                            : "border-[#EAE4DC] hover:border-[#F62440]"
                          }`}
                      >
                        <input
                          type="radio"
                          name="paymentMethod"
                          value="razorpay"
                          checked={effectivePaymentSelection === "razorpay"}
                          onChange={() =>
                            setPaymentMethod("razorpay")
                          }
                          disabled={Boolean(
                            pendingRazorpayOrder
                          )}
                          className="mt-1 accent-[#F62440] disabled:cursor-not-allowed"
                        />

                        <CreditCard
                          size={21}
                          className="mt-0.5 shrink-0 text-[#F62440]"
                        />

                        <div className="flex-1">
                          <p className="text-sm font-semibold text-[#171717]">
                            Pay Online
                          </p>

                          <p className="mt-1 text-xs leading-5 text-[#686868]">
                            Secure online payment using Razorpay.
                          </p>

                          <p className="mt-2 text-xs font-medium text-[#929292]">
                            UPI, Cards, Net Banking and more.
                          </p>
                        </div>

                        {effectivePaymentSelection === "razorpay" && (
                          <CheckCircle2
                            size={19}
                            className="shrink-0 text-[#F62440]"
                          />
                        )}
                      </label>
                    </div>
                  )}
                </section>
              </div>

              {/* Order Summary */}
              <aside className="rounded-xl border border-[#EAE4DC] bg-white p-5 sm:p-6 lg:sticky lg:top-24">
                <h2 className="font-heading text-lg font-semibold text-[#171717]">
                  Order Summary
                </h2>

                {/* Coupon Section */}
                {!pendingRazorpayOrder && (
                  <div className="mt-6 border-b border-[#EAE4DC] pb-6">
                    <div className="mb-3 flex items-center gap-2">
                      <TicketPercent
                        size={19}
                        className="text-[#F62440]"
                      />

                      <h3 className="text-sm font-semibold text-[#171717]">
                        Apply Coupon
                      </h3>
                    </div>

                    {appliedCoupon ? (
                      <div className="rounded-xl border border-green-200 bg-green-50 p-4">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-2">
                            <Tag
                              size={17}
                              className="shrink-0 text-green-700"
                            />

                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-green-800">
                                {appliedCoupon.coupon_code}
                              </p>

                              <p className="mt-1 text-xs text-green-700">
                                Coupon applied successfully
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={handleRemoveCoupon}
                            className="shrink-0 rounded-lg p-2 text-green-700 transition hover:bg-green-100"
                            aria-label="Remove coupon"
                          >
                            <X size={17} />
                          </button>
                        </div>

                        <p className="mt-3 text-sm font-semibold text-green-800">
                          You save {formatPrice(discountAmount)}
                        </p>
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={couponCode}
                          onChange={(event) => {
                            setCouponCode(
                              event.target.value.toUpperCase()
                            );
                            setCouponError("");
                            setCouponNotice("");
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              handleApplyCoupon();
                            }
                          }}
                          placeholder="Enter coupon code"
                          maxLength={50}
                          disabled={
                            validatingCoupon || placingOrder
                          }
                          className="h-11 min-w-0 flex-1 rounded-lg border border-[#EAE4DC] bg-[#FFFCF8] px-3 text-sm uppercase text-[#171717] outline-none transition placeholder:normal-case focus:border-[#F62440] focus:ring-2 focus:ring-[#F62440]/10 disabled:opacity-60"
                        />

                        <button
                          type="button"
                          onClick={handleApplyCoupon}
                          disabled={
                            validatingCoupon ||
                            placingOrder ||
                            !couponCode.trim()
                          }
                          className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#171717] px-4 text-sm font-semibold text-white transition hover:bg-[#333333] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {validatingCoupon ? (
                            <LoaderCircle
                              size={16}
                              className="animate-spin"
                            />
                          ) : (
                            "Apply"
                          )}
                        </button>
                      </div>
                    )}

                    {couponError && (
                      <p
                        role="alert"
                        className="mt-2 text-xs leading-5 text-red-600"
                      >
                        {couponError}
                      </p>
                    )}

                    {couponNotice && !appliedCoupon && (
                      <p className="mt-2 text-xs text-green-700">
                        {couponNotice}
                      </p>
                    )}
                  </div>
                )}

                {/* Price Breakdown */}
                <div className="mt-5 space-y-4">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="text-[#686868]">
                      Subtotal
                    </span>

                    <span className="font-medium text-[#171717]">
                      {formatPrice(subtotal)}
                    </span>
                  </div>

                  <div className="flex justify-between gap-3 text-sm">
                    <span className="text-[#686868]">
                      Shipping
                    </span>

                    <span className="font-medium text-[#F62440]">
                      Free
                    </span>
                  </div>

                  {appliedCoupon && (
                    <div className="flex justify-between gap-3 text-sm">
                      <span className="text-green-700">
                        Coupon Discount
                      </span>

                      <span className="font-semibold text-green-700">
                        - {formatPrice(discountAmount)}
                      </span>
                    </div>
                  )}

                  <div className="flex justify-between gap-3 text-sm">
                    <span className="text-[#686868]">
                      Payment Method
                    </span>

                    <span className="text-right font-medium text-[#171717]">
                      {isFullWalletCoverage
                        ? "Sneaks Wallet"
                        : useWallet && effectiveWalletApplied > 0
                          ? paymentMethod === "razorpay"
                            ? "Sneaks Wallet + Razorpay"
                            : "Sneaks Wallet + Cash on Delivery"
                          : paymentMethod === "razorpay"
                            ? "Razorpay"
                            : "Cash on Delivery"}
                    </span>
                  </div>

                  <div className="border-t border-[#EAE4DC]" />

                  <div className="flex justify-between gap-3">
                    <span className="font-heading text-xl font-bold text-[#171717]">
                      {useWallet && effectiveWalletApplied > 0
                        ? "Order Total"
                        : "Total"}
                    </span>

                    <span
                      className={`text-lg font-bold ${
                        useWallet && effectiveWalletApplied > 0
                          ? "text-[#171717]"
                          : "text-[#F62440]"
                      }`}
                    >
                      {formatPrice(total)}
                    </span>
                  </div>

                  {useWallet && effectiveWalletApplied > 0 && (
                    <>
                      <div className="flex justify-between gap-3 text-sm">
                        <span className="text-emerald-700">
                          Wallet Applied
                        </span>

                        <span className="font-semibold text-emerald-700">
                          - {formatPrice(effectiveWalletApplied)}
                        </span>
                      </div>

                      <div className="flex justify-between gap-3 border-t border-[#EAE4DC] pt-3">
                        <span className="font-heading text-xl font-bold text-[#171717]">
                          Payable Amount
                        </span>

                        <span className="text-lg font-bold text-[#F62440]">
                          {formatPrice(remainingPayable)}
                        </span>
                      </div>
                    </>
                  )}
                </div>

                {/* Place Order */}
                <button
                  type="button"
                  onClick={handlePlaceOrder}
                  disabled={
                    placingOrder ||
                    validatingCoupon ||
                    addresses.length === 0 ||
                    !selectedAddressId ||
                    (hasUnavailableItems &&
                      !pendingRazorpayOrder)
                  }
                  className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#F62440] px-5 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#dc1d36] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {placingOrder && (
                    <LoaderCircle
                      size={17}
                      className="animate-spin"
                    />
                  )}

                  {placingOrder
                    ? "Processing..."
                    : pendingRazorpayOrder
                      ? "Retry Payment"
                      : isFullWalletCoverage
                        ? "Place Order with Wallet"
                        : paymentMethod === "razorpay"
                          ? "Continue to Payment"
                          : "Place Order"}
                </button>

                <p className="mt-3 text-center text-xs leading-5 text-[#929292]">
                  By placing your order, you agree to our terms
                  and conditions.
                </p>
              </aside>
            </div>
          )}
      </main>

      <CustomerFooter />

      {addressModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="checkout-address-modal-title"
        >
          <form
            onSubmit={handleSaveAddress}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#EAE4DC] bg-white p-6 shadow-xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2
                id="checkout-address-modal-title"
                className="font-heading text-lg font-bold text-[#171717]"
              >
                {editingAddress ? "Edit Delivery Address" : "Add New Address"}
              </h2>
              <button
                type="button"
                onClick={() => setAddressModalOpen(false)}
                disabled={savingAddress}
                aria-label="Close address modal"
                className="rounded-full p-1.5 text-[#686868] hover:bg-[#F3EEE7]"
              >
                <X size={18} />
              </button>
            </div>

            {addressFormError && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {addressFormError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[#686868]">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={addressForm.full_name}
                  onChange={(e) =>
                    setAddressForm((prev) => ({ ...prev, full_name: e.target.value }))
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-[#EAE4DC] px-3 text-sm outline-none focus:border-[#F62440]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#686868]">
                  Phone Number *
                </label>
                <input
                  type="tel"
                  required
                  value={addressForm.phone_number}
                  onChange={(e) =>
                    setAddressForm((prev) => ({ ...prev, phone_number: e.target.value }))
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-[#EAE4DC] px-3 text-sm outline-none focus:border-[#F62440]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#686868]">
                  Address Line 1 *
                </label>
                <input
                  type="text"
                  required
                  value={addressForm.address_line_1}
                  onChange={(e) =>
                    setAddressForm((prev) => ({
                      ...prev,
                      address_line_1: e.target.value,
                    }))
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-[#EAE4DC] px-3 text-sm outline-none focus:border-[#F62440]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#686868]">
                  Address Line 2
                </label>
                <input
                  type="text"
                  value={addressForm.address_line_2}
                  onChange={(e) =>
                    setAddressForm((prev) => ({
                      ...prev,
                      address_line_2: e.target.value,
                    }))
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-[#EAE4DC] px-3 text-sm outline-none focus:border-[#F62440]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#686868]">
                  Landmark
                </label>
                <input
                  type="text"
                  value={addressForm.landmark}
                  onChange={(e) =>
                    setAddressForm((prev) => ({ ...prev, landmark: e.target.value }))
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-[#EAE4DC] px-3 text-sm outline-none focus:border-[#F62440]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#686868]">
                  City *
                </label>
                <input
                  type="text"
                  required
                  value={addressForm.city}
                  onChange={(e) =>
                    setAddressForm((prev) => ({ ...prev, city: e.target.value }))
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-[#EAE4DC] px-3 text-sm outline-none focus:border-[#F62440]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#686868]">
                  State *
                </label>
                <input
                  type="text"
                  required
                  value={addressForm.state}
                  onChange={(e) =>
                    setAddressForm((prev) => ({ ...prev, state: e.target.value }))
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-[#EAE4DC] px-3 text-sm outline-none focus:border-[#F62440]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#686868]">
                  Postal Code *
                </label>
                <input
                  type="text"
                  required
                  value={addressForm.postal_code}
                  onChange={(e) =>
                    setAddressForm((prev) => ({ ...prev, postal_code: e.target.value }))
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-[#EAE4DC] px-3 text-sm outline-none focus:border-[#F62440]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#686868]">
                  Country *
                </label>
                <input
                  type="text"
                  required
                  value={addressForm.country}
                  onChange={(e) =>
                    setAddressForm((prev) => ({ ...prev, country: e.target.value }))
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-[#EAE4DC] px-3 text-sm outline-none focus:border-[#F62440]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#686868]">
                  Address Type
                </label>
                <select
                  value={addressForm.address_type}
                  onChange={(e) =>
                    setAddressForm((prev) => ({ ...prev, address_type: e.target.value }))
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-[#EAE4DC] bg-white px-3 text-sm outline-none focus:border-[#F62440]"
                >
                  <option value="home">Home</option>
                  <option value="work">Work</option>
                  <option value="other">Other</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#171717]">
                  <input
                    type="checkbox"
                    checked={addressForm.is_default}
                    onChange={(e) =>
                      setAddressForm((prev) => ({
                        ...prev,
                        is_default: e.target.checked,
                      }))
                    }
                    className="accent-[#F62440]"
                  />
                  Set as default delivery address
                </label>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setAddressModalOpen(false)}
                disabled={savingAddress}
                className="rounded-lg border border-[#EAE4DC] px-4 py-2 text-sm font-semibold text-[#686868] hover:bg-[#F3EEE7]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingAddress}
                className="rounded-lg bg-[#F62440] px-5 py-2 text-sm font-semibold text-white hover:bg-[#dc1d36] disabled:opacity-50"
              >
                {savingAddress ? "Saving..." : "Save Address"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default CheckoutPage;
