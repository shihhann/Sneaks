import logging
import secrets

from django.contrib.auth.hashers import make_password, check_password
from django.core.exceptions import ValidationError
from django.utils import timezone
from datetime import timedelta
from django.core.mail import send_mail
from django.conf import settings
from django.db import transaction

import json
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

from google.oauth2 import id_token
from google.auth.transport import requests

from .models import EmailOTP, User

logger = logging.getLogger(__name__)

OTP_EXPIRY_MINUTES = 5
OTP_RESEND_COOLDOWN_SECONDS = 60
OTP_MAX_ATTEMPTS = 5
REGISTRATION_WINDOW_MINUTES = 10

def generate_otp():
    return str(secrets.randbelow(900000) + 100000)

def create_email_otp(email):
    email = email.strip().lower()
    now = timezone.now()

    with transaction.atomic():

        latest_otp = (
            EmailOTP.objects.select_for_update()
            .filter(email=email)
            .order_by("-created_at")
            .first()
        )

        if latest_otp:
            cooldown_end = latest_otp.created_at + timedelta(
                seconds=OTP_RESEND_COOLDOWN_SECONDS
            )

            if now < cooldown_end:
                raise ValidationError(
                    "Please wait before requesting another OTP."
                )

            # Invalidate previous OTP
            latest_otp.expires_at = now
            latest_otp.is_verified = False
            latest_otp.is_used = True

            latest_otp.save(
                update_fields=[
                    "expires_at",
                    "is_verified",
                    "is_used",
                ]
            )

        otp = generate_otp()

        EmailOTP.objects.create(
            email=email,
            otp_hash=make_password(otp),
            expires_at=now + timedelta(minutes=OTP_EXPIRY_MINUTES),
            attempts=0,
            is_verified=False,
            is_used=False,
        )

    return otp

def verify_email_otp(email, otp):
    email = email.strip().lower()
    now = timezone.now()
    error_message = None

    with transaction.atomic():
        otp_record = (
            EmailOTP.objects.select_for_update()
            .filter(email=email)
            .order_by("-created_at")
            .first()
        )

        if not otp_record:
            error_message = "OTP not found."

        elif otp_record.is_used:
            error_message = "OTP has already been used."

        elif otp_record.is_verified:
            error_message = "OTP has already been verified."

        elif now >= otp_record.expires_at:
            error_message = "OTP has expired."

        elif otp_record.attempts >= OTP_MAX_ATTEMPTS:
            error_message = "Maximum OTP attempts exceeded."

        else:
            otp_record.attempts += 1

            if not check_password(otp, otp_record.otp_hash):
                error_message = "Invalid OTP."
                otp_record.save(update_fields=["attempts"])
            else:
                otp_record.is_verified = True
                otp_record.verified_at = now

                otp_record.save(
                    update_fields=[
                        "attempts",
                        "is_verified",
                        "verified_at",
                    ]
                )

    if error_message:
        raise ValidationError(error_message)

    return True


def send_otp_email(email, otp):
    subject = "Sneaks - Email Verification OTP"

    message = f"""
Hello,

Your Sneaks email verification OTP is:

{otp}

This OTP is valid for 5 minutes.

Please do not share this OTP with anyone.

Thank you,
Sneaks Team
"""
    send_mail(
        subject=subject,
        message=message,
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[email],
        fail_silently=False,
    )



def request_email_otp(email):
    email = email.strip().lower()

    if not User.objects.filter(email__iexact=email).exists():
        with transaction.atomic():
            otp = create_email_otp(email)

            try:
                send_otp_email(email, otp)
            except Exception as error:
                raise ValidationError(
                    "Unable to send OTP email. Please try again."
                ) from error

    return {
        "message": "If this email is eligible, a verification OTP has been sent."
    }


def is_email_verified_for_registration(email):
    email = email.strip().lower()
    now = timezone.now()

    otp_record = EmailOTP.objects.filter(
        email = email, 
        is_verified = True,
        is_used = False
    ).order_by("-created_at").first()

    if not otp_record or not otp_record.verified_at:
        return False

    registration_expires_at = (
        otp_record.verified_at + timedelta(minutes=REGISTRATION_WINDOW_MINUTES)
    )

    return now < registration_expires_at


#Google auth
def verify_google_id_token(token):
    try:
        id_info = id_token.verify_oauth2_token(
            token,
            requests.Request(),
            settings.GOOGLE_CLIENT_ID,
        )

    except ValueError:
        raise ValidationError("Invalid Google ID Token")

    email = id_info.get("email")

    if not email:
        raise ValidationError("Google account email is missing.")

    if not id_info.get("email_verified"):
        raise ValidationError("Google email is not verified")

    return id_info



def exchange_google_authorization_code(code):
    token_url = "https://oauth2.googleapis.com/token"
    payload = {
        "code": code,
        "client_id": settings.GOOGLE_CLIENT_ID,
        "client_secret": settings.GOOGLE_CLIENT_SECRET,
        "redirect_uri": settings.GOOGLE_OAUTH_REDIRECT_URI,
        "grant_type": "authorization_code",
    }

    request = Request(
        token_url,
        data=urlencode(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/x-www-form-urlencoded",
            "Accept": "application/json",
        },
        method="POST",
    )

    try:
        with urlopen(request, timeout=10) as response:
            token_data = json.loads(response.read().decode("utf-8"))

    
    except HTTPError as error:
        try:
            google_response = json.loads(error.read().decode("utf-8"))
            google_error = google_response.get("error", "unknown")
            google_description = google_response.get(
                "error_description", "No description"
            )
        except (json.JSONDecodeError, UnicodeDecodeError):
            google_error = "unreadable_response"
            google_description = "Google returned an unreadable error response."

        logger.warning(
            "Google token exchange failed: HTTP %s, error=%s, description=%s",
            error.code,
            google_error,
            google_description,
        )

        raise ValidationError(
            "Google authorization code exchange failed."
        ) from error


    except (URLError, TimeoutError) as error:
        raise ValidationError(
            "Unable to connect to Google authentication service."
        ) from error

    except (json.JSONDecodeError, UnicodeDecodeError) as error:
        raise ValidationError(
            "Invalid response from Google authentication service."
        ) from error

    google_id_token = token_data.get("id_token")

    if not google_id_token:
        raise ValidationError(
            "Google ID token was not returned."
        )
    return verify_google_id_token(google_id_token)
