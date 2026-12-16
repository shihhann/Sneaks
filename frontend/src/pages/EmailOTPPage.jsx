import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";

import {
  verifyEmailOTP,
  sendEmailOTP,
  registerUser,
} from "../services/authService";

function EmailOTPPage() {
  const location = useLocation();
  const navigate = useNavigate();

  const email = location.state?.email;
  const signupData = location.state?.signupData;
  const otpSentAt = location.state?.otpSentAt;
  const notice =
    location.state?.notice ||
    "If this email is eligible, a verification OTP will be sent.";

  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [error, setError] = useState("");
  const [timeLeft, setTimeLeft] = useState(60);
  const [otpExpirySeconds, setOtpExpirySeconds] = useState(300);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [isEmailVerified, setIsEmailVerified] = useState(false);

  const inputRefs = useRef([]);
  const expiresAtRef = useRef(null);
  const cooldownUntilRef = useRef(null);

  useEffect(() => {
    if (!email || !signupData) return;
    const storageKey = `sneaks_otp_expiry_${email}`;
    const cooldownKey = `sneaks_otp_cooldown_${email}`;
    const sentKey = `sneaks_otp_sent_at_${email}`;

    const prevSentAt = Number(sessionStorage.getItem(sentKey));
    const isNewSend = Boolean(otpSentAt && otpSentAt !== prevSentAt);

    if (isNewSend) {
      expiresAtRef.current = otpSentAt + 300_000;
      cooldownUntilRef.current = otpSentAt + 60_000;
      sessionStorage.setItem(sentKey, String(otpSentAt));
      sessionStorage.setItem(storageKey, String(expiresAtRef.current));
      sessionStorage.setItem(cooldownKey, String(cooldownUntilRef.current));
    } else {
      const storedExpiry = Number(sessionStorage.getItem(storageKey));
      if (Number.isFinite(storedExpiry) && storedExpiry > Date.now()) {
        expiresAtRef.current = storedExpiry;
      } else {
        expiresAtRef.current = Date.now() + 300_000;
        sessionStorage.setItem(storageKey, String(expiresAtRef.current));
      }

      const storedCooldown = Number(sessionStorage.getItem(cooldownKey));
      if (Number.isFinite(storedCooldown) && storedCooldown > Date.now()) {
        cooldownUntilRef.current = storedCooldown;
      } else {
        cooldownUntilRef.current = Date.now() + 60_000;
        sessionStorage.setItem(cooldownKey, String(cooldownUntilRef.current));
      }
    }

    const updateTimers = () => {
      const now = Date.now();
      setOtpExpirySeconds(Math.max(0, Math.ceil((expiresAtRef.current - now) / 1000)));
      setTimeLeft(Math.max(0, Math.ceil((cooldownUntilRef.current - now) / 1000)));
    };

    updateTimers();
    const timer = setInterval(updateTimers, 1000);
    return () => clearInterval(timer);
  }, [email, signupData, otpSentAt]);

  // Redirect if signup data is unavailable
  if (!email || !signupData) {
    return <Navigate to="/signup" replace />;
  }

  // Extract API error messages
  const getApiError = (error, fallbackMessage) => {
    const data = error.response?.data;

    if (typeof data === "string") {
      return data;
    }

    if (data?.otp) {
      return Array.isArray(data.otp) ? data.otp.join(" ") : String(data.otp);
    }

    if (data?.email) {
      return Array.isArray(data.email)
        ? data.email.join(" ")
        : String(data.email);
    }

    if (data?.detail) {
      return data.detail;
    }

    if (data?.message) {
      return data.message;
    }

    if (data && typeof data === "object") {
      const firstError = Object.values(data).flat()[0];

      if (typeof firstError === "string") {
        return firstError;
      }
    }

    return fallbackMessage;
  };

  // Handle OTP input
  const handleChange = (index, value) => {
    if (isSubmitting || isEmailVerified) return;

    if (otpExpirySeconds <= 0) {
      setError("OTP has expired. Please request a new verification code.");
      return;
    }

    if (!/^\d*$/.test(value)) return;

    const digit = value.slice(-1);

    const updatedOTP = [...otp];
    updatedOTP[index] = digit;

    setOtp(updatedOTP);
    setError("");

    if (digit && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  // Keyboard navigation
  const handleKeyDown = (index, event) => {
    if (event.key === "Backspace" && !otp[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }

    if (event.key === "ArrowLeft" && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }

    if (event.key === "ArrowRight" && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  // Paste OTP
  const handlePaste = (event) => {
    if (isSubmitting || isEmailVerified) return;

    if (otpExpirySeconds <= 0) {
      setError("OTP has expired. Please request a new verification code.");
      return;
    }

    event.preventDefault();

    const pastedValue = event.clipboardData
      .getData("text")
      .replace(/\D/g, "")
      .slice(0, 6);

    if (!pastedValue) return;

    const updatedOTP = ["", "", "", "", "", ""];

    pastedValue.split("").forEach((digit, index) => {
      updatedOTP[index] = digit;
    });

    setOtp(updatedOTP);
    setError("");

    const nextIndex = Math.min(pastedValue.length, 5);
    inputRefs.current[nextIndex]?.focus();
  };

  // Resend OTP API
  const handleResendOTP = async () => {
    if (timeLeft > 0 || isResending || isSubmitting) return;

    try {
      setIsResending(true);
      setError("");

      await sendEmailOTP(email);

      const now = Date.now();
      const newExpiry = now + 300_000;
      const newCooldown = now + 60_000;
      expiresAtRef.current = newExpiry;
      cooldownUntilRef.current = newCooldown;
      sessionStorage.setItem(`sneaks_otp_expiry_${email}`, String(newExpiry));
      sessionStorage.setItem(`sneaks_otp_cooldown_${email}`, String(newCooldown));
      setOtpExpirySeconds(300);
      setOtp(["", "", "", "", "", ""]);
      setTimeLeft(60);

      inputRefs.current[0]?.focus();
    } catch (error) {
      setError(getApiError(error, "Unable to resend OTP. Please try again."));
    } finally {
      setIsResending(false);
    }
  };

  // Verify OTP and register user
  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isSubmitting) return;

    if (!isEmailVerified && otpExpirySeconds <= 0) {
      setError("OTP has expired. Please request a new verification code.");
      return;
    }

    const enteredOTP = otp.join("");

    if (!isEmailVerified && enteredOTP.length !== 6) {
      setError("Please enter the complete 6-digit OTP.");
      return;
    }

    try {
      setIsSubmitting(true);
      setError("");

      // Step 1: Verify Email OTP
      if (!isEmailVerified) {
        await verifyEmailOTP(email, enteredOTP);

        setIsEmailVerified(true);
      }

      // Step 2: Register User
      await registerUser({
        full_name: signupData.fullName,
        username: signupData.username,
        email: email,
        password: signupData.password,
        confirm_password: signupData.confirmPassword,
      });

      // Step 3: Registration successful
      navigate("/login", {
        replace: true,
        state: {
          message: "Registration successful. Please log in.",
        },
      });
    } catch (error) {
      setError(getApiError(error, "Something went wrong. Please try again."));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--color-background)] px-4 py-8">
      <section className="w-full max-w-[560px] rounded-[16px] border border-[var(--color-border)] bg-white px-6 py-10 sm:min-h-[513px] sm:px-[55px] sm:py-[42px]">
        {/* Heading */}
        <div className="text-center">
          <h1 className="font-heading text-[25px] font-bold tracking-[0.3px] text-[var(--color-text-primary)] sm:text-[27px]">
            Verify Your Account
          </h1>

          <p className="mx-auto mt-3 max-w-[420px] text-[14px] tracking-[0.5px] text-[var(--color-text-secondary)]">
            {notice} Enter the 6-digit verification code if you received one.
          </p>

          <p className="mt-2 text-[13px] font-medium text-[var(--color-text-primary)]">
            {email}
          </p>

          <p className="mt-2 text-xs text-[var(--color-text-secondary)]">
            Already registered?{" "}
            <Link to="/login" className="font-semibold text-[var(--color-primary)] hover:underline">
              Sign in
            </Link>{" "}
            or{" "}
            <Link to="/forgot-password" className="font-semibold text-[var(--color-primary)] hover:underline">
              reset your password
            </Link>
            .
          </p>
        </div>

        <form onSubmit={handleSubmit}>
          {/* OTP Inputs */}
          <div className="mt-9 flex justify-center gap-2.5 sm:gap-[14px]">
            {otp.map((digit, index) => (
              <input
                key={index}
                ref={(element) => {
                  inputRefs.current[index] = element;
                }}
                type="text"
                inputMode="numeric"
                autoComplete={index === 0 ? "one-time-code" : "off"}
                maxLength={1}
                value={digit}
                disabled={isSubmitting || isEmailVerified}
                onChange={(event) => handleChange(index, event.target.value)}
                onKeyDown={(event) => handleKeyDown(index, event)}
                onPaste={handlePaste}
                aria-label={`OTP digit ${index + 1}`}
                className="h-[54px] w-[42px] rounded-[8px] border border-[var(--color-border)] text-center text-[20px] font-semibold outline-none transition-colors focus:border-[var(--color-primary)] disabled:bg-gray-100 sm:h-[60px] sm:w-[52px]"
              />
            ))}
          </div>

          {/* OTP Expiry Countdown */}
          <p className="mt-4 text-center text-xs font-medium text-[var(--color-text-secondary)]">
            {otpExpirySeconds > 0 ? (
              <>
                Code expires in{" "}
                <span className="font-semibold tabular-nums text-[var(--color-text-primary)]">
                  {`${String(Math.floor(otpExpirySeconds / 60)).padStart(2, "0")}:${String(otpExpirySeconds % 60).padStart(2, "0")}`}
                </span>
              </>
            ) : (
              <span className="font-semibold text-red-600">
                Verification code expired. Please resend a new OTP.
              </span>
            )}
          </p>

          {/* Error */}
          {error && (
            <p role="alert" className="mt-3 text-center text-xs text-red-600">
              {error}
            </p>
          )}

          {/* Verify Button */}
          <button
            type="submit"
            disabled={isSubmitting || (!isEmailVerified && otpExpirySeconds <= 0)}
            className="mx-auto mt-[33px] flex h-[49px] w-full max-w-[410px] items-center justify-center rounded-[8px] bg-[var(--color-primary)] text-[14px] font-semibold tracking-wide text-white transition-colors hover:bg-[#df1f38] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting
              ? "Please wait..."
              : isEmailVerified
                ? "Complete Registration"
                : "Verify OTP"}
          </button>
        </form>

        {/* Resend OTP */}
        <p className="mt-[27px] text-center text-[13px] tracking-[0.3px] text-[var(--color-text-secondary)]">
          Didn't receive the code?{" "}
          {timeLeft > 0 ? (
            <span>
              Resend OTP in{" "}
              <span className="font-medium tabular-nums">
                {`00:${String(timeLeft).padStart(2, "0")}`}
              </span>
            </span>
          ) : (
            <button
              type="button"
              onClick={handleResendOTP}
              disabled={isResending || isSubmitting}
              className="font-medium text-[var(--color-primary)] hover:underline disabled:opacity-50"
            >
              {isResending ? "Sending..." : "Resend OTP"}
            </button>
          )}
        </p>

        {/* Change Email */}
        <p className="mt-[27px] text-center text-[13px] tracking-[0.3px] text-[var(--color-text-secondary)]">
          Wrong email address?{" "}
          <Link
            to="/signup"
            className="font-medium text-[var(--color-primary)] hover:underline"
          >
            Change it
          </Link>
        </p>

        {/* Back to Signup */}
        <div className="mt-[27px] text-center">
          <Link
            to="/signup"
            state={{ signupData }}
            className="text-[13px] font-semibold text-[var(--color-text-primary)] hover:underline"
          >
            ← Back to Signup
          </Link>
        </div>
      </section>
    </main>
  );
}

export default EmailOTPPage;
