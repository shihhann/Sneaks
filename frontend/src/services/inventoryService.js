
import api from "./api";

// Admin inventory list
export const getInventory = async (params = {}) => {
    const response = await api.get("inventory/admin/", { params });
    return response.data;
};

// Inventory summary
export const getInventorySummary = async () => {
    const response = await api.get("inventory/admin/summary/");
    return response.data;
};

// Manual stock adjustment
export const adjustInventoryStock = async (data) => {
    const response = await api.post("inventory/admin/adjustments/", data);
    return response.data;
};

// Stock adjustment history
export const getInventoryAdjustmentHistory = async (params = {}) => {
    const response = await api.get("inventory/admin/adjustments/history/", {
        params,
    });
    return response.data;
};
