import api from "./api";

// Change Password
export const changePassword = async (
  currentPassword,
  newPassword,
  confirmPassword
) => {
  const response = await api.post("auth/change-password/", {
    current_password: currentPassword,
    new_password: newPassword,
    confirm_password: confirmPassword,
  });

  return response.data;
};


export const requestEmailChangeOTP = async (newEmail, currentPassword) => {
  const response = await api.post("auth/change-email/request-otp/", {
    new_email: newEmail,
    current_password: currentPassword,
  });
  return response.data;
};

export const confirmEmailChange = async (newEmail, otp, currentPassword) => {
  const response = await api.post("auth/change-email/verify/", {
    new_email: newEmail,
    otp,
    current_password: currentPassword,
  });
  return response.data;
};
