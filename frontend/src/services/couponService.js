
import api from "./api";

// Admin coupon list
export const getCoupons = async (params = {}) => {
    const response = await api.get("admin/coupons/", { params });
    return response.data;
};

// Create coupon
export const createCoupon = async (data) => {
    const response = await api.post("admin/coupons/", data);
    return response.data;
};

// Update coupon
export const updateCoupon = async (couponId, data) => {
    const response = await api.patch(
        `admin/coupons/${couponId}/`,
        data
    );
    return response.data;
};

// Archive coupon
export const archiveCoupon = async (couponId) => {
    const response = await api.delete(
        `admin/coupons/${couponId}/`
    );
    return response.data;
};

// Coupon usage history
export const getCouponUsageHistory = async (params = {}) => {
    const response = await api.get(
        "admin/coupons/usages/",
        { params }
    );
    return response.data;
};


// Customer coupon validation
export const validateCoupon = async (code) => {
    const response = await api.post("coupons/validate/", {
        code,
    });

    return response.data;
};
