import { useEffect, useState } from "react";
import { useNavigate } from "react-router";

import CustomerNavbar from "../../components/customer/CustomerNavbar";
import CustomerFooter from "../../components/customer/CustomerFooter";
import { useAuth } from "../../context/AuthContext";
import {
  changePassword,
  requestEmailChangeOTP,
  confirmEmailChange,
} from "../../services/accountSettingsService";
import { validateEmailAddress } from "../../utils/validation";

function AccountSettingsPage() {
  const navigate = useNavigate();
  const { user, checkAuth, logout } = useAuth();
  const [formData, setFormData] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
  });

  const [formError, setFormError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Changed Email Verification state
  const [newEmail, setNewEmail] = useState("");
  const [emailCurrentPassword, setEmailCurrentPassword] = useState("");
  const [emailOtp, setEmailOtp] = useState("");
  const [emailOtpSent, setEmailOtpSent] = useState(false);
  const [emailCooldown, setEmailCooldown] = useState(0);
  const [emailExpiry, setEmailExpiry] = useState(0);
  const [emailSending, setEmailSending] = useState(false);
  const [emailVerifying, setEmailVerifying] = useState(false);
  const [emailError, setEmailError] = useState("");
  const [emailSuccess, setEmailSuccess] = useState("");

  useEffect(() => {
    if (!emailOtpSent) return;
    const timer = setInterval(() => {
      setEmailCooldown((prev) => (prev > 0 ? prev - 1 : 0));
      setEmailExpiry((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [emailOtpSent]);

  const handleRequestEmailOtp = async (e) => {
    e.preventDefault();
    if (emailSending || emailCooldown > 0) return;

    const cleaned = newEmail.trim().toLowerCase();
    const emailValidationError = validateEmailAddress(cleaned);
    if (emailValidationError) {
      setEmailError(emailValidationError);
      return;
    }

    if (!emailCurrentPassword) {
      setEmailError("Please enter your current password to verify your identity.");
      return;
    }

    try {
      setEmailSending(true);
      setEmailError("");
      setEmailSuccess("");
      const res = await requestEmailChangeOTP(cleaned, emailCurrentPassword);
      setEmailOtpSent(true);
      setEmailCooldown(60);
      setEmailExpiry(300);
      setEmailOtp("");
      setEmailSuccess(res.message || "Verification OTP sent if eligible.");
    } catch (err) {
      const data = err.response?.data;
      setEmailError(
        data?.current_password?.[0] ||
          data?.new_email?.[0] ||
          data?.detail ||
          "Unable to send verification OTP."
      );
    } finally {
      setEmailSending(false);
    }
  };

  const handleVerifyEmailChange = async (e) => {
    e.preventDefault();
    if (emailVerifying || emailExpiry <= 0) return;

    const cleanedEmail = newEmail.trim().toLowerCase();
    const cleanedOtp = emailOtp.trim();
    if (!emailCurrentPassword) {
      setEmailError("Please enter your current password.");
      return;
    }
    if (cleanedOtp.length !== 6 || !/^\d{6}$/.test(cleanedOtp)) {
      setEmailError("Please enter the 6-digit verification code.");
      return;
    }

    try {
      setEmailVerifying(true);
      setEmailError("");
      setEmailSuccess("");
      const res = await confirmEmailChange(cleanedEmail, cleanedOtp, emailCurrentPassword);
      setEmailSuccess(res.message || "Email address updated successfully. Please log in again.");
      await logout();
      navigate("/login", { replace: true });
    } catch (err) {
      const data = err.response?.data;
      setEmailError(
        data?.current_password?.[0] ||
          data?.otp?.[0] ||
          data?.new_email?.[0] ||
          data?.detail ||
          "Unable to verify OTP."
      );
    } finally {
      setEmailVerifying(false);
    }
  };

  const handleInputChange = (event) => {
    const { name, value } = event.target;

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));

    setFormError("");
    setSuccessMessage("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError("");
    setSuccessMessage("");

    if (
      !formData.current_password ||
      !formData.new_password ||
      !formData.confirm_password
    ) {
      setFormError("Please fill in all password fields.");
      return;
    }

    if (formData.new_password.length < 8) {
      setFormError("New password must contain at least 8 characters.");
      return;
    }

    if (formData.new_password !== formData.confirm_password) {
      setFormError("New password and confirmation do not match.");
      return;
    }

    setIsSubmitting(true);

    try {
      const response = await changePassword(
        formData.current_password,
        formData.new_password,
        formData.confirm_password,
      );

      setSuccessMessage(response.message || "Password changed successfully.");

      setFormData({
        current_password: "",
        new_password: "",
        confirm_password: "",
      });

      await logout();
      navigate("/login", {
        replace: true,
        state: {
          message:
            response.message ||
            "Password changed successfully. Please log in again.",
        },
      });
    } catch (error) {
      const responseData = error.response?.data;

      const firstFieldError =
        responseData &&
        Object.values(responseData).find(
          (value) => Array.isArray(value) && value.length > 0,
        );

      const errorMessage =
        responseData?.detail ||
        responseData?.message ||
        responseData?.non_field_errors?.[0] ||
        firstFieldError?.[0] ||
        "Unable to change password. Please try again.";

      setFormError(errorMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FFFAF3]">
      <CustomerNavbar />

      <main className="mx-auto max-w-[1120px] px-5 pb-20 pt-12 sm:px-8">
        {/* Page Heading */}
        <section className="mb-9">
          <h1 className="text-3xl font-bold tracking-tight text-[#171717] sm:text-[32px]">
            Account Settings
          </h1>

          <p className="mt-2 text-[15px] tracking-wide text-[#686868]">
            Manage your account preferences and security settings.
          </p>
        </section>

        {/* Settings Layout */}
        <div className="grid grid-cols-1 items-start gap-7 lg:grid-cols-[261px_minmax(0,1fr)]">
          {/* Settings Sidebar */}
          <aside className="rounded-2xl border border-[#EAE4DC] bg-white px-4 py-7">
            <p className="mb-4 px-3 text-xs font-semibold uppercase tracking-wider text-[#686868]">
              Settings
            </p>

            <nav className="space-y-2">
              <button
                type="button"
                className="flex min-h-[45px] w-full items-center justify-center rounded-lg bg-[#F62440] px-4 py-3 text-sm font-semibold tracking-wide text-white"
              >
                Account Settings
              </button>

              <button
                type="button"
                disabled
                className="flex min-h-[45px] w-full items-center justify-center rounded-lg px-4 py-3 text-sm font-medium text-[#171717] opacity-70"
              >
                Security
              </button>

              <button
                type="button"
                disabled
                className="flex min-h-[45px] w-full items-center justify-center rounded-lg px-4 py-3 text-sm font-medium text-[#171717] opacity-70"
              >
                Notifications
              </button>

              <button
                type="button"
                disabled
                className="flex min-h-[45px] w-full items-center justify-center rounded-lg px-4 py-3 text-sm font-medium text-[#F62440] opacity-70"
              >
                Delete Account
              </button>
            </nav>
          </aside>

          <div className="space-y-7">
          {/* Account Preferences */}
          <section className="rounded-2xl border border-[#EAE4DC] bg-white px-6 py-8 sm:px-9">
            <div className="mb-8">
              <h2 className="text-2xl font-bold tracking-wide text-[#171717]">
                Account Preferences
              </h2>

              <p className="mt-2 text-sm tracking-wide text-[#777777]">
                Update your personal account preferences.
              </p>
            </div>

            {/* Change Password */}
            <div>
              <h3 className="mb-5 text-xl font-semibold tracking-wide text-[#171717]">
                Change Password
              </h3>

              <form onSubmit={handleSubmit}>
                <div className="space-y-5">
                  <FormField
                    label="Current Password"
                    name="current_password"
                    value={formData.current_password}
                    onChange={handleInputChange}
                    placeholder="Enter current password"
                    autoComplete="current-password"
                  />

                  <FormField
                    label="New Password"
                    name="new_password"
                    value={formData.new_password}
                    onChange={handleInputChange}
                    placeholder="Enter new password"
                    autoComplete="new-password"
                  />

                  <FormField
                    label="Confirm New Password"
                    name="confirm_password"
                    value={formData.confirm_password}
                    onChange={handleInputChange}
                    placeholder="Confirm new password"
                    autoComplete="new-password"
                  />
                </div>

                {formError && (
                  <p
                    role="alert"
                    className="mt-5 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600"
                  >
                    {formError}
                  </p>
                )}

                {successMessage && (
                  <p
                    role="status"
                    className="mt-5 rounded-lg bg-green-50 px-4 py-3 text-sm text-green-700"
                  >
                    {successMessage}
                  </p>
                )}

                <div className="mt-5 flex justify-center">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="min-w-[150px] rounded-lg bg-[#F62440] px-6 py-3 text-sm font-semibold tracking-wide text-white transition hover:bg-[#D91D36] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isSubmitting ? "Saving..." : "Save Changes"}
                  </button>
                </div>
              </form>
            </div>
          </section>

          {/* Email Change Verification */}
          <section className="rounded-2xl border border-[#EAE4DC] bg-white p-7 sm:p-10">
            <div>
              <div className="mb-6">
                <h2 className="text-xl font-bold text-[#171717]">
                  Change Email Address
                </h2>
                <p className="mt-1.5 text-sm text-[#686868]">
                  Current email:{" "}
                  <span className="font-semibold text-[#171717]">
                    {user?.email || "—"}
                  </span>
                </p>
              </div>

              <form onSubmit={handleRequestEmailOtp} className="space-y-4">
                <div>
                  <label
                    htmlFor="email-current-password"
                    className="mb-2 block text-sm font-semibold tracking-wide text-[#171717]"
                  >
                    Current Password
                  </label>
                  <input
                    id="email-current-password"
                    type="password"
                    autoComplete="current-password"
                    value={emailCurrentPassword}
                    onChange={(e) => {
                      setEmailCurrentPassword(e.target.value);
                      setEmailError("");
                    }}
                    placeholder="Enter your current password"
                    className="h-[46px] w-full rounded-lg border border-[#EAE4DC] bg-white px-4 text-sm text-[#171717] outline-none transition placeholder:text-[#888888] focus:border-[#F62440] focus:ring-2 focus:ring-[#F62440]/10"
                  />
                </div>
                <div>
                  <label
                    htmlFor="new-email-input"
                    className="mb-2 block text-sm font-semibold tracking-wide text-[#171717]"
                  >
                    New Email Address
                  </label>
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <input
                      id="new-email-input"
                      type="email"
                      value={newEmail}
                      onChange={(e) => {
                        setNewEmail(e.target.value);
                        setEmailError("");
                      }}
                      placeholder="Enter new email address"
                      className="h-[46px] flex-1 rounded-lg border border-[#EAE4DC] bg-white px-4 text-sm text-[#171717] outline-none transition placeholder:text-[#888888] focus:border-[#F62440] focus:ring-2 focus:ring-[#F62440]/10"
                    />
                    <button
                      type="submit"
                      disabled={emailSending || emailCooldown > 0}
                      className="h-[46px] shrink-0 rounded-lg border border-[#F62440] px-5 text-sm font-semibold text-[#F62440] transition hover:bg-[#F62440] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {emailSending
                        ? "Sending..."
                        : emailCooldown > 0
                          ? `Resend in ${emailCooldown}s`
                          : emailOtpSent
                            ? "Resend OTP"
                            : "Send OTP"}
                    </button>
                  </div>
                </div>
              </form>

              {emailOtpSent && (
                <form onSubmit={handleVerifyEmailChange} className="mt-5 space-y-4 border-t border-[#EAE4DC] pt-5">
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <label
                        htmlFor="email-change-otp"
                        className="text-sm font-semibold text-[#171717]"
                      >
                        6-Digit Verification OTP
                      </label>
                      <span className="text-xs font-medium tabular-nums text-[#686868]">
                        {emailExpiry > 0
                          ? `Expires in ${String(Math.floor(emailExpiry / 60)).padStart(2, "0")}:${String(emailExpiry % 60).padStart(2, "0")}`
                          : "OTP expired"}
                      </span>
                    </div>
                    <input
                      id="email-change-otp"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={emailOtp}
                      onChange={(e) => setEmailOtp(e.target.value.replace(/\D/g, ""))}
                      placeholder="Enter 6-digit OTP"
                      className="h-[46px] w-full rounded-lg border border-[#EAE4DC] bg-white px-4 text-sm tracking-[0.25em] text-[#171717] outline-none focus:border-[#F62440]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={emailVerifying || emailExpiry <= 0}
                    className="w-full rounded-lg bg-[#F62440] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#D91D36] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {emailVerifying ? "Verifying..." : "Verify & Update Email"}
                  </button>
                </form>
              )}

              {emailError && (
                <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">
                  {emailError}
                </p>
              )}

              {emailSuccess && (
                <p role="status" className="mt-4 rounded-lg bg-green-50 px-4 py-3 text-sm text-green-700">
                  {emailSuccess}
                </p>
              )}
            </div>
          </section>
          </div>
        </div>
      </main>

      <CustomerFooter />
    </div>
  );
}

function FormField({
  label,
  name,
  value,
  onChange,
  placeholder,
  autoComplete,
}) {
  return (
    <div>
      <label
        htmlFor={name}
        className="mb-2 block text-sm font-semibold tracking-wide text-[#171717]"
      >
        {label}
      </label>

      <input
        id={name}
        name={name}
        type="password"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        autoComplete={autoComplete}
        className="h-[46px] w-full rounded-lg border border-[#EAE4DC] bg-white px-4 text-sm tracking-wide text-[#171717] outline-none transition placeholder:text-[#888888] focus:border-[#F62440] focus:ring-2 focus:ring-[#F62440]/10"
      />
    </div>
  );
}

export default AccountSettingsPage;
