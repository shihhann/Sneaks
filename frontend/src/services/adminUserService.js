
import api from "./api";

// Fetch customers with backend search, status filter, and pagination
export const getAdminCustomers = async ({
  search = "",
  status = "",
  page = 1,
  pageSize = 10,
} = {}) => {
  const response = await api.get("auth/admin/users/", {
    params: {
      search: search || undefined,
      status: status && status !== "all" ? status : undefined,
      page,
      page_size: pageSize,
    },
  });

  return response.data;
};

// Block a customer
export const blockCustomer = async (userId) => {
  const response = await api.post(
    `auth/admin/users/${userId}/block/`
  );

  return response.data;
};

// Unblock a customer
export const unblockCustomer = async (userId) => {
  const response = await api.post(
    `auth/admin/users/${userId}/unblock/`
  );

  return response.data;
};

// Fetch customer details
export const getAdminCustomerDetail = async (userId) => {
  const response = await api.get(
    `auth/admin/users/${userId}/`
  );

  return response.data;
};

// Update customer details
export const updateAdminCustomer = async (userId, customerData) => {
  const response = await api.patch(
    `auth/admin/users/${userId}/update/`,
    customerData
  );

  return response.data;
};

// Permanently delete a customer
export const deleteCustomer = async (userId) => {
  const response = await api.delete(
    `auth/admin/users/${userId}/delete/`
  );

  return response.data;
};
