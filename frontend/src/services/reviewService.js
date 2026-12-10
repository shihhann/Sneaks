import api from "./api";

export const getAdminReviews = async ({
  search = "",
  status = "",
  rating = "",
  product = "",
  page = 1,
  pageSize = 10,
} = {}) => {
  const params = {
    page,
    page_size: pageSize,
  };

  if (search && search.trim()) {
    params.search = search.trim();
  }
  if (status) {
    params.status = status;
  }
  if (rating) {
    params.rating = rating;
  }
  if (product) {
    params.product = product;
  }

  const response = await api.get("admin/reviews/", { params });
  return response.data;
};

export const getAdminReviewSummary = async () => {
  const response = await api.get("admin/reviews/summary/");
  return response.data;
};

export const moderateAdminReview = async (reviewId, status) => {
  const response = await api.patch(`admin/reviews/${reviewId}/`, {
    status,
  });
  return response.data;
};

export const deleteAdminReview = async (reviewId) => {
  await api.delete(`admin/reviews/${reviewId}/`);
  return true;
};

// Customer / Public Review APIs

export const getProductReviews = async (
  productId,
  { page = 1, pageSize = 10 } = {}
) => {
  const response = await api.get(`products/${productId}/reviews/`, {
    params: {
      page,
      page_size: pageSize,
    },
  });
  return response.data;
};

export const createProductReview = async (
  productId,
  { rating, title = "", comment }
) => {
  const response = await api.post(`products/${productId}/reviews/`, {
    rating,
    title,
    comment,
  });
  return response.data;
};

export const updateCustomerReview = async (reviewId, payload) => {
  const body = {};
  if (payload.rating !== undefined) body.rating = payload.rating;
  if (payload.title !== undefined) body.title = payload.title;
  if (payload.comment !== undefined) body.comment = payload.comment;

  const response = await api.patch(`reviews/${reviewId}/`, body);
  return response.data;
};

export const deleteCustomerReview = async (reviewId) => {
  await api.delete(`reviews/${reviewId}/`);
  return true;
};
