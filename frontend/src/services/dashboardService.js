import api from "./api";

export const getAdminDashboard = async ({
  range = "30d",
  startDate = "",
  endDate = "",
} = {}) => {
  const params = {};

  if (startDate && endDate) {
    params.start_date = startDate;
    params.end_date = endDate;
  } else if (range) {
    params.range = range;
  }

  const response = await api.get("admin/dashboard/", { params });
  return response.data;
};
