
import api from "./api";


//brand
export const getBrands = async (params = {}) => {
  const response = await api.get("admin/brands/", { params });
  return response.data;
};


// Product list, search, filters and pagination
export const getProducts = async (params = {}) => {
  const response = await api.get("admin/products/", { params });
  return response.data;
};

// Create a product
export const createProduct = async (data) => {
  const response = await api.post("admin/products/", data);
  return response.data;
};

// Get a single product
export const getProduct = async (productId) => {
  const response = await api.get(`admin/products/${productId}/`);
  return response.data;
};

// Update a product
export const updateProduct = async (productId, data) => {
  const response = await api.patch(`admin/products/${productId}/`, data);
  return response.data;
};

// Soft delete a product
export const deleteProduct = async (productId) => {
  const response = await api.delete(`admin/products/${productId}/`);
  return response.data;
};

// Product variants
export const getProductVariants = async (productId) => {
  const response = await api.get(
    `admin/products/${productId}/variants/`
  );
  return response.data;
};

export const createProductVariant = async (productId, data) => {
  const response = await api.post(
    `admin/products/${productId}/variants/`,
    data
  );
  return response.data;
};

export const updateProductVariant = async (productId, variantId, data) => {
  const response = await api.patch(
    `admin/products/${productId}/variants/${variantId}/`,
    data
  );
  return response.data;
};

export const deleteProductVariant = async (productId, variantId) => {
  const response = await api.delete(
    `admin/products/${productId}/variants/${variantId}/`
  );
  return response.data;
};

// Product images
export const getProductImages = async (productId) => {
  const response = await api.get(
    `admin/products/${productId}/images/`
  );
  return response.data;
};

export const uploadProductImage = async (productId, formData) => {
  const response = await api.post(
    `admin/products/${productId}/images/`,
    formData,
    { headers: { "Content-Type": undefined } }
  );
  return response.data;
};

export const updateProductImage = async (productId, imageId, formData) => {
  const response = await api.patch(
    `admin/products/${productId}/images/${imageId}/`,
    formData,
    { headers: { "Content-Type": undefined } }
  );
  return response.data;
};

export const deleteProductImage = async (productId, imageId) => {
  const response = await api.delete(
    `admin/products/${productId}/images/${imageId}/`
  );
  return response.data;
};


// Get public featured products
export const getPublicFeaturedProducts = async () => {
  const response = await api.get("products/featured/");
  return response.data;
};

// Get latest 4 public products
export const getPublicNewArrivals = async () => {
  const response = await api.get("products/new-arrivals/");
  return response.data;
};

// Get public product details
export const getPublicProductDetails = async (productId) => {
  const response = await api.get(`products/${productId}/`);
  return response.data;
};

// Get public products with search, filters and sorting
export const getPublicProducts = async (params = {}) => {
  const response = await api.get("products/", { params });
  return response.data;
};

// Get public brands for customer Shop Page
export const getPublicBrands = async () => {
  const response = await api.get("brands/");
  return response.data;
};

// Get related product recommendations
export const getPublicProductRecommendations = async (productId) => {
  const response = await api.get(
    `products/${productId}/recommendations/`
  );

  return response.data;
};