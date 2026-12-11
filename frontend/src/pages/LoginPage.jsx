import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { useGoogleLogin } from "@react-oauth/google";
import { useLocation, useNavigate } from "react-router";

import Navbar from "../components/Navbar";
import { loginUser, googleLoginUser } from "../services/authService";
import { useAuth } from "../context/AuthContext";

function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { checkAuth } = useAuth();

  const [showPassword, setShowPassword] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState({});
  const [loginError, setLoginError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  const requestedPath = location.state?.from;

  const redirectTo = (currentUser) => {
    if (currentUser?.role === "admin") {
      return "/admin/dashboard";
    }

    return requestedPath?.pathname
      ? `${requestedPath.pathname}${requestedPath.search || ""}${requestedPath.hash || ""}`
      : "/";
  };

  const getErrorMessage = (error) => {
    const data = error.response?.data;

    if (typeof data?.detail === "string") return data.detail;

    if (Array.isArray(data?.non_field_errors)) {
      return data.non_field_errors[0];
    }

    if (data && typeof data === "object") {
      for (const value of Object.values(data)) {
        if (typeof value === "string") return value;

        if (Array.isArray(value) && typeof value[0] === "string") {
          return value[0];
        }
      }
    }

    return error.message || "Something went wrong. Please try again.";
  };

  // Username and Password Login
  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isLoading || isGoogleLoading) return;

    const newErrors = {};

    if (!username.trim()) {
      newErrors.username = "Username is required";
    }

    if (!password) {
      newErrors.password = "Password is required";
    }

    setErrors(newErrors);
    setLoginError("");

    if (Object.keys(newErrors).length > 0) return;

    try {
      setIsLoading(true);

      await loginUser({
        username: username.trim(),
        password,
      });

      const currentUser = await checkAuth();

      if (!currentUser) {
        throw new Error(
          "Login succeeded, but user authentication could not be verified. Please try again.",
        );
      }

      navigate(redirectTo(currentUser), { replace: true });
    } catch (error) {
      setLoginError(getErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  };

  // Google Login
  const googleLogin = useGoogleLogin({
    flow: "auth-code",

    onSuccess: async (codeResponse) => {
      try {
        if (!codeResponse.code) {
          throw new Error("Google authorization code was not received.");
        }

        await googleLoginUser(codeResponse.code);

        const currentUser = await checkAuth();

        if (!currentUser) {
          throw new Error(
            "Google login succeeded, but user authentication could not be verified. Please try again.",
          );
        }

        navigate(redirectTo(currentUser), { replace: true });
      } catch (error) {
        setLoginError(getErrorMessage(error));
      } finally {
        setIsGoogleLoading(false);
      }
    },

    onError: () => {
      setLoginError("Google Sign-In failed. Please try again.");
      setIsGoogleLoading(false);
    },

    onNonOAuthError: () => {
      setLoginError("Google Sign-In popup was closed or could not be opened.");
      setIsGoogleLoading(false);
    },
  });

  const handleGoogleLogin = () => {
    if (isLoading || isGoogleLoading) return;

    setLoginError("");
    setIsGoogleLoading(true);

    googleLogin();
  };

  return (
    <>
      <Navbar />

      <main className="flex min-h-[calc(100vh-64px)] justify-center bg-[var(--color-background)] px-4 pt-20 pb-10">
        <section className="flex min-h-[680px] w-full max-w-[600px] flex-col rounded-[24px] border border-[var(--color-border)] bg-white px-6 py-10 sm:px-[59px] sm:py-[52px]">
          {/* Heading */}
          <div className="mb-[43px] text-center">
            <h1 className="font-heading text-[32px] leading-[1.3] font-bold text-[var(--color-text-primary)]">
              Login to Sneaks
            </h1>

            <p className="mt-3 text-[16px] text-[var(--color-text-secondary)]">
              Welcome back! Please login to your account.
            </p>
          </div>

          {/* Login Form */}
          <form onSubmit={handleSubmit} noValidate className="w-full">
            {/* Username */}
            <div className="mb-[21px]">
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
                value={username}
                onChange={(event) => {
                  setUsername(event.target.value);
                  setErrors((previous) => ({
                    ...previous,
                    username: "",
                  }));
                  setLoginError("");
                }}
                placeholder="Enter your username"
                autoComplete="username"
                disabled={isLoading || isGoogleLoading}
                aria-invalid={Boolean(errors.username)}
                aria-describedby={
                  errors.username ? "username-error" : undefined
                }
                className={`h-[52px] w-full rounded-[8px] border px-[15px] text-[14px] outline-none transition-colors placeholder:text-[var(--color-text-secondary)] focus:border-[var(--color-primary)] ${
                  errors.username
                    ? "border-red-500"
                    : "border-[var(--color-border)]"
                }`}
              />

              {errors.username && (
                <p id="username-error" className="mt-1 text-xs text-red-500">
                  {errors.username}
                </p>
              )}
            </div>

            {/* Password */}
            <div className="mb-[21px]">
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
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setErrors((previous) => ({
                      ...previous,
                      password: "",
                    }));
                    setLoginError("");
                  }}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  disabled={isLoading || isGoogleLoading}
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={
                    errors.password ? "password-error" : undefined
                  }
                  className={`h-[52px] w-full rounded-[8px] border px-[15px] pr-12 text-[14px] outline-none transition-colors placeholder:text-[var(--color-text-secondary)] focus:border-[var(--color-primary)] ${
                    errors.password
                      ? "border-red-500"
                      : "border-[var(--color-border)]"
                  }`}
                />

                <button
                  type="button"
                  onClick={() => setShowPassword((previous) => !previous)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="absolute top-1/2 right-4 -translate-y-1/2 text-[var(--color-text-secondary)] transition-colors hover:text-[var(--color-text-primary)]"
                >
                  {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>

              {errors.password && (
                <p id="password-error" className="mt-1 text-xs text-red-500">
                  {errors.password}
                </p>
              )}
            </div>

            {/* Remember Me & Forgot Password */}
            <div className="mb-[28px] flex items-center justify-between gap-3">
              <label className="flex cursor-pointer items-center gap-[8px] text-[14px] text-[var(--color-text-secondary)]">
                <input
                  type="checkbox"
                  name="rememberMe"
                  disabled={isLoading || isGoogleLoading}
                  className="size-[16px] cursor-pointer accent-[var(--color-primary)]"
                />
                Remember me
              </label>

              <a
                href="/forgot-password"
                className="text-[14px] font-medium text-[var(--color-primary)] transition-colors hover:underline"
              >
                Forgot Password?
              </a>
            </div>

            {/* Backend Error */}
            {loginError && (
              <p
                role="alert"
                aria-live="polite"
                className="mb-4 rounded-[8px] bg-red-50 px-3 py-3 text-center text-[13px] text-red-600"
              >
                {loginError}
              </p>
            )}

            {/* Login Button */}
            <button
              type="submit"
              disabled={isLoading || isGoogleLoading}
              className="h-[52px] w-full rounded-[8px] bg-[var(--color-primary)] text-[14px] font-semibold text-white transition-colors hover:bg-[#df1f38] active:scale-[0.99] disabled:opacity-60"
            >
              {isLoading ? "Logging in..." : "Login"}
            </button>

            {/* Google Login */}
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={isLoading || isGoogleLoading}
              className="mt-[18px] flex h-[52px] w-full items-center justify-center gap-[10px] rounded-[8px] border border-[var(--color-border)] bg-white text-[14px] font-medium transition-colors hover:bg-[var(--color-muted)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <svg
                width="20"
                height="20"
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

              {isGoogleLoading ? "Signing in..." : "Continue with Google"}
            </button>
          </form>

          {/* Signup */}
          <div className="mt-[39px] text-center">
            <p className="text-[14px] text-[var(--color-text-secondary)]">
              Don't have an account?
            </p>

            <a
              href="/signup"
              className="mt-[6px] inline-block text-[14px] font-medium text-[var(--color-primary)] transition-colors hover:underline"
            >
              Sign up
            </a>
          </div>
        </section>
      </main>
    </>
  );
}

export default LoginPage;
