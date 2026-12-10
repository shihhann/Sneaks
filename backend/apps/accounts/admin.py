from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from .models import User

# Register your models here.

@admin.register(User)
class CustomUserAdmin(UserAdmin):
    list_display = (
        "username",
        "email",
        "phone_number",
        "role",
        "is_active",
        "date_joined",
    )

    list_filter = ("role", "is_active", "email_verified", "phone_verified")

    search_fields = ("username", "email", "phone_number")

    ordering = ("-date_joined",)