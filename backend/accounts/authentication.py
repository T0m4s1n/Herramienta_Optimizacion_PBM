from django.utils import timezone
from rest_framework import authentication
from rest_framework.exceptions import AuthenticationFailed

from .models import Session


class BearerSessionAuthentication(authentication.BaseAuthentication):
    def authenticate(self, request):
        auth = request.headers.get("Authorization")
        if not auth:
            return None
        if not auth.lower().startswith("bearer "):
            return None

        token = auth.split(" ", 1)[1].strip()
        if not token:
            return None

        try:
            session = Session.objects.select_related("user").get(token=token)
        except Session.DoesNotExist:
            raise AuthenticationFailed(detail="UNAUTHORIZED")

        if session.expires_at <= timezone.now():
            session.delete()
            raise AuthenticationFailed(detail="UNAUTHORIZED")

        return (session.user, session)

    def authenticate_header(self, request):
        return "Bearer"

