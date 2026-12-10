from rest_framework_simplejwt.authentication import JWTAuthentication
from django.middleware.csrf import CsrfViewMiddleware
from rest_framework import exceptions

class CSRFCheck(CsrfViewMiddleware):
    def _reject(self, request, reason):
        return reason
    

class CookieJWTAuthentication(JWTAuthentication):

    def enforce_csrf(self, request):
        check = CSRFCheck(lambda request: None)
        check.process_request(request)

        reason = check.process_view(request, None, (), {})

        if reason:
            raise exceptions.PermissionDenied(
                f"CSRF Failed: {reason}"
            )

    def authenticate(self, request):
        raw_token  = request.COOKIES.get("access_token")

        if raw_token is None:
            return None

        validated_token = self.get_validated_token(raw_token)

        self.enforce_csrf(request)

        return self.get_user(validated_token), validated_token
