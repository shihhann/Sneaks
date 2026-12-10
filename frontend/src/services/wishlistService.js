
import api from "./api";

// Get current customer's wishlist
export const getWishlist = async () => {
  const response = await api.get("wishlist/");
  return response.data;
};

// Add product to wishlist
export const addToWishlist = async (productId) => {
  const response = await api.post("wishlist/items/", {
    product_id: productId,
  });

  return response.data;
};

// Remove an item from wishlist
export const removeWishlistItem = async (itemId) => {
  const response = await api.delete(`wishlist/items/${itemId}/`);
  return response.data;
};
