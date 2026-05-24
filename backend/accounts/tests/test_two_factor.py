from datetime import timedelta
from unittest.mock import patch

import pyotp
from django.test import TestCase
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from accounts.models import Session, TwoFactorPendingChallenge, User, UserBackupCode
from accounts.totp import generate_backup_codes, generate_totp_secret, sha256_hex, verify_totp
from accounts.views import SocialIdentity


def make_user(email="totp@example.com", password="Password123!"):
    user = User.objects.create_user(email=email, password=password, name="TOTP User")
    return user


def auth_client(token: str) -> APIClient:
    c = APIClient()
    c.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
    return c


def login_api(client=None, email="totp@example.com", password="Password123!"):
    c = client or APIClient()
    return c.post("/api/auth/login", {"email": email, "password": password}, format="json")


class TotpServiceTestCase(TestCase):
    def test_verify_totp_correct(self):
        secret = generate_totp_secret()
        code = pyotp.TOTP(secret).now()
        self.assertTrue(verify_totp(secret=secret, code=code))

    def test_verify_totp_wrong(self):
        secret = generate_totp_secret()
        self.assertFalse(verify_totp(secret=secret, code="000000"))

    def test_verify_totp_strips_spaces(self):
        secret = generate_totp_secret()
        code = pyotp.TOTP(secret).now()
        self.assertTrue(verify_totp(secret=secret, code=f"{code[:3]} {code[3:]}"))

    def test_generate_backup_codes_count(self):
        user = make_user()
        codes = generate_backup_codes(user)
        self.assertEqual(len(codes), 8)
        self.assertEqual(user.backup_codes.count(), 8)

    def test_generate_backup_codes_clears_old(self):
        user = make_user()
        generate_backup_codes(user)
        codes2 = generate_backup_codes(user)
        self.assertEqual(len(codes2), 8)
        self.assertEqual(user.backup_codes.count(), 8)

    def test_sha256_hex_deterministic(self):
        self.assertEqual(sha256_hex("hello"), sha256_hex("hello"))
        self.assertNotEqual(sha256_hex("hello"), sha256_hex("world"))


class LoginWithoutTwoFactorTestCase(TestCase):
    def setUp(self):
        self.user = make_user()

    def test_login_returns_token_directly(self):
        resp = login_api()
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        data = resp.json()
        self.assertIn("token", data)
        self.assertIn("user", data)
        self.assertNotIn("requires_2fa", data)
        session = Session.objects.get(token=data["token"])
        self.assertTrue(session.two_factor_verified)

    def test_login_no_pending_challenge_created(self):
        login_api()
        self.assertEqual(TwoFactorPendingChallenge.objects.count(), 0)


class LoginWithTwoFactorTestCase(TestCase):
    def setUp(self):
        self.user = make_user()
        secret = generate_totp_secret()
        self.user.totp_secret = secret
        self.user.totp_enabled = True
        self.user.save(update_fields=["totp_secret", "totp_enabled"])
        self.secret = secret

    def test_login_returns_requires_2fa(self):
        resp = login_api()
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        data = resp.json()
        self.assertTrue(data.get("requires_2fa"))
        self.assertIn("pendingToken", data)
        self.assertIn("expiresAt", data)
        self.assertNotIn("token", data)
        self.assertEqual(Session.objects.count(), 0)

    def test_login_creates_pending_challenge(self):
        login_api()
        self.assertEqual(TwoFactorPendingChallenge.objects.filter(user=self.user).count(), 1)


class TwoFactorVerifyTestCase(TestCase):
    def setUp(self):
        self.user = make_user()
        secret = generate_totp_secret()
        self.user.totp_secret = secret
        self.user.totp_enabled = True
        self.user.save(update_fields=["totp_secret", "totp_enabled"])
        self.secret = secret

    def _login_get_pending_token(self):
        resp = login_api()
        return resp.json()["pendingToken"]

    def test_verify_correct_code_returns_session(self):
        pending = self._login_get_pending_token()
        code = pyotp.TOTP(self.secret).now()
        resp = APIClient().post(
            "/api/auth/2fa/verify",
            {"pendingToken": pending, "code": code},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        data = resp.json()
        self.assertIn("token", data)
        session = Session.objects.get(token=data["token"])
        self.assertTrue(session.two_factor_verified)
        self.assertEqual(TwoFactorPendingChallenge.objects.count(), 0)

    def test_verify_wrong_code_returns_401(self):
        pending = self._login_get_pending_token()
        resp = APIClient().post(
            "/api/auth/2fa/verify",
            {"pendingToken": pending, "code": "000000"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(resp.json()["error"]["code"], "INVALID_2FA_CODE")
        self.assertEqual(TwoFactorPendingChallenge.objects.count(), 1)

    def test_verify_expired_challenge_returns_410(self):
        pending_plain = "expiredtoken"
        TwoFactorPendingChallenge.objects.create(
            user=self.user,
            token_hash=sha256_hex(pending_plain),
            expires_at=timezone.now() - timedelta(minutes=1),
        )
        resp = APIClient().post(
            "/api/auth/2fa/verify",
            {"pendingToken": pending_plain, "code": "123456"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_410_GONE)
        self.assertEqual(resp.json()["error"]["code"], "PENDING_2FA_EXPIRED")


class TwoFactorEnrollConfirmTestCase(TestCase):
    def setUp(self):
        self.user = make_user()
        # Get a session token via register route (easier than login+no-2fa)
        resp = APIClient().post(
            "/api/auth/register",
            {"email": "enroll@example.com", "name": "Enroll", "password": "Password123!"},
            format="json",
        )
        self.token = resp.json()["token"]
        self.authed = auth_client(self.token)

    def test_enroll_creates_secret(self):
        resp = self.authed.post("/api/auth/2fa/enroll", format="json")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        data = resp.json()
        self.assertIn("secret", data)
        self.assertIn("qrDataUrl", data)
        self.assertIn("otpauthUri", data)
        user = User.objects.get(email="enroll@example.com")
        self.assertIsNotNone(user.totp_secret)
        self.assertFalse(user.totp_enabled)

    def test_confirm_activates_2fa(self):
        self.authed.post("/api/auth/2fa/enroll", format="json")
        user = User.objects.get(email="enroll@example.com")
        code = pyotp.TOTP(user.totp_secret).now()
        resp = self.authed.post("/api/auth/2fa/confirm", {"code": code}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        data = resp.json()
        self.assertTrue(data["ok"])
        self.assertEqual(len(data["backupCodes"]), 8)
        user.refresh_from_db()
        self.assertTrue(user.totp_enabled)
        # Current session must be verified
        session = Session.objects.get(token=self.token)
        self.assertTrue(session.two_factor_verified)

    def test_confirm_wrong_code_does_not_activate(self):
        self.authed.post("/api/auth/2fa/enroll", format="json")
        resp = self.authed.post("/api/auth/2fa/confirm", {"code": "000000"}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)
        user = User.objects.get(email="enroll@example.com")
        self.assertFalse(user.totp_enabled)

    def test_enroll_again_when_already_enabled_returns_409(self):
        # Activate 2FA first
        self.authed.post("/api/auth/2fa/enroll", format="json")
        user = User.objects.get(email="enroll@example.com")
        code = pyotp.TOTP(user.totp_secret).now()
        self.authed.post("/api/auth/2fa/confirm", {"code": code}, format="json")
        # Try to enroll again
        resp = self.authed.post("/api/auth/2fa/enroll", format="json")
        self.assertEqual(resp.status_code, status.HTTP_409_CONFLICT)


class TwoFactorRecoverTestCase(TestCase):
    def setUp(self):
        self.user = make_user(email="recover@example.com")
        secret = generate_totp_secret()
        self.user.totp_secret = secret
        self.user.totp_enabled = True
        self.user.save(update_fields=["totp_secret", "totp_enabled"])
        self.plain_codes = generate_backup_codes(self.user)

    def test_recover_with_valid_backup_code(self):
        resp = APIClient().post(
            "/api/auth/2fa/recover",
            {"email": "recover@example.com", "password": "Password123!", "backupCode": self.plain_codes[0]},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        data = resp.json()
        self.assertIn("token", data)
        self.assertEqual(data["remainingBackupCodes"], 7)
        session = Session.objects.get(token=data["token"])
        self.assertTrue(session.two_factor_verified)

    def test_recover_same_code_twice_fails(self):
        payload = {"email": "recover@example.com", "password": "Password123!", "backupCode": self.plain_codes[0]}
        APIClient().post("/api/auth/2fa/recover", payload, format="json")
        resp = APIClient().post("/api/auth/2fa/recover", payload, format="json")
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(resp.json()["error"]["code"], "INVALID_BACKUP_CODE")

    def test_recover_invalid_backup_code(self):
        resp = APIClient().post(
            "/api/auth/2fa/recover",
            {"email": "recover@example.com", "password": "Password123!", "backupCode": "xxxx-xxxx"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_recover_wrong_password(self):
        resp = APIClient().post(
            "/api/auth/2fa/recover",
            {"email": "recover@example.com", "password": "WrongPassword!", "backupCode": self.plain_codes[0]},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)


class TwoFactorPermissionTestCase(TestCase):
    def setUp(self):
        # User with 2FA enabled
        self.user = make_user(email="perm@example.com")
        secret = generate_totp_secret()
        self.user.totp_secret = secret
        self.user.totp_enabled = True
        self.user.save(update_fields=["totp_secret", "totp_enabled"])
        self.secret = secret

        # Create session with two_factor_verified=False
        from accounts.views import new_session
        from django.contrib.auth.hashers import make_password
        import secrets
        token = secrets.token_urlsafe(32)
        self.unverified_session = Session.objects.create(
            token=token,
            user=self.user,
            two_factor_verified=False,
            expires_at=timezone.now() + timedelta(days=7),
        )
        self.unverified_client = auth_client(token)

        # Create session with two_factor_verified=True
        token2 = secrets.token_urlsafe(32)
        self.verified_session = Session.objects.create(
            token=token2,
            user=self.user,
            two_factor_verified=True,
            expires_at=timezone.now() + timedelta(days=7),
        )
        self.verified_client = auth_client(token2)

    def test_projects_returns_403_when_unverified(self):
        resp = self.unverified_client.get("/api/projects", format="json")
        self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(resp.json()["error"]["code"], "2FA_VERIFICATION_REQUIRED")

    def test_projects_returns_200_when_verified(self):
        resp = self.verified_client.get("/api/projects", format="json")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)

    def test_me_accessible_when_unverified(self):
        resp = self.unverified_client.get("/api/auth/me", format="json")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)


class TwoFactorDisableTestCase(TestCase):
    def setUp(self):
        user = make_user(email="disable@example.com")
        secret = generate_totp_secret()
        user.totp_secret = secret
        user.totp_enabled = True
        user.save(update_fields=["totp_secret", "totp_enabled"])
        self.user = user
        self.secret = secret
        generate_backup_codes(user)

        import secrets as _secrets
        token = _secrets.token_urlsafe(32)
        Session.objects.create(
            token=token, user=user, two_factor_verified=True,
            expires_at=timezone.now() + timedelta(days=7),
        )
        self.authed = auth_client(token)

    def test_disable_with_correct_password_and_code(self):
        code = pyotp.TOTP(self.secret).now()
        resp = self.authed.post(
            "/api/auth/2fa/disable",
            {"password": "Password123!", "code": code},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertFalse(self.user.totp_enabled)
        self.assertIsNone(self.user.totp_secret)
        self.assertEqual(self.user.backup_codes.count(), 0)

    def test_disable_wrong_password(self):
        code = pyotp.TOTP(self.secret).now()
        resp = self.authed.post(
            "/api/auth/2fa/disable",
            {"password": "WrongPassword!", "code": code},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)
        self.user.refresh_from_db()
        self.assertTrue(self.user.totp_enabled)

    def test_disable_wrong_code(self):
        resp = self.authed.post(
            "/api/auth/2fa/disable",
            {"password": "Password123!", "code": "000000"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)


class OAuthExchangeTwoFactorTestCase(TestCase):
    @patch("accounts.views.fetch_github_identity")
    @patch("accounts.views.exchange_github_access_token")
    def test_oauth_exchange_github_returns_requires_2fa_when_totp_enabled(self, mock_exchange_gh, mock_identity):
        user = make_user(email="oauth2fa@example.com")
        user.totp_secret = generate_totp_secret()
        user.totp_enabled = True
        user.github_linked = True
        user.save(update_fields=["totp_secret", "totp_enabled", "github_linked"])

        mock_exchange_gh.return_value = "gho_token"
        mock_identity.return_value = SocialIdentity(
            email="oauth2fa@example.com",
            name="OAuth 2FA",
            avatar_url=None,
        )

        with self.settings(
            GITHUB_OAUTH_CLIENT_ID="gh_id",
            GITHUB_OAUTH_CLIENT_SECRET="gh_secret",
            OAUTH_REDIRECT_URIS=["http://localhost:3000/auth/callback"],
        ):
            resp = APIClient().post(
                "/api/auth/oauth/exchange",
                {
                    "provider": "github",
                    "code": "auth-code",
                    "redirectUri": "http://localhost:3000/auth/callback",
                },
                format="json",
            )

        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        data = resp.json()
        self.assertTrue(data.get("requires_2fa"))
        self.assertIn("pendingToken", data)
        self.assertNotIn("token", data)
        self.assertEqual(Session.objects.filter(user=user).count(), 0)
        self.assertEqual(TwoFactorPendingChallenge.objects.filter(user=user).count(), 1)
