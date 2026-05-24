from rest_framework.permissions import BasePermission
from rest_framework.response import Response
from rest_framework import status


class Session2FAVerified(BasePermission):
    """
    Allows access only when the bearer session has passed 2FA verification.
    Passes transparently when the user has not enabled 2FA.
    """

    message = {"error": {"code": "2FA_VERIFICATION_REQUIRED", "message": "2FA verification required"}}

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        session = request.auth
        if session is None:
            return False
        if not request.user.totp_enabled:
            return True
        return bool(getattr(session, "two_factor_verified", False))
