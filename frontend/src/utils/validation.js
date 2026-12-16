const HTML_TAG_REGEX = /<[^>]*>/;
const UNICODE_NAME_CHARS_REGEX = /^[\p{L}\p{M}\s\-'.\u2019]+$/u;
const UNICODE_LETTER_REGEX = /\p{L}/u;
const UNICODE_ALNUM_REGEX = /[\p{L}\p{N}]/u;
const INDIA_PIN_REGEX = /^[1-9]\d{5}$/;
const INTL_POSTAL_REGEX = /^[A-Za-z0-9][A-Za-z0-9 -]{1,8}[A-Za-z0-9]$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_REGEX = /^(?!.*__)[A-Za-z][A-Za-z0-9_]*$/;

export function normalizeWhitespace(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

export function validateHumanName(
  value,
  { label = "Name", minLength = 2, maxLength = 150, required = true } = {},
) {
  const cleaned = normalizeWhitespace(value);
  if (!cleaned) {
    return required ? `${label} is required.` : "";
  }
  if (cleaned.includes("<") || cleaned.includes(">")) {
    return `${label} cannot contain HTML or angle brackets.`;
  }
  if (cleaned.length < minLength) {
    return `${label} must be at least ${minLength} characters long.`;
  }
  if (cleaned.length > maxLength) {
    return `${label} must not exceed ${maxLength} characters.`;
  }
  if (!UNICODE_NAME_CHARS_REGEX.test(cleaned) || !UNICODE_LETTER_REGEX.test(cleaned)) {
    return `${label} may only contain letters, spaces, hyphens, apostrophes, and periods.`;
  }
  return "";
}

export function validatePlaceName(
  value,
  { label = "Location", minLength = 2, maxLength = 100 } = {},
) {
  return validateHumanName(value, { label, minLength, maxLength, required: true });
}

export function validatePhoneNumber(value, { required = true } = {}) {
  const raw = String(value ?? "").trim();
  if (!raw) {
    return required ? "Phone number is required." : "";
  }
  if (raw.includes("<") || raw.includes(">")) {
    return "Phone number cannot contain HTML or angle brackets.";
  }
  const compact = raw.replace(/[\s\-()]+/g, "");
  if (compact.startsWith("+")) {
    const digits = compact.slice(1);
    if (!/^\d{8,15}$/.test(digits) || digits.startsWith("0")) {
      return "Enter a valid international phone number (e.g. +919876543210).";
    }
    return "";
  }
  if (!/^\d{7,15}$/.test(compact) || /^0+$/.test(compact)) {
    return "Enter a valid phone number containing 7 to 15 digits.";
  }
  return "";
}

export function formatPhoneDisplay(value) {
  const raw = String(value ?? "").trim();
  return raw;
}

export function validatePostalCode(value, country = "India") {
  const cleaned = normalizeWhitespace(value);
  if (!cleaned) {
    return "Postal code is required.";
  }
  if (cleaned.includes("<") || cleaned.includes(">")) {
    return "Postal code cannot contain HTML or angle brackets.";
  }
  const normalizedCountry = (country || "India").trim().toLowerCase();
  if (normalizedCountry === "india" || normalizedCountry === "in") {
    if (!INDIA_PIN_REGEX.test(cleaned)) {
      return "Enter a valid 6-digit Indian PIN code starting with 1-9.";
    }
    return "";
  }
  if (!INTL_POSTAL_REGEX.test(cleaned) || !/[A-Za-z0-9]/.test(cleaned)) {
    return "Enter a valid postal code (3 to 10 letters or numbers).";
  }
  return "";
}

export function validateAddressLine(
  value,
  { label = "Address line", minLength = 3, maxLength = 255, required = true } = {},
) {
  const cleaned = normalizeWhitespace(value);
  if (!cleaned) {
    return required ? `${label} is required.` : "";
  }
  if (HTML_TAG_REGEX.test(cleaned)) {
    return `${label} cannot contain HTML tags.`;
  }
  if (cleaned.length < minLength) {
    return `${label} must be at least ${minLength} characters long.`;
  }
  if (cleaned.length > maxLength) {
    return `${label} must not exceed ${maxLength} characters.`;
  }
  if (!UNICODE_ALNUM_REGEX.test(cleaned)) {
    return `${label} must contain letters or numbers.`;
  }
  return "";
}

export function validateEmailAddress(value) {
  const cleaned = String(value ?? "").trim();
  if (!cleaned) {
    return "Email address is required.";
  }
  if (!EMAIL_REGEX.test(cleaned)) {
    return "Please enter a valid email address.";
  }
  return "";
}

export function validateUsernameValue(value) {
  const cleaned = String(value ?? "").trim();
  if (!cleaned) {
    return "Username is required.";
  }
  if (cleaned.length < 3 || cleaned.length > 30) {
    return "Username must be between 3 and 30 characters.";
  }
  if (!USERNAME_REGEX.test(cleaned)) {
    return "Username must start with a letter and contain only letters, numbers, and single underscores.";
  }
  return "";
}
