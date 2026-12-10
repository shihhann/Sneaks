
import api from "./api";

// Create a Razorpay payment attempt for an existing order
export const createRazorpayPayment = async (orderId) => {
    const response = await api.post("payments/create/", {
        order_id: orderId,
    });

    return response.data;
};

// Verify Razorpay payment signature after checkout
export const verifyRazorpayPayment = async ({
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
}) => {
    const response = await api.post("payments/verify/", {
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature,
    });

    return response.data;
};

// Report a failed Razorpay payment attempt
export const reportRazorpayPaymentFailure = async ({
    razorpay_order_id,
    razorpay_payment_id,
}) => {
    const response = await api.post("payments/failure/", {
        razorpay_order_id,
        razorpay_payment_id,
    });

    return response.data;
};
