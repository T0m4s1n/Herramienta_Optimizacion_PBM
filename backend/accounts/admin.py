from django.contrib import admin

from .models import PasswordResetToken, Preferences, Session, User


@admin.register(User)
class CustomUserAdmin(admin.ModelAdmin):
    ordering = ("email",)
    list_display = ("email", "name", "is_staff", "is_active", "created_at")
    search_fields = ("email", "name")
    readonly_fields = ("created_at", "updated_at")


admin.site.register(Preferences)
admin.site.register(Session)
admin.site.register(PasswordResetToken)

