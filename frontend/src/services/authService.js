
import api from "./api";

// Username and Password Login
export const loginUser = async (credentials) => {
  const response = await api.post("auth/token/", credentials);
  return response.data;
};

// Google Login / Signup
export const googleLoginUser = async (code) => {
  const response = await api.post(
    "auth/google/",
    { code },
    {
      headers: {
        "X-Requested-With": "XmlHttpRequest",
      },
    }
  );

  return response.data;
};

// Send Email OTP
export const sendEmailOTP = async (email) => {
  const response = await api.post("auth/send-otp/", { email });
  return response.data;
};

export const checkUsernameAvailability = async (username) => {
  const response = await api.get("auth/check-username/", {
    params: { username },
  });
  return response.data;
};

// Verify Email OTP
export const verifyEmailOTP = async (email, otp) => {
  const response = await api.post("auth/verify-otp/", {
    email,
    otp,
  });
  return response.data;
};

// User Registration
export const registerUser = async (userData) => {
  const response = await api.post("auth/register/", userData);
  return response.data;
};

// Forgot Password
export const forgotPassword = async (email) => {
  const response = await api.post("auth/forgot-password/", {
    email,
  });

  return response.data;
};

// Reset Password
export const resetPassword = async (
  uid,
  token,
  newPassword,
  confirmPassword
) => {
  const response = await api.post("auth/reset-password/", {
    uid,
    token,
    new_password: newPassword,
    confirm_password: confirmPassword,
  });

  return response.data;
};

// Refresh Access Token
export const refreshAccessToken = async () => {
  const response = await api.post("auth/token/refresh/");
  return response.data;
};

// Logout User
export const logoutUser = async () => {
  const response = await api.post("auth/logout/");
  return response.data;
};


export const getCurrentUser = async () => {
  const response = await api.get("auth/me/");
  return response.data;
};