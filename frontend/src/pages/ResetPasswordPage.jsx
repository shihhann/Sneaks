import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Eye, EyeOff } from "lucide-react";
import { resetPassword } from "../services/authService";

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const uid = searchParams.get("uid");
  const token = searchParams.get("token");

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isSubmitting) return;

    setError("");

    if (!uid || !token) {
      setError("Invalid password reset link. Please request a new link.");
      return;
    }

    if (!newPassword || !confirmPassword) {
      setError("Please fill in both password fields.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    try {
      setIsSubmitting(true);

      await resetPassword(uid, token, newPassword, confirmPassword);

      navigate("/login", {
        replace: true,
        state: {
          message:
            "Password reset successful. Please login with your new password.",
        },
      });
    } catch (error) {
      const responseData = error.response?.data;

      const passwordError = responseData?.new_password;
      const confirmError = responseData?.confirm_password;

      setError(
        (Array.isArray(passwordError) && passwordError.join(" ")) ||
          (Array.isArray(confirmError) && confirmError.join(" ")) ||
          responseData?.detail ||
          "Unable to reset password. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--color-background)] px-4 py-10">
      <section className="flex min-h-[600px] w-full max-w-[600px] flex-col justify-center rounded-[24px] border border-[var(--color-border)] bg-white px-6 py-12 sm:px-[60px]">
        {/* Heading */}
        <div className="mb-10 text-center">
          <h1 className="font-heading text-[28px] font-bold text-[var(--color-text-primary)]">
            Reset Password
          </h1>

          <p className="mt-5 text-[15px] text-[var(--color-text-primary)]">
            Create a new password for your account.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          {error && (
            <p
              role="alert"
              className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600"
            >
              {error}
            </p>
          )}

          {/* New Password */}
          <div className="mb-[22px]">
            <label
              htmlFor="newPassword"
              className="mb-[9px] block text-[14px] font-medium"
            >
              New Password
            </label>

            <div className="relative">
              <input
                id="newPassword"
                type={showPassword ? "text" : "password"}
                value={newPassword}
                onChange={(event) => {
                  setNewPassword(event.target.value);
                  setError("");
                }}
                placeholder="Enter new password"
                autoComplete="new-password"
                required
                className="h-[52px] w-full rounded-[8px] border border-[var(--color-border)] px-[15px] pr-12 text-[14px] outline-none transition-colors placeholder:text-[var(--color-text-secondary)] focus:border-[var(--color-primary)]"
              />

              <button
                type="button"
                onClick={() => setShowPassword((previous) => !previous)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute top-1/2 right-4 -translate-y-1/2 text-[var(--color-text-secondary)]"
              >
                {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
              </button>
            </div>
          </div>

          {/* Confirm Password */}
          <div className="mb-[30px]">
            <label
              htmlFor="confirmPassword"
              className="mb-[9px] block text-[14px] font-medium"
            >
              Confirm Password
            </label>

            <div className="relative">
              <input
                id="confirmPassword"
                type={showConfirmPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(event) => {
                  setConfirmPassword(event.target.value);
                  setError("");
                }}
                placeholder="Confirm new password"
                autoComplete="new-password"
                required
                className="h-[52px] w-full rounded-[8px] border border-[var(--color-border)] px-[15px] pr-12 text-[14px] outline-none transition-colors placeholder:text-[var(--color-text-secondary)] focus:border-[var(--color-primary)]"
              />

              <button
                type="button"
                onClick={() => setShowConfirmPassword((previous) => !previous)}
                aria-label={
                  showConfirmPassword
                    ? "Hide confirm password"
                    : "Show confirm password"
                }
                className="absolute top-1/2 right-4 -translate-y-1/2 text-[var(--color-text-secondary)]"
              >
                {showConfirmPassword ? <EyeOff size={19} /> : <Eye size={19} />}
              </button>
            </div>
          </div>

          {/* Submit */}
          <button
            type="submit"
            disabled={isSubmitting}
            className="h-[52px] w-full rounded-[8px] bg-[var(--color-primary)] text-[15px] font-semibold text-white transition-colors hover:bg-[#df1f38] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? "Resetting Password..." : "Reset Password"}
          </button>

          <Link
            to="/login"
            className="mt-[22px] flex items-center justify-center text-[14px] font-medium text-[var(--color-primary)] hover:underline"
          >
            Back to Login
          </Link>
        </form>
      </section>
    </main>
  );
}

export default ResetPasswordPage;
