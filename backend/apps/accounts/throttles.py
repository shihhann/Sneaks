from django.conf import settings
from rest_framework.throttling import ScopedRateThrottle


class EndpointScopedRateThrottle(ScopedRateThrottle):

    user_scoped_views = {"auth_change_password", "coupon_validate"}

    def get_ident(self, request):
        if getattr(settings, "TRUST_PROXY_IP_HEADERS", False):
            xff = request.META.get("HTTP_X_FORWARDED_FOR")
            if xff:
                return xff.split(",")[-1].strip()
        return request.META.get("REMOTE_ADDR")

    def get_cache_key(self, request, view):
        if (
            self.scope in self.user_scoped_views
            and request.user
            and request.user.is_authenticated
        ):
            ident = f"user:{request.user.pk}"
        else:
            ident = f"ip:{self.get_ident(request) or 'unknown'}"

        return self.cache_format % {
            "scope": self.scope,
            "ident": ident,
        }
