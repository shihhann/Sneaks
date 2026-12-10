import api from "./api";

export const getWalletSummary = async () => {
  const response = await api.get("wallet/");
  return response.data;
};

export const getWalletTransactions = async ({
  page = 1,
  pageSize = 10,
} = {}) => {
  const response = await api.get("wallet/transactions/", {
    params: {
      page,
      page_size: pageSize,
    },
  });
  return response.data;
};
