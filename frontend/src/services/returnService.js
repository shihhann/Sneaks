import api from "./api";

export const getAdminReturns = async ({
  search = "",
  status = "",
  inspectionStatus = "",
  reasonCategory = "",
  startDate = "",
  endDate = "",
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
  if (inspectionStatus) {
    params.inspection_status = inspectionStatus;
  }
  if (reasonCategory) {
    params.reason_category = reasonCategory;
  }
  if (startDate) {
    params.start_date = startDate;
  }
  if (endDate) {
    params.end_date = endDate;
  }

  const response = await api.get("admin/returns/", { params });
  return response.data;
};

export const getAdminReturnDetail = async (returnId) => {
  const response = await api.get(`admin/returns/${returnId}/`);
  return response.data;
};

export const approveReturn = async (returnId) => {
  const response = await api.post(`admin/returns/${returnId}/approve/`, {});
  return response.data;
};

export const rejectReturn = async (returnId, rejectionReason) => {
  const response = await api.post(`admin/returns/${returnId}/reject/`, {
    rejection_reason: rejectionReason,
  });
  return response.data;
};

export const receiveReturn = async (returnId) => {
  const response = await api.post(`admin/returns/${returnId}/receive/`, {});
  return response.data;
};

export const inspectReturn = async (
  returnId,
  inspectionStatus,
  inspectionNotes
) => {
  const response = await api.post(`admin/returns/${returnId}/inspect/`, {
    inspection_status: inspectionStatus,
    inspection_notes: inspectionNotes,
  });
  return response.data;
};

export const refundReturn = async (returnId) => {
  const response = await api.post(`admin/returns/${returnId}/refund/`, {});
  return response.data;
};

// Customer Return APIs

export const createReturnRequest = async ({
  order_item_id,
  quantity,
  reason_category,
  reason,
}) => {
  const response = await api.post("returns/", {
    order_item_id,
    quantity,
    reason_category,
    reason,
  });
  return response.data;
};

export const getMyReturns = async ({ page = 1, pageSize = 10, order = "" } = {}) => {
  const params = {
    page,
    page_size: pageSize,
  };
  if (order) {
    params.order = order;
  }
  const response = await api.get("returns/", { params });
  return response.data;
};

export const getMyReturnDetail = async (returnId) => {
  const response = await api.get(`returns/${returnId}/`);
  return response.data;
};

export const cancelMyReturn = async (returnId) => {
  const response = await api.post(`returns/${returnId}/cancel/`, {});
  return response.data;
};
