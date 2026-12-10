
import api from "./api";

// CUSTOMER APIs

// Get all orders of the logged-in customer
export const getMyOrders = async (params = {}) => {
  const cleanedParams = Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) => value !== undefined && value !== null && value !== ""
    )
  );
  const response = await api.get("orders/", { params: cleanedParams });
  return response.data;
};

// Get a specific customer order
export const getOrderDetails = async (orderId) => {
  const response = await api.get(`orders/${orderId}/`);
  return response.data;
};

// Cancel an order
export const cancelOrder = async (orderId, cancellationReason = "") => {
  const response = await api.post(`orders/${orderId}/cancel/`, {
    cancellation_reason: cancellationReason,
  });

  return response.data;
};


// Place a new order
export const placeOrder = async (
  addressId,
  couponCode = "",
  paymentMethod = "cod",
  useWallet = false
) => {
  const response = await api.post("orders/place/", {
    address_id: addressId,
    coupon_code: couponCode,
    payment_method: paymentMethod,
    use_wallet: Boolean(useWallet),
  });

  return response.data;
};



// ADMIN APIs

// Get all orders (admin)
export const getAdminOrders = async (params = {}) => {
  const cleanedParams = Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) => value !== undefined && value !== null && value !== ""
    )
  );
  const response = await api.get("orders/admin/", { params: cleanedParams });
  return response.data;
};

// Download PDF invoice for customer or admin
export const downloadOrderInvoice = async (orderId, { isAdmin = false, orderNumber } = {}) => {
  const endpoint = isAdmin
    ? `orders/admin/${orderId}/invoice/`
    : `orders/${orderId}/invoice/`;
  const response = await api.get(endpoint, { responseType: "blob" });
  const blob = new Blob([response.data], { type: "application/pdf" });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", `invoice-${orderNumber || orderId}.pdf`);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
};

// Get a specific order
export const getAdminOrderDetails = async (orderId) => {
  const response = await api.get(`orders/admin/${orderId}/`);
  return response.data;
};

// Update order status
export const updateAdminOrderStatus = async (orderId, orderStatus) => {
  const response = await api.patch(`orders/admin/${orderId}/status/`, {
    order_status: orderStatus,
  });

  return response.data;
};

// Admin: Mark COD order as paid
export const markCODOrderAsPaid = async (orderId) => {
  const response = await api.post(
    `orders/admin/${orderId}/mark-paid/`
  );

  return response.data;
};