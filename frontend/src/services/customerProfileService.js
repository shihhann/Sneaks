
import api from "./api";

const getMyProfile = async () => {
  const response = await api.get("customer/profile/");
  return response.data;
};

const updateMyProfile = async ({
  first_name,
  last_name,
  username,
  phone_number,
  profile_image,
  remove_profile_image = false,
}) => {
  const formData = new FormData();

  if (first_name !== undefined) {
    formData.append("first_name", first_name);
  }

  if (last_name !== undefined) {
    formData.append("last_name", last_name);
  }

  if (username !== undefined) {
    formData.append("username", username);
  }

  if (phone_number !== undefined) {
    formData.append("phone_number", phone_number ?? "");
  }

  if (profile_image instanceof File) {
    formData.append("profile_image", profile_image);
  }

  if (remove_profile_image) {
    formData.append("remove_profile_image", "true");
  }

  const response = await api.patch(
    "customer/profile/",
    formData,
    {
      headers: {
        "Content-Type": "multipart/form-data",
      },
    }
  );

  return response.data;
};

const customerProfileService = {
  getMyProfile,
  updateMyProfile,
};

export default customerProfileService;
