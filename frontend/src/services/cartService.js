
import api from "./api";

// Get current customer's cart
export const getCart = async () => {
  const response = await api.get("cart/");
  return response.data;
};

// Add product variant to cart
export const addToCart = async (variantId, quantity = 1) => {
  const response = await api.post("cart/items/", {
    variant_id: variantId,
    quantity,
  });

  return response.data;
};

// Update cart item quantity
export const updateCartItem = async (itemId, quantity) => {
  const response = await api.patch(`cart/items/${itemId}/`, {
    quantity,
  });

  return response.data;
};

// Remove an item from cart
export const removeCartItem = async (itemId) => {
  const response = await api.delete(`cart/items/${itemId}/`);
  return response.data;
};

// Clear entire cart
export const clearCart = async () => {
  const response = await api.delete("cart/");
  return response.data;
};
