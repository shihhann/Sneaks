
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  UserRound,
  Package,
  MapPin,
  Heart,
  Settings,
  LogOut,
  Wallet,
  X,
} from "lucide-react";

import CustomerNavbar from "../../components/customer/CustomerNavbar";
import CustomerFooter from "../../components/customer/CustomerFooter";
import { useAuth } from "../../context/AuthContext";
import { useCustomerProfile } from "../../context/CustomerProfileContext";
import {
  normalizeWhitespace,
  validateHumanName,
  validatePhoneNumber,
  validateUsernameValue,
} from "../../utils/validation";

function EditProfilePage() {
  const navigate = useNavigate();
  const { logout, checkAuth } = useAuth();

  const {
    profile,
    profileImagePreview,
    isProfileLoading,
    updateProfileImage,
    saveProfile,
    loadProfile,
  } = useCustomerProfile();

  const [fullName, setFullName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [username, setUsername] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [imageError, setImageError] = useState("");
  const [formError, setFormError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setFullName(profile.fullName || "");
    setPhoneNumber(profile.phoneNumber || "");
    setUsername(profile.username || "");
  }, [profile.fullName, profile.phoneNumber, profile.username]);

  const menuItems = [
    { label: "My Profile", icon: UserRound, path: "/profile", active: true },
    { label: "My Orders", icon: Package, path: "/orders" },
    { label: "Sneaks Wallet", icon: Wallet, path: "/wallet" },
    { label: "Address Book", icon: MapPin, path: "/profile/addresses" },
    { label: "Wishlist", icon: Heart, path: "/wishlist" },
    { label: "Account Settings", icon: Settings, path: "/profile/settings" },
  ];

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const handleImageChange = (event) => {
    const file = event.target.files?.[0];

    if (!file) return;

    setImageError("");

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

    if (!allowedTypes.includes(file.type)) {
      setImageError("Please select a JPG, PNG, or WEBP image.");
      event.target.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setImageError("Image size must be less than 5 MB.");
      event.target.value = "";
      return;
    }

    updateProfileImage(file);
    event.target.value = "";
  };

  const handleRemoveImage = () => {
    updateProfileImage(null);
    setImageError("");

    const fileInput = document.getElementById("profile-image");

    if (fileInput) {
      fileInput.value = "";
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError("");
    setFieldErrors({});

    const nextErrors = {};
    const nameError = validateHumanName(fullName, {
      label: "Full name",
      minLength: 2,
      maxLength: 301,
      required: true,
    });
    if (nameError) {
      nextErrors.fullName = nameError;
    }

    const phoneError = validatePhoneNumber(phoneNumber, { required: false });
    if (phoneError) {
      nextErrors.phoneNumber = phoneError;
    }

    const usernameError = validateUsernameValue(username);
    if (usernameError) {
      nextErrors.username = usernameError;
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setFormError(Object.values(nextErrors)[0]);
      return;
    }

    const trimmedName = normalizeWhitespace(fullName);
    const nameParts = trimmedName.split(/\s+/);
    const firstName = nameParts.shift() || "";
    const lastName = nameParts.join(" ");

    if (firstName.length > 150 || lastName.length > 150) {
      setFieldErrors({
        fullName: "First name and last name must not exceed 150 characters each.",
      });
      return;
    }

    try {
      setIsSaving(true);

      await saveProfile({
        firstName,
        lastName,
        phoneNumber: phoneNumber.trim() || null,
        username: username.trim().toLowerCase(),
      });
      await checkAuth();

      navigate("/profile");
    } catch (error) {
      const responseData = error.response?.data;
      const serverFieldErrors = {};
      if (responseData?.first_name?.[0] || responseData?.last_name?.[0]) {
        serverFieldErrors.fullName =
          responseData?.first_name?.[0] || responseData?.last_name?.[0];
      }
      if (responseData?.phone_number?.[0]) {
        serverFieldErrors.phoneNumber = responseData.phone_number[0];
      }
      if (responseData?.username?.[0]) {
        serverFieldErrors.username = responseData.username[0];
      }
      if (Object.keys(serverFieldErrors).length > 0) {
        setFieldErrors(serverFieldErrors);
      }

      const message =
        responseData?.first_name?.[0] ||
        responseData?.last_name?.[0] ||
        responseData?.phone_number?.[0] ||
        responseData?.username?.[0] ||
        responseData?.profile_image?.[0] ||
        responseData?.detail ||
        responseData?.non_field_errors?.[0] ||
        "Unable to update your profile. Please try again.";

      setFormError(message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = async () => {
    try {
      await loadProfile();
    } catch {
      // Keep the current page usable if reloading the profile fails.
    }

    navigate("/profile");
  };

  return (
    <div className="min-h-screen bg-[#FFFAF3]">
      <CustomerNavbar />

      <main className="mx-auto max-w-[1280px] px-5 pb-16 pt-12 sm:px-8">
        <section className="mb-10">
          <h1 className="text-3xl font-bold tracking-tight text-[#171717]">
            My Account
          </h1>

          <p className="mt-2 text-[15px] text-[#686868]">
            Manage your profile, orders, and account settings.
          </p>
        </section>

        <section className="mb-9 flex min-h-[206px] flex-col items-start justify-between gap-6 rounded-2xl border border-[#EAE4DC] bg-white p-7 sm:flex-row sm:items-center sm:px-9 sm:py-8">
          <div className="flex items-center gap-6">
            <div className="relative h-24 w-24 shrink-0">
              {profileImagePreview ? (
                <img
                  src={profileImagePreview}
                  alt="Profile preview"
                  className="h-24 w-24 rounded-full border border-[#EAE4DC] object-cover"
                />
              ) : (
                <div className="flex h-24 w-24 items-center justify-center rounded-full bg-[#F3EEE7] text-[#686868]">
                  <UserRound size={34} strokeWidth={1.5} />
                </div>
              )}
            </div>

            <div className="min-w-0">
              <h2 className="text-xl font-bold text-[#171717] sm:text-2xl">
                {fullName || "Your Name"}
              </h2>

              <p className="mt-2 text-sm text-[#686868]">
                {profile.email}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-3">
                <label
                  htmlFor="profile-image"
                  className="cursor-pointer text-sm font-semibold text-[#F62440] hover:text-[#D91D36]"
                >
                  {profileImagePreview ? "Change Photo" : "Upload Photo"}
                </label>

                {profileImagePreview && (
                  <button
                    type="button"
                    onClick={handleRemoveImage}
                    className="inline-flex items-center gap-1 text-sm font-medium text-[#686868] hover:text-red-600"
                  >
                    <X size={14} />
                    Remove
                  </button>
                )}
              </div>

              <input
                id="profile-image"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleImageChange}
                className="hidden"
              />

              {imageError && (
                <p className="mt-2 text-xs text-red-600" role="alert">
                  {imageError}
                </p>
              )}

              <p className="mt-1 text-xs text-[#99918A]">
                JPG, PNG or WEBP. Maximum 5 MB.
              </p>
            </div>
          </div>

          <span className="rounded-lg bg-[#F3EEE7] px-4 py-2 text-xs font-semibold text-[#686868]">
            Profile Settings
          </span>
        </section>

        <div className="grid grid-cols-1 items-start gap-7 lg:grid-cols-[261px_minmax(0,1fr)]">
          <aside className="rounded-2xl border border-[#EAE4DC] bg-white p-3.5">
            <nav className="space-y-2">
              {menuItems.map((item) => {
                const Icon = item.icon;

                return (
                  <Link
                    key={item.label}
                    to={item.path}
                    className={`flex min-h-[45px] items-center gap-3 rounded-lg px-4 py-3 text-sm font-semibold transition ${
                      item.active
                        ? "bg-[#F62440] text-white"
                        : "text-[#171717] hover:bg-[#F8F3ED]"
                    }`}
                  >
                    <Icon size={19} strokeWidth={1.8} />
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <div className="my-2" />

            <button
              type="button"
              onClick={handleLogout}
              className="flex min-h-[45px] w-full items-center gap-3 rounded-lg px-4 py-3 text-sm font-semibold text-[#F62440] hover:bg-red-50"
            >
              <LogOut size={19} strokeWidth={1.8} />
              Logout
            </button>
          </aside>

          <section className="rounded-2xl border border-[#EAE4DC] bg-white px-7 py-8 sm:px-9">
            <h2 className="mb-6 text-xl font-bold text-[#171717]">
              Edit Personal Information
            </h2>

            {isProfileLoading ? (
              <p className="text-sm text-[#686868]">
                Loading profile...
              </p>
            ) : (
              <form onSubmit={handleSubmit} className="max-w-[374px]">
                <div className="space-y-5">
                  <FormField
                    label="Full Name"
                    name="fullName"
                    value={fullName}
                    onChange={(event) => {
                      setFullName(event.target.value);
                      setFieldErrors((prev) => ({ ...prev, fullName: "" }));
                      setFormError("");
                    }}
                    autoComplete="name"
                    maxLength={301}
                    error={fieldErrors.fullName}
                  />

                  <FormField
                    label="Email Address"
                    name="email"
                    type="email"
                    value={profile.email}
                    autoComplete="email"
                    readOnly
                  />

                  <FormField
                    label="Phone Number"
                    name="phoneNumber"
                    type="tel"
                    value={phoneNumber}
                    onChange={(event) => {
                      setPhoneNumber(event.target.value);
                      setFieldErrors((prev) => ({ ...prev, phoneNumber: "" }));
                      setFormError("");
                    }}
                    autoComplete="tel"
                    maxLength={16}
                    error={fieldErrors.phoneNumber}
                  />

                  <FormField
                    label="Username"
                    name="username"
                    value={username}
                    onChange={(event) => {
                      setUsername(event.target.value);
                      setFieldErrors((prev) => ({ ...prev, username: "" }));
                      setFormError("");
                    }}
                    autoComplete="username"
                    maxLength={30}
                    error={fieldErrors.username}
                  />
                </div>

                {formError && (
                  <p
                    role="alert"
                    className="mt-5 rounded-lg bg-red-50 px-3 py-3 text-sm text-red-600"
                  >
                    {formError}
                  </p>
                )}

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="min-w-[150px] rounded-lg bg-[#F62440] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#D91D36] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isSaving ? "Saving..." : "Save Changes"}
                  </button>

                  <button
                    type="button"
                    onClick={handleCancel}
                    disabled={isSaving}
                    className="inline-flex min-w-[112px] items-center justify-center rounded-lg border border-[#EAE4DC] bg-white px-6 py-3 text-sm font-semibold text-[#171717] transition hover:bg-[#F8F3ED] disabled:opacity-60"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      </main>

      <CustomerFooter />
    </div>
  );
}

function FormField({
  label,
  name,
  type = "text",
  value,
  onChange,
  autoComplete,
  readOnly = false,
  maxLength,
  error,
}) {
  return (
    <div>
      <label
        htmlFor={name}
        className="mb-2 block text-sm font-medium text-[#686868]"
      >
        {label}
      </label>

      <input
        id={name}
        name={name}
        type={type}
        value={value || ""}
        onChange={onChange}
        autoComplete={autoComplete}
        readOnly={readOnly}
        maxLength={maxLength}
        className={`h-[46px] w-full rounded-lg border border-[#EAE4DC] px-4 text-sm text-[#171717] outline-none transition ${
          readOnly
            ? "cursor-not-allowed bg-[#F8F3ED] text-[#686868]"
            : "bg-white focus:border-[#F62440] focus:ring-2 focus:ring-[#F62440]/10"
        }`}
      />
      {error && (
        <p className="mt-1 text-xs text-red-600" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export default EditProfilePage;
