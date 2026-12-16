import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router";
import { useGoogleLogin } from "@react-oauth/google";

import Navbar from "../components/Navbar";
import { useAuth } from "../context/AuthContext";
import {
  checkUsernameAvailability,
  sendEmailOTP,
  googleLoginUser,
} from "../services/authService";
import {
  normalizeWhitespace,
  validateEmailAddress,
  validateHumanName,
  validateUsernameValue,
} from "../utils/validation";

function SignupPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { checkAuth } = useAuth();
  const savedSignup = location.state?.signupData;

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);
  const [serverError, setServerError] = useState("");

  const [formData, setFormData] = useState({
    fullName: savedSignup?.fullName || "",
    username: savedSignup?.username || "",
    email: savedSignup?.email || "",
    password: savedSignup?.password || "",
    confirmPassword: savedSignup?.confirmPassword || "",
  });

  const handleChange = (event) => {
    const { name, value } = event.target;

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));

    setErrors((previous) => ({
      ...previous,
      [name]: "",
    }));

    setServerError("");
  };

  const validateForm = () => {
    const newErrors = {};

    const fullNameError = validateHumanName(formData.fullName, {
      label: "Full name",
      minLength: 2,
      maxLength: 301,
      required: true,
    });
    if (fullNameError) {
      newErrors.fullName = fullNameError;
    }

    const usernameError = validateUsernameValue(formData.username);
    if (usernameError) {
      newErrors.username = usernameError;
    }

    const emailError = validateEmailAddress(formData.email);
    if (emailError) {
      newErrors.email = emailError;
    }

    if (!formData.password) {
      newErrors.password = "Password is required.";
    } else if (formData.password.length < 8) {
      newErrors.password = "Password must be at least 8 characters long.";
    } else if (/^\d+$/.test(formData.password)) {
      newErrors.password = "Password cannot be entirely numeric.";
    }

    if (!formData.confirmPassword) {
      newErrors.confirmPassword = "Please confirm your password.";
    } else if (formData.password !== formData.confirmPassword) {
      newErrors.confirmPassword = "Passwords do not match.";
    }

    return newErrors;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isSubmitting || isGoogleSubmitting) return;

    const validationErrors = validateForm();

    setErrors(validationErrors);
    setServerError("");

    if (Object.keys(validationErrors).length > 0) {
      return;
    }

    try {
      setIsSubmitting(true);

      const email = formData.email.trim().toLowerCase();
      const username = formData.username.trim().toLowerCase();

      const usernameStatus = await checkUsernameAvailability(username);
      if (usernameStatus && usernameStatus.available === false) {
        setErrors((prev) => ({
          ...prev,
          username: "This username is already taken.",
        }));
        return;
      }

      const otpResponse = await sendEmailOTP(email);

      navigate("/verify-email", {
        state: {
          email,
          otpSentAt: Date.now(),
          notice:
            otpResponse?.message ||
            "If this email is eligible, a verification OTP will be sent.",
          signupData: {
            fullName: normalizeWhitespace(formData.fullName),
            username,
            password: formData.password,
            confirmPassword: formData.confirmPassword,
          },
        },
      });
    } catch (error) {
      const responseData = error.response?.data;
      const emailError = responseData?.email;

      if (emailError) {
        setServerError(
          Array.isArray(emailError) ? emailError.join(" ") : String(emailError),
        );
      } else if (responseData?.detail) {
        setServerError(responseData.detail);
      } else if (responseData?.message) {
        setServerError(responseData.message);
      } else {
        setServerError("Unable to send verification OTP. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Google Signup
  const handleGoogleSignup = useGoogleLogin({
    flow: "auth-code",

    onSuccess: async (codeResponse) => {
      try {
        setIsGoogleSubmitting(true);
        setServerError("");

        await googleLoginUser(codeResponse.code);

        const currentUser = await checkAuth();

        if (!currentUser) {
          throw new Error(
            "Google signup succeeded, but user authentication could not be verified. Please try again.",
          );
        }

        navigate("/");
      } catch (error) {
        const responseData = error.response?.data;

        setServerError(
          responseData?.detail ||
            responseData?.message ||
            "Google signup failed. Please try again.",
        );
      } finally {
        setIsGoogleSubmitting(false);
      }
    },

    onError: () => {
      setServerError("Google authentication failed. Please try again.");
    },

    onNonOAuthError: () => {
      setServerError("Google sign-in was interrupted. Please try again.");
    },
  });

  return (
    <>
      <Navbar />

      <main className="flex min-h-[calc(100vh-64px)] justify-center bg-[var(--color-background)] px-4 pt-[66px] pb-10">
        <section className="h-fit w-full max-w-[560px] rounded-[24px] border border-[var(--color-border)] bg-white px-6 py-10 sm:px-[55px] sm:py-[40px]">
          {/* Heading */}
          <div className="mb-[25px] text-center">
            <h1 className="font-heading text-[28px] leading-[1.3] font-bold text-[var(--color-text-primary)] sm:text-[30px]">
              Create your Sneaks account
            </h1>

            <p className="mt-3 text-[15px] text-[var(--color-text-secondary)]">
              Sign up to discover and shop your favorite sneakers.
            </p>
          </div>

          <form onSubmit={handleSubmit} noValidate className="w-full">
            {/* Server Error */}
            {serverError && (
              <p
                role="alert"
                className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600"
              >
                {serverError}
              </p>
            )}

            {/* Full Name */}
            <div className="mb-[19px]">
              <label
                htmlFor="fullName"
                className="mb-[9px] block text-[14px] font-medium"
              >
                Full Name
              </label>

              <input
                id="fullName"
                name="fullName"
                type="text"
                value={formData.fullName}
                onChange={handleChange}
                placeholder="Enter your full name"
                autoComplete="name"
                required
                className="h-[49px] w-full rounded-[8px] border border-[var(--color-border)] px-[15px] text-[14px] outline-none transition-colors placeholder:text-[var(--color-text-secondary)] focus:border-[var(--color-primary)]"
              />

              {errors.fullName && (
                <p className="mt-1 text-xs text-red-600">{errors.fullName}</p>
              )}
            </div>

            {/* Username */}
            <div className="mb-[19px]">
              <label
                htmlFor="username"
                className="mb-[9px] block text-[14px] font-medium"
              >
                Username
              </label>

              <input
                id="username"
                name="username"
                type="text"
                value={formData.username}
                onChange={handleChange}
                placeholder="Choose a username"
                autoComplete="username"
                required
                className="h-[49px] w-full rounded-[8px] border border-[var(--color-border)] px-[15px] text-[14px] outline-none transition-colors placeholder:text-[var(--color-text-secondary)] focus:border-[var(--color-primary)]"
              />

              {errors.username && (
                <p className="mt-1 text-xs text-red-600">{errors.username}</p>
              )}
            </div>

            {/* Email */}
            <div className="mb-[19px]">
              <label
                htmlFor="email"
                className="mb-[9px] block text-[14px] font-medium"
              >
                Email Address
              </label>

              <input
                id="email"
                name="email"
                type="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="Enter your Email Address"
                autoComplete="email"
                required
                className="h-[49px] w-full rounded-[8px] border border-[var(--color-border)] px-[15px] text-[14px] outline-none transition-colors placeholder:text-[var(--color-text-secondary)] focus:border-[var(--color-primary)]"
              />

              {errors.email && (
                <p className="mt-1 text-xs text-red-600">{errors.email}</p>
              )}
            </div>

            {/* Password */}
            <div className="mb-[19px]">
              <label
                htmlFor="password"
                className="mb-[9px] block text-[14px] font-medium"
              >
                Password
              </label>

              <div className="relative">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="Create a password"
                  autoComplete="new-password"
                  required
                  className="h-[49px] w-full rounded-[8px] border border-[var(--color-border)] px-[15px] pr-12 text-[14px] outline-none transition-colors placeholder:text-[var(--color-text-secondary)] focus:border-[var(--color-primary)]"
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

              {errors.password && (
                <p className="mt-1 text-xs text-red-600">{errors.password}</p>
              )}
            </div>

            {/* Confirm Password */}
            <div className="mb-[19px]">
              <label
                htmlFor="confirmPassword"
                className="mb-[9px] block text-[14px] font-medium"
              >
                Confirm password
              </label>

              <div className="relative">
                <input
                  id="confirmPassword"
                  name="confirmPassword"
                  type={showConfirmPassword ? "text" : "password"}
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  placeholder="Confirm your password"
                  autoComplete="new-password"
                  required
                  className="h-[49px] w-full rounded-[8px] border border-[var(--color-border)] px-[15px] pr-12 text-[14px] outline-none transition-colors placeholder:text-[var(--color-text-secondary)] focus:border-[var(--color-primary)]"
                />

                <button
                  type="button"
                  onClick={() =>
                    setShowConfirmPassword((previous) => !previous)
                  }
                  aria-label={
                    showConfirmPassword
                      ? "Hide confirm password"
                      : "Show confirm password"
                  }
                  className="absolute top-1/2 right-4 -translate-y-1/2 text-[var(--color-text-secondary)]"
                >
                  {showConfirmPassword ? (
                    <EyeOff size={19} />
                  ) : (
                    <Eye size={19} />
                  )}
                </button>
              </div>

              {errors.confirmPassword && (
                <p className="mt-1 text-xs text-red-600">
                  {errors.confirmPassword}
                </p>
              )}
            </div>

            {/* Create Account */}
            <button
              type="submit"
              disabled={isSubmitting || isGoogleSubmitting}
              className="h-[49px] w-full rounded-[8px] bg-[var(--color-primary)] text-[14px] font-semibold text-white transition-colors hover:bg-[#df1f38] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? "Sending OTP..." : "Create Account"}
            </button>

            {/* Google Signup */}
            <button
              type="button"
              onClick={() => handleGoogleSignup()}
              disabled={isGoogleSubmitting || isSubmitting}
              className="mt-[12px] flex h-[49px] w-full items-center justify-center gap-[10px] rounded-[8px] border border-[var(--color-border)] bg-white text-[14px] font-medium transition-colors hover:bg-[var(--color-muted)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 48 48"
                aria-hidden="true"
              >
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.73 7.18l7.31 5.67c4.26-3.93 7.46-9.77 7.46-17.32z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59A14.4 14.4 0 0 1 9.5 24c0-1.6.27-3.15.75-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.87.93 7.52 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.9-5.79l-7.31-5.67c-2.03 1.36-4.62 2.16-8.59 2.16-6.26 0-11.57-4.22-13.46-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>

              {isGoogleSubmitting
                ? "Connecting to Google..."
                : "Continue with Google"}
            </button>
          </form>

          {/* Login Link */}
          <div className="mt-[18px] text-center">
            <p className="text-[14px] text-[var(--color-text-secondary)]">
              Already have an account?
            </p>

            <Link
              to="/login"
              className="mt-[4px] inline-block text-[14px] font-medium text-[var(--color-primary)] transition-colors hover:underline"
            >
              Login
            </Link>
          </div>
        </section>
      </main>
    </>
  );
}

export default SignupPage;
