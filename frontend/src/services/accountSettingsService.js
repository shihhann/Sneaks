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


export const requestEmailChangeOTP = async (newEmail) => {
  const response = await api.post("auth/change-email/request-otp/", {
    new_email: newEmail,
  });
  return response.data;
};

export const confirmEmailChange = async (newEmail, otp) => {
  const response = await api.post("auth/change-email/verify/", {
    new_email: newEmail,
    otp,
  });
  return response.data;
};
