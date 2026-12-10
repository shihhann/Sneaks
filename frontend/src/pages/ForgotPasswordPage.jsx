import { useState } from "react";
import { Link } from "react-router";
import { forgotPassword } from "../services/authService";

function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isSubmitting) return;

    setError("");
    setSuccess("");

    if (!email.trim()) {
      setError("Email address is required.");
      return;
    }

    try {
      setIsSubmitting(true);

      const response = await forgotPassword(email.trim().toLowerCase());

      setSuccess(response.message);
    } catch (error) {
      const responseData = error.response?.data;

      setError(
        responseData?.email?.[0] ||
          responseData?.detail ||
          "Unable to process your request. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--color-background)] px-4 py-10">
      <section className="flex min-h-[600px] w-full max-w-[600px] flex-col justify-center rounded-[24px] border border-[var(--color-border)] bg-white px-6 py-12 sm:px-[60px]">
        <div className="mb-10 text-center">
          <h1 className="font-heading text-[28px] font-bold text-[var(--color-text-primary)]">
            Forgot Password
          </h1>

          <p className="mt-5 text-[15px] text-[var(--color-text-primary)]">
            No worries! Enter your email address and we'll send you a reset
            link.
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

          {success && (
            <p
              role="status"
              className="mb-4 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700"
            >
              {success}
            </p>
          )}

          <div className="mb-[30px]">
            <label
              htmlFor="email"
              className="mb-[9px] block text-[14px] font-medium"
            >
              Email Address
            </label>

            <input
              id="email"
              type="email"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                setError("");
                setSuccess("");
              }}
              placeholder="Enter your Email Address"
              autoComplete="email"
              required
              className="h-[52px] w-full rounded-[8px] border border-[var(--color-border)] px-[15px] text-[14px] outline-none transition-colors placeholder:text-[var(--color-text-secondary)] focus:border-[var(--color-primary)]"
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="h-[52px] w-full rounded-[8px] bg-[var(--color-primary)] text-[15px] font-semibold text-white transition-colors hover:bg-[#df1f38] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? "Sending..." : "Send Reset Link"}
          </button>

          <Link
            to="/login"
            className="mt-[38px] flex h-[52px] w-full items-center justify-center gap-2 rounded-[8px] bg-[var(--color-primary)] text-[15px] font-semibold text-white transition-colors hover:bg-[#df1f38]"
          >
            <span aria-hidden="true">←</span>
            Back to Login
          </Link>
        </form>
      </section>
    </main>
  );
}

export default ForgotPasswordPage;
