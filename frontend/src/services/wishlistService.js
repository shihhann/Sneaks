
import api from "./api";

// Get current customer's wishlist
export const getWishlist = async () => {
  const response = await api.get("wishlist/");
  return response.data;
};

// Add selected product variant to wishlist
export const addToWishlist = async (variantId) => {
  const response = await api.post("wishlist/items/", {
    variant_id: variantId,
  });

  return response.data;
};

// Remove an item from wishlist
export const removeWishlistItem = async (itemId) => {
  const response = await api.delete(`wishlist/items/${itemId}/`);
  return response.data;
};
