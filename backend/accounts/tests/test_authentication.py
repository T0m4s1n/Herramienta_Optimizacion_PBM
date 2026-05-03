"""Tests for BearerSessionAuthentication."""

from datetime import timedelta

from django.test import RequestFactory, TestCase
from django.utils import timezone
from rest_framework.exceptions import AuthenticationFailed

from accounts.authentication import BearerSessionAuthentication
from accounts.models import Session, User


class BearerSessionAuthenticationTestCase(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(email="auth@example.com", password="Password123!", name="U")
        self.authn = BearerSessionAuthentication()
        self.factory = RequestFactory()

    def test_no_authorization_returns_none(self):
        request = self.factory.get("/api/x")
        self.assertIsNone(self.authn.authenticate(request))

    def test_non_bearer_prefix_returns_none(self):
        request = self.factory.get("/api/x", HTTP_AUTHORIZATION="Token abc")
        self.assertIsNone(self.authn.authenticate(request))

    def test_bearer_empty_token_returns_none(self):
        request = self.factory.get("/api/x", HTTP_AUTHORIZATION="Bearer ")
        self.assertIsNone(self.authn.authenticate(request))

    def test_invalid_session_raises(self):
        request = self.factory.get("/api/x", HTTP_AUTHORIZATION="Bearer not-a-token")
        with self.assertRaises(AuthenticationFailed):
            self.authn.authenticate(request)

    def test_expired_session_deleted_and_raises(self):
        token = "tok-expired"
        Session.objects.create(
            token=token,
            user=self.user,
            expires_at=timezone.now() - timedelta(minutes=1),
        )
        request = self.factory.get("/api/x", HTTP_AUTHORIZATION=f"Bearer {token}")
        with self.assertRaises(AuthenticationFailed):
            self.authn.authenticate(request)
        self.assertFalse(Session.objects.filter(token=token).exists())

    def test_valid_session_returns_user_and_session(self):
        token = "tok-valid"
        session = Session.objects.create(
            token=token,
            user=self.user,
            expires_at=timezone.now() + timedelta(days=1),
        )
        request = self.factory.get("/api/x", HTTP_AUTHORIZATION=f"Bearer {token}")
        pair = self.authn.authenticate(request)
        self.assertIsNotNone(pair)
        user, auth_session = pair
        self.assertEqual(user.id, self.user.id)
        self.assertEqual(auth_session.id, session.id)

    def test_authenticate_header(self):
        request = self.factory.get("/api/x")
        self.assertEqual(self.authn.authenticate_header(request), "Bearer")
