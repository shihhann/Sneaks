import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useAuth } from "../context/AuthContext";
import customerProfileService from "../services/customerProfileService";

const CustomerProfileContext = createContext(null);

const initialProfile = {
  firstName: "",
  lastName: "",
  fullName: "",
  email: "",
  phoneNumber: "",
  username: "",
};

function mapProfileData(data) {
  const firstName = data.first_name || "";
  const lastName = data.last_name || "";

  return {
    firstName,
    lastName,
    fullName: `${firstName} ${lastName}`.trim(),
    email: data.email || "",
    phoneNumber: data.phone_number || "",
    username: data.username || "",
  };
}

export function CustomerProfileProvider({ children }) {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const isCustomer = isAuthenticated && user?.role === "customer";

  const [profile, setProfile] = useState(initialProfile);
  const [profileImagePreview, setProfileImagePreview] = useState(null);
  const [selectedImage, setSelectedImage] = useState(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [isProfileLoading, setIsProfileLoading] = useState(false);

  const objectUrlRef = useRef(null);

  const releaseObjectUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  const loadProfile = useCallback(async () => {
    if (!isCustomer) {
      releaseObjectUrl();
      setProfile(initialProfile);
      setProfileImagePreview(null);
      setSelectedImage(null);
      setRemoveImage(false);
      setIsProfileLoading(false);
      return null;
    }

    setIsProfileLoading(true);

    try {
      const data = await customerProfileService.getMyProfile();

      releaseObjectUrl();
      setProfile(mapProfileData(data));
      setProfileImagePreview(data.profile_image || null);
      setSelectedImage(null);
      setRemoveImage(false);
      return data;
    } catch {
      return null;
    } finally {
      setIsProfileLoading(false);
    }
  }, [isCustomer, releaseObjectUrl]);

  useEffect(() => {
    if (authLoading) return;

    loadProfile();

    return () => {
      releaseObjectUrl();
    };
  }, [authLoading, loadProfile, releaseObjectUrl]);

  const updateProfileImage = useCallback(
    (file) => {
      releaseObjectUrl();

      if (file) {
        const previewUrl = URL.createObjectURL(file);
        objectUrlRef.current = previewUrl;

        setProfileImagePreview(previewUrl);
        setSelectedImage(file);
        setRemoveImage(false);
      } else {
        setProfileImagePreview(null);
        setSelectedImage(null);
        setRemoveImage(true);
      }
    },
    [releaseObjectUrl],
  );

  const saveProfile = useCallback(
    async ({ firstName, lastName, phoneNumber, username }) => {
      const payload = {
        first_name: firstName,
        last_name: lastName,
        profile_image: selectedImage || undefined,
        remove_profile_image: removeImage,
      };
      if (phoneNumber !== undefined) {
        payload.phone_number = phoneNumber;
      }
      if (username !== undefined) {
        payload.username = username;
      }

      const data = await customerProfileService.updateMyProfile(payload);

      releaseObjectUrl();

      setProfile(mapProfileData(data));
      setProfileImagePreview(data.profile_image || null);
      setSelectedImage(null);
      setRemoveImage(false);

      return data;
    },
    [selectedImage, removeImage, releaseObjectUrl],
  );

  const value = useMemo(
    () => ({
      profile,
      profileImagePreview,
      isProfileLoading,
      loadProfile,
      updateProfileImage,
      saveProfile,
    }),
    [
      profile,
      profileImagePreview,
      isProfileLoading,
      loadProfile,
      updateProfileImage,
      saveProfile,
    ],
  );

  return (
    <CustomerProfileContext.Provider value={value}>
      {children}
    </CustomerProfileContext.Provider>
  );
}

export function useCustomerProfile() {
  const context = useContext(CustomerProfileContext);

  if (!context) {
    throw new Error(
      "useCustomerProfile must be used within CustomerProfileProvider",
    );
  }

  return context;
}
