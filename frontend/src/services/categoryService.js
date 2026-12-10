
import api from "./api";

// Get active categories with search and pagination
export const getCategories = async (params = {}) => {
  const response = await api.get("admin/categories/", {
    params,
  });

  return response.data;
};

// Create category
export const createCategory = async (formData) => {
  const response = await api.post("admin/categories/", formData, {
    headers: {
      "Content-Type": undefined,
    },
  });

  return response.data;
};

// Update category
export const updateCategory = async (categoryId, formData) => {
  const response = await api.patch(
    `admin/categories/${categoryId}/`,
    formData,
    {
      headers: {
        "Content-Type": undefined,
      },
    },
  );

  return response.data;
};

// Soft delete category
export const deleteCategory = async (categoryId) => {
  const response = await api.delete(
    `admin/categories/${categoryId}/`,
  );

  return response.data;
};

// Get deleted categories
export const getDeletedCategories = async (params = {}) => {
  const response = await api.get("admin/categories/deleted/", {
    params,
  });

  return response.data;
};

// Restore deleted category
export const restoreCategory = async (categoryId) => {
  const response = await api.post(
    `admin/categories/${categoryId}/restore/`,
    {},
  );

  return response.data;
};

// Get active categories for customer homepage
export const getPublicCategories = async () => {
  const response = await api.get("categories/");
  return response.data;
};