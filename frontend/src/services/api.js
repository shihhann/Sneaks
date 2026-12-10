
import axios from "axios";

const api = axios.create({
  baseURL: "/api/",
  withCredentials: true,
  withXSRFToken: true,
  xsrfCookieName: "csrftoken",
  xsrfHeaderName: "X-CSRFToken",
  headers: {
    "Content-Type": "application/json",
  },
});

// Separate instance for refresh requests
const refreshApi = axios.create({
  baseURL: "/api/",
  withCredentials: true,
  withXSRFToken: true,
  xsrfCookieName: "csrftoken",
  xsrfHeaderName: "X-CSRFToken",
});

// Prevent multiple simultaneous refresh requests
let refreshPromise = null;

// Endpoints that should not trigger automatic refresh
const excludedEndpoints = [
  "auth/token/",
  "auth/token/refresh/",
  "auth/logout/",
  "auth/send-otp/",
  "auth/verify-otp/",
  "auth/register/",
  "auth/google/",
  "auth/csrf/",
];

// Response interceptor
api.interceptors.response.use(
  (response) => response,

  async (error) => {
    const originalRequest = error.config;

    if (!originalRequest || error.response?.status !== 401) {
      return Promise.reject(error);
    }

    const requestURL = originalRequest.url || "";

    const shouldSkipRefresh = excludedEndpoints.some((endpoint) =>
      requestURL.includes(endpoint)
    );

    if (shouldSkipRefresh || originalRequest._retry) {
      return Promise.reject(error);
    }

    originalRequest._retry = true;

    try {
      if (!refreshPromise) {
        refreshPromise = refreshApi
          .post("auth/token/refresh/", {})
          .catch((refreshError) => {
            const status = refreshError.response?.status;

            // Expired or invalid refresh token
            if (status === 401 || status === 403) {
              window.dispatchEvent(
                new Event("auth:session-expired")
              );
            }

            throw refreshError;
          })
          .finally(() => {
            refreshPromise = null;
          });
      }

      await refreshPromise;

      // Retry original request using refreshed HttpOnly cookie
      return api(originalRequest);
    } catch (refreshError) {
      return Promise.reject(refreshError);
    }
  }
);

export default api;
