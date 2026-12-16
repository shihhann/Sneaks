import re
import unicodedata

from django.core.exceptions import ValidationError as DjangoValidationError


HTML_TAG_PATTERN = re.compile(r"<[^>]*>")
CONTROL_CHAR_PATTERN = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
INDIA_PIN_PATTERN = re.compile(r"^[1-9]\d{5}$")
INTL_POSTAL_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 \-]{1,8}[A-Za-z0-9]$")


def reject_html_and_control_chars(value, *, field_label="This field", allow_angle_brackets=False):
    if CONTROL_CHAR_PATTERN.search(value):
        raise DjangoValidationError(f"{field_label} contains invalid control characters.")

    if allow_angle_brackets:
        if HTML_TAG_PATTERN.search(value):
            raise DjangoValidationError(f"{field_label} cannot contain HTML tags.")
    else:
        if "<" in value or ">" in value:
            raise DjangoValidationError(f"{field_label} cannot contain HTML or angle brackets.")


def validate_human_name(
    value,
    *,
    field_label="Name",
    min_length=2,
    max_length=150,
    allow_blank=False,
):
    cleaned = " ".join(str(value or "").strip().split())
    if not cleaned:
        if allow_blank:
            return ""
        raise DjangoValidationError(f"{field_label} is required.")

    reject_html_and_control_chars(cleaned, field_label=field_label)

    if len(cleaned) < min_length:
        raise DjangoValidationError(
            f"{field_label} must be at least {min_length} characters long."
        )
    if len(cleaned) > max_length:
        raise DjangoValidationError(
            f"{field_label} must not exceed {max_length} characters."
        )

    has_letter = False
    for ch in cleaned:
        if ch in {" ", "-", "'", "\u2019", "."}:
            continue
        category = unicodedata.category(ch)
        if category.startswith("L"):
            has_letter = True
            continue
        if category.startswith("M"):
            continue
        raise DjangoValidationError(
            f"{field_label} may only contain letters, spaces, hyphens, apostrophes, and periods."
        )

    if not has_letter:
        raise DjangoValidationError(f"{field_label} must contain letters.")

    return cleaned


def validate_place_name(value, *, field_label="Location", min_length=2, max_length=100):
    return validate_human_name(
        value,
        field_label=field_label,
        min_length=min_length,
        max_length=max_length,
        allow_blank=False,
    )


def validate_phone_number(value, *, required=True):
    raw = str(value or "").strip()
    if not raw:
        if not required:
            return None
        raise DjangoValidationError("Phone number is required.")

    reject_html_and_control_chars(raw, field_label="Phone number")

    compact = re.sub(r"[\s\-()]+", "", raw)
    if compact.startswith("+"):
        digits = compact[1:]
        if not digits.isdigit() or not (8 <= len(digits) <= 15) or digits.startswith("0"):
            raise DjangoValidationError(
                "Enter a valid international phone number (e.g. +919876543210)."
            )
    else:
        digits = compact
        if not digits.isdigit() or not (7 <= len(digits) <= 15) or set(digits) == {"0"}:
            raise DjangoValidationError(
                "Enter a valid phone number containing 7 to 15 digits."
            )

    return compact


def validate_postal_code(value, *, country="India"):
    cleaned = " ".join(str(value or "").strip().split())
    if not cleaned:
        raise DjangoValidationError("Postal code is required.")

    reject_html_and_control_chars(cleaned, field_label="Postal code")

    normalized_country = (country or "India").strip().lower()
    if normalized_country in {"india", "in"}:
        if not INDIA_PIN_PATTERN.match(cleaned):
            raise DjangoValidationError(
                "Enter a valid 6-digit Indian PIN code starting with 1-9."
            )
        return cleaned

    if not INTL_POSTAL_PATTERN.match(cleaned) or not any(ch.isdigit() or ch.isalpha() for ch in cleaned):
        raise DjangoValidationError(
            "Enter a valid postal code (3 to 10 letters or numbers)."
        )

    return cleaned


def validate_address_line(
    value,
    *,
    field_label="Address line",
    min_length=3,
    max_length=255,
    required=True,
):
    cleaned = " ".join(str(value or "").strip().split())
    if not cleaned:
        if not required:
            return ""
        raise DjangoValidationError(f"{field_label} is required.")

    reject_html_and_control_chars(cleaned, field_label=field_label, allow_angle_brackets=True)

    if len(cleaned) < min_length:
        raise DjangoValidationError(
            f"{field_label} must be at least {min_length} characters long."
        )
    if len(cleaned) > max_length:
        raise DjangoValidationError(
            f"{field_label} must not exceed {max_length} characters."
        )

    if not any(unicodedata.category(ch).startswith(("L", "N")) for ch in cleaned):
        raise DjangoValidationError(f"{field_label} must contain letters or numbers.")

    return cleaned
