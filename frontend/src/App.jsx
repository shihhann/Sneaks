import { Navigate, Route, Routes } from "react-router";

import LoginPage from "./pages/LoginPage";
import HomePage from "./pages/HomePage";
import CsrfInitializer from "./components/CsrfInitializer";
import ProtectedRoute from "./components/ProtectedRoute";

import SignupPage from "./pages/SignupPage";
import EmailOTPPage from "./pages/EmailOTPPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";

import AdminLayout from "./layouts/AdminLayout";
import AdminDashboardPage from "./pages/admin/AdminDashboardPage";
import AdminCustomersPage from "./pages/admin/AdminCustomersPage";
import AdminCustomerDetailsPage from "./pages/admin/AdminCustomerDetailsPage";
import AdminCategoriesPage from "./pages/admin/AdminCategoriesPage";
import AdminProductsPage from "./pages/admin/AdminProductsPage";
import AdminProductCreatePage from "./pages/admin/AdminProductCreatePage";
import AdminProductEditPage from "./pages/admin/AdminProductEditPage";
import AdminProductDetailsPage from "./pages/admin/AdminProductDetailsPage";
import AdminOrdersPage from "./pages/admin/AdminOrdersPage";
import AdminOrderDetailsPage from "./pages/admin/AdminOrderDetailsPage";
import AdminInventoryPage from "./pages/admin/AdminInventoryPage";
import AdminStockHistoryPage from "./pages/admin/AdminStockHistoryPage";
import AdminCouponsPage from "./pages/admin/AdminCouponsPage";
import AdminReviewsPage from "./pages/admin/AdminReviewsPage";
import AdminReturnsPage from "./pages/admin/AdminReturnsPage";

import CustomerProfilePage from "./pages/customer/CustomerProfilePage";
import EditProfilePage from "./pages/customer/EditProfilePage";
import AddressBookPage from "./pages/customer/AddressBookPage";
import AccountSettingsPage from "./pages/customer/AccountSettingsPage";
import ProductDetailsPage from "./pages/customer/ProductDetailsPage";
import ShopPage from "./pages/customer/ShopPage";
import CartPage from "./pages/customer/CartPage";
import WishlistPage from "./pages/customer/WishlistPage";
import MyOrdersPage from "./pages/customer/MyOrdersPage";
import OrderDetailsPage from "./pages/customer/OrderDetailsPage";
import MyReturnsPage from "./pages/customer/MyReturnsPage";
import WalletPage from "./pages/customer/WalletPage";
import CheckoutPage from "./pages/customer/CheckoutPage";
import OrderSuccessPage from "./pages/customer/OrderSuccessPage";
import PaymentFailurePage from "./pages/customer/PaymentFailurePage";


import { CustomerProfileProvider } from "./context/CustomerProfileContext";

function App() {
  return (
    <>
      <CsrfInitializer />

      <CustomerProfileProvider>
        <Routes>
          {/* Public Routes */}
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/verify-email" element={<EmailOTPPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />

          <Route path="/shop" element={<ShopPage />} />
          <Route path="/shop/:productId" element={<ProductDetailsPage />} />

          {/* Customer-only Routes */}
          <Route element={<ProtectedRoute allowedRoles={["customer"]} />}>
            <Route path="/profile" element={<CustomerProfilePage />} />
            <Route path="/profile/edit" element={<EditProfilePage />} />
            <Route path="/profile/addresses" element={<AddressBookPage />} />
            <Route path="/profile/settings" element={<AccountSettingsPage />} />
            <Route path="/cart" element={<CartPage />} />
            <Route path="/checkout" element={<CheckoutPage />} />
            <Route path="/order-success/:orderId" element={<OrderSuccessPage />} />
            <Route path="/payment-failure" element={<PaymentFailurePage />} />
            <Route path="/wishlist" element={<WishlistPage />} />
            <Route path="/orders" element={<MyOrdersPage />} />
            <Route path="/orders/:orderId" element={<OrderDetailsPage />} />
            <Route path="/returns" element={<MyReturnsPage />} />
            <Route path="/wallet" element={<WalletPage />} />
          </Route>

          {/* Admin-only Routes */}
          <Route element={<ProtectedRoute allowedRoles={["admin"]} />}>
            <Route element={<AdminLayout />}>
              <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
              <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
              <Route path="/admin/customers" element={<AdminCustomersPage />} />
              <Route path="/admin/customers/:userId" element={<AdminCustomerDetailsPage />} />
              <Route path="/admin/categories" element={<AdminCategoriesPage />} />
              <Route path="/admin/products" element={<AdminProductsPage />} />
              <Route path="/admin/products/:productId" element={<AdminProductDetailsPage />} />
              <Route path="/admin/products/add" element={<AdminProductCreatePage />} />
              <Route path="/admin/products/:productId/edit" element={<AdminProductEditPage />} />
              <Route path="/admin/orders" element={<AdminOrdersPage />} />
              <Route path="/admin/orders/:orderId" element={<AdminOrderDetailsPage />} />
              <Route path="/admin/inventory" element={<AdminInventoryPage />} />
              <Route path="/admin/inventory/history" element={<AdminStockHistoryPage />} />
              <Route path="/admin/coupons" element={<AdminCouponsPage />} />
              <Route path="/admin/reviews" element={<AdminReviewsPage />} />
              <Route path="/admin/returns" element={<AdminReturnsPage />} />
            </Route>
          </Route>


          {/* Fallback Route */}
          <Route path="*" element={<Navigate to="/login" replace />} />

        </Routes>
      </CustomerProfileProvider>
    </>
  );
}

export default App;
