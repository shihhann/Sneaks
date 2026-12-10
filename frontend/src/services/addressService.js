import api from "./api";

const getAddresses = async() => {
    const response = await api.get("customer/addresses/");
    return response.data;
};

const createAddress = async (addressData) => {
  const response = await api.post(
    "customer/addresses/",
    addressData
  );

  return response.data;
};

const updateAddress = async (addressId, addressData) => {
  const response = await api.patch(
    `customer/addresses/${addressId}/`,
    addressData
  );

  return response.data;
};

const deleteAddress = async (addressId) => {
  const response = await api.delete(
    `customer/addresses/${addressId}/`
  );

  return response.data;
};

const addressService = {
  getAddresses,
  createAddress,
  updateAddress,
  deleteAddress,
};

export default addressService;