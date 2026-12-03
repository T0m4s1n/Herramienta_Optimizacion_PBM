from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient
from unittest.mock import patch

from accounts.models import AccountLinkToken, PasswordResetToken, Preferences, Session, User
from accounts.social_auth import SocialIdentity
from projects.models import Project


class AccountsApiTestCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.client = APIClient()

    def register(self, email="user@example.com", name="User", password="Password123!"):
        return self.client.post(
            "/api/auth/register",
            {"email": email, "name": name, "password": password},
            format="json",
        )

    def login(self, email="user@example.com", password="Password123!"):
        return self.client.post(
            "/api/auth/login",
            {"email": email, "password": password},
            format="json",
        )

    def social_login(self, payload: dict):
        return self.client.post("/api/auth/social-login", payload, format="json")

    def auth_client(self, token: str):
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        return client

    def test_register_ok(self):
        response = self.register()
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIn("user", response.json())
        self.assertIn("token", response.json())
        self.assertEqual(response.json()["user"]["email"], "user@example.com")
        self.assertTrue(Session.objects.filter(token=response.json()["token"]).exists())
        self.assertTrue(Preferences.objects.filter(user__email="user@example.com").exists())

    def test_register_duplicate_email(self):
        self.register()
        response = self.register()
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.json()["error"]["code"], "EMAIL_TAKEN")

    def test_register_validation_error(self):
        response = self.client.post("/api/auth/register", {"email": "a@a.com"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.json()["error"]["code"], "VALIDATION_ERROR")

    def test_login_ok(self):
        self.register()
        response = self.login()
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("token", response.json())
        self.assertEqual(response.json()["user"]["email"], "user@example.com")

    def test_login_invalid_credentials(self):
        self.register()
        response = self.login(password="WrongPassword123!")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(response.json()["error"]["code"], "INVALID_CREDENTIALS")

    def test_login_unknown_email(self):
        response = self.login(email="nobody@example.com", password="Password123!")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(response.json()["error"]["code"], "INVALID_CREDENTIALS")

    def test_login_validation_error(self):
        response = self.client.post("/api/auth/login", {"email": "user@example.com"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.json()["error"]["code"], "VALIDATION_ERROR")

    def test_login_oauth_only_conflict(self):
        user = User.objects.create_user(email="oauthonly@example.com", password=None, name="O User")
        user.google_linked = True
        user.auth_origin = User.AuthOrigin.GOOGLE
        user.save(update_fields=["google_linked", "auth_origin"])

        response = self.client.post(
            "/api/auth/login",
            {"email": "oauthonly@example.com", "password": "SomePassword9A"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        payload = response.json()["error"]
        self.assertEqual(payload["code"], "ACCOUNT_EXISTS_WITH_OAUTH")
        self.assertEqual(payload["providers"], ["google"])

    @patch("accounts.views._oauth_identity_from_authorization_code")
    def test_link_initiate_and_complete(self, mock_identity):
        mock_identity.return_value = SocialIdentity(
            email="linkme@example.com",
            name="Link Me",
            avatar_url=None,
        )
        user = User.objects.create_user(email="linkme@example.com", password=None, name="Link Me")
        user.github_linked = True
        user.auth_origin = User.AuthOrigin.GITHUB
        user.save(update_fields=["github_linked", "auth_origin"])

        with self.settings(
            GITHUB_OAUTH_CLIENT_ID="gh_id",
            GITHUB_OAUTH_CLIENT_SECRET="gh_secret",
            GOOGLE_OAUTH_CLIENT_ID="g",
            GOOGLE_OAUTH_CLIENT_SECRET="gs",
            OAUTH_REDIRECT_URIS=["http://localhost:3000/auth/callback"],
        ):
            r1 = self.client.post(
                "/api/auth/link/initiate",
                {
                    "email": "linkme@example.com",
                    "provider": "github",
                    "code": "dummy",
                    "redirectUri": "http://localhost:3000/auth/callback",
                },
                format="json",
            )
        self.assertEqual(r1.status_code, status.HTTP_200_OK)
        link_token = r1.json()["linkToken"]
        self.assertTrue(AccountLinkToken.objects.filter(token=link_token).exists())

        r2 = self.client.post(
            "/api/auth/link/complete",
            {"linkToken": link_token, "newPassword": "NewPassword9"},
            format="json",
        )
        self.assertEqual(r2.status_code, status.HTTP_200_OK)
        self.assertIn("token", r2.json())
        user.refresh_from_db()
        self.assertTrue(user.check_password("NewPassword9"))
        used = AccountLinkToken.objects.get(token=link_token)
        self.assertIsNotNone(used.used_at)

        r3 = self.client.post(
            "/api/auth/login",
            {"email": "linkme@example.com", "password": "NewPassword9"},
            format="json",
        )
        self.assertEqual(r3.status_code, status.HTTP_200_OK)

    @patch("accounts.views.verify_google_id_token")
    def test_social_login_google_ok_creates_user(self, mock_google_verify):
        mock_google_verify.return_value = SocialIdentity(
            email="social@example.com",
            name="Social User",
            avatar_url="https://example.com/a.png",
        )
        with self.settings(GOOGLE_OAUTH_CLIENT_ID="google-client-id.apps.googleusercontent.com"):
            response = self.social_login({"provider": "google", "idToken": "fake-token"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()
        self.assertEqual(data["user"]["email"], "social@example.com")
        self.assertEqual(data["user"]["emailEditable"], False)
        self.assertIn("google", data["user"]["socialProviders"])
        self.assertTrue(User.objects.filter(email="social@example.com").exists())
        self.assertTrue(Session.objects.filter(token=data["token"]).exists())
        self.assertTrue(Preferences.objects.filter(user__email="social@example.com").exists())

    def test_social_login_google_not_enabled(self):
        # Explicit: a developer .env with Google OAuth configured must not change the result.
        with self.settings(GOOGLE_OAUTH_CLIENT_ID=""):
            response = self.social_login({"provider": "google", "idToken": "fake-token"})
        self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(response.json()["error"]["code"], "PROVIDER_NOT_ENABLED")

    @patch("accounts.views.verify_google_id_token")
    def test_social_login_google_bad_token(self, mock_google_verify):
        mock_google_verify.side_effect = ValueError("invalid")
        with self.settings(GOOGLE_OAUTH_CLIENT_ID="google-client-id.apps.googleusercontent.com"):
            response = self.social_login({"provider": "google", "idToken": "bad-token"})
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(response.json()["error"]["code"], "SOCIAL_AUTH_FAILED")

    @patch("accounts.views.fetch_github_identity")
    def test_social_login_github_ok_existing_user(self, mock_github):
        self.register(email="existing@example.com")
        mock_github.return_value = SocialIdentity(
            email="existing@example.com",
            name="Existing User",
            avatar_url="https://example.com/avatar.png",
        )
        response = self.social_login({"provider": "github", "accessToken": "gho_token"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.json()["user"]["email"], "existing@example.com")
        self.assertIn("github", response.json()["user"]["socialProviders"])
        self.assertEqual(User.objects.filter(email="existing@example.com").count(), 1)

    def test_social_login_validation_error(self):
        response = self.social_login({"provider": "github"})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.json()["error"]["code"], "VALIDATION_ERROR")

    def test_oauth_exchange_invalid_redirect(self):
        with self.settings(
            GOOGLE_OAUTH_CLIENT_ID="cid",
            GOOGLE_OAUTH_CLIENT_SECRET="sec",
            OAUTH_REDIRECT_URIS=["http://localhost:3000/auth/callback"],
        ):
            response = self.client.post(
                "/api/auth/oauth/exchange",
                {
                    "provider": "google",
                    "code": "x",
                    "redirectUri": "http://evil.example/auth/callback",
                },
                format="json",
            )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.json()["error"]["code"], "INVALID_REDIRECT")

    @patch("accounts.views.verify_google_id_token")
    @patch("accounts.views.exchange_google_authorization_code")
    def test_oauth_exchange_google_ok(self, mock_exchange, mock_verify):
        mock_exchange.return_value = "id-token"
        mock_verify.return_value = SocialIdentity(email="g@example.com", name="G User", avatar_url=None)
        with self.settings(
            GOOGLE_OAUTH_CLIENT_ID="cid.apps.googleusercontent.com",
            GOOGLE_OAUTH_CLIENT_SECRET="secret",
            OAUTH_REDIRECT_URIS=["http://localhost:3000/auth/callback"],
        ):
            response = self.client.post(
                "/api/auth/oauth/exchange",
                {
                    "provider": "google",
                    "code": "auth-code",
                    "redirectUri": "http://localhost:3000/auth/callback",
                },
                format="json",
            )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.json()["user"]["email"], "g@example.com")
        self.assertTrue(User.objects.filter(email="g@example.com").exists())

    @patch("accounts.views.fetch_github_identity")
    @patch("accounts.views.exchange_github_access_token")
    def test_oauth_exchange_github_ok(self, mock_exchange_gh, mock_identity):
        mock_exchange_gh.return_value = "gho_token"
        mock_identity.return_value = SocialIdentity(
            email="gh@example.com",
            name="GH",
            avatar_url="https://avatars.githubusercontent.com/u/1",
        )
        with self.settings(
            GITHUB_OAUTH_CLIENT_ID="gh_id",
            GITHUB_OAUTH_CLIENT_SECRET="gh_secret",
            OAUTH_REDIRECT_URIS=["http://localhost:3000/auth/callback"],
        ):
            response = self.client.post(
                "/api/auth/oauth/exchange",
                {
                    "provider": "github",
                    "code": "auth-code",
                    "redirectUri": "http://localhost:3000/auth/callback",
                },
                format="json",
            )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.json()["user"]["email"], "gh@example.com")

    def test_me_unauthorized(self):
        response = self.client.get("/api/auth/me")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_auth_wrong_scheme(self):
        self.register()
        token = self.login().json()["token"]
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Token {token}")
        response = client.get("/api/auth/me")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_auth_empty_token(self):
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION="Bearer ")
        response = client.get("/api/auth/me")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_auth_invalid_token(self):
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION="Bearer invalid")
        response = client.get("/api/auth/me")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_me_ok(self):
        self.register()
        token = self.login().json()["token"]
        client = self.auth_client(token)
        response = client.get("/api/auth/me")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.json()["user"]["email"], "user@example.com")

    def test_logout_ok(self):
        self.register()
        token = self.login().json()["token"]
        client = self.auth_client(token)
        response = client.post("/api/auth/logout", format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.json()["ok"], True)
        self.assertFalse(Session.objects.filter(token=token).exists())

    def test_update_profile_ok(self):
        self.register()
        token = self.login().json()["token"]
        client = self.auth_client(token)
        response = client.patch(
            "/api/account/profile",
            {"phone": "+34 600 000 000", "organization": "Team", "avatarUrl": "https://example.com/a.png"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.json()["user"]["phone"], "+34 600 000 000")
        self.assertEqual(response.json()["user"]["organization"], "Team")
        self.assertEqual(response.json()["user"]["avatarUrl"], "https://example.com/a.png")

    def test_update_profile_email_taken(self):
        self.register(email="a@example.com")
        self.register(email="b@example.com")
        token = self.login(email="a@example.com").json()["token"]
        client = self.auth_client(token)

        response = client.patch("/api/account/profile", {"email": "b@example.com"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.json()["error"]["code"], "EMAIL_TAKEN")

    def test_update_profile_email_updates_owner_email_in_projects(self):
        self.register()
        token = self.login().json()["token"]
        client = self.auth_client(token)
        user = User.objects.get(email="user@example.com")
        Project.objects.create(owner=user, name="P1", template=Project.TEMPLATE_BLANK, status=Project.STATUS_DRAFT)

        response = client.patch("/api/account/profile", {"email": "new@example.com"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.json()["user"]["email"], "new@example.com")
        self.assertTrue(Project.objects.filter(owner=user, owner_email="new@example.com").exists())

    @patch("accounts.views.fetch_github_identity")
    def test_update_profile_email_locked_for_social_origin(self, mock_github):
        mock_github.return_value = SocialIdentity(
            email="sociallock@example.com",
            name="Social Lock",
            avatar_url=None,
        )
        login = self.social_login({"provider": "github", "accessToken": "gho_token"})
        token = login.json()["token"]
        client = self.auth_client(token)
        response = client.patch("/api/account/profile", {"email": "new-social@example.com"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(response.json()["error"]["code"], "EMAIL_LOCKED")

    @patch("accounts.views.fetch_github_identity")
    @patch("accounts.views.verify_google_id_token")
    def test_social_account_can_link_second_provider(self, mock_google_verify, mock_github):
        mock_github.return_value = SocialIdentity(
            email="multisocial@example.com",
            name="Multi Social",
            avatar_url=None,
        )
        mock_google_verify.return_value = SocialIdentity(
            email="multisocial@example.com",
            name="Multi Social",
            avatar_url=None,
        )
        first = self.social_login({"provider": "github", "accessToken": "gho_token"})
        self.assertEqual(first.status_code, status.HTTP_200_OK)

        with self.settings(GOOGLE_OAUTH_CLIENT_ID="google-client-id.apps.googleusercontent.com"):
            second = self.social_login({"provider": "google", "idToken": "fake-token"})
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        providers = second.json()["user"]["socialProviders"]
        self.assertIn("github", providers)
        self.assertIn("google", providers)

    @patch("accounts.views.fetch_github_identity")
    @patch("accounts.views.exchange_github_access_token")
    @patch("accounts.views.verify_google_id_token")
    @patch("accounts.views.exchange_google_authorization_code")
    def test_oauth_link_provider_merges_second_provider_on_authenticated_account(
        self,
        mock_exchange_google,
        mock_verify_google,
        mock_exchange_github,
        mock_github_identity,
    ):
        mock_exchange_google.return_value = "id-token"
        mock_verify_google.return_value = SocialIdentity(
            email="merge@example.com",
            name="Merge User",
            avatar_url="https://example.com/google.png",
        )
        mock_exchange_github.return_value = "gho_token"
        mock_github_identity.return_value = SocialIdentity(
            email="merge@example.com",
            name="Merge User",
            avatar_url="https://example.com/github.png",
            github_login="mergeuser",
        )

        redirect = "http://localhost:3000/auth/callback"
        with self.settings(
            GOOGLE_OAUTH_CLIENT_ID="cid.apps.googleusercontent.com",
            GOOGLE_OAUTH_CLIENT_SECRET="secret",
            GITHUB_OAUTH_CLIENT_ID="gh_id",
            GITHUB_OAUTH_CLIENT_SECRET="gh_secret",
            OAUTH_REDIRECT_URIS=[redirect],
        ):
            login = self.client.post(
                "/api/auth/oauth/exchange",
                {"provider": "google", "code": "g-code", "redirectUri": redirect},
                format="json",
            )
        self.assertEqual(login.status_code, status.HTTP_200_OK)
        token = login.json()["token"]
        self.assertEqual(login.json()["user"]["socialProviders"], ["google"])

        client = self.auth_client(token)
        with self.settings(
            GOOGLE_OAUTH_CLIENT_ID="cid.apps.googleusercontent.com",
            GOOGLE_OAUTH_CLIENT_SECRET="secret",
            GITHUB_OAUTH_CLIENT_ID="gh_id",
            GITHUB_OAUTH_CLIENT_SECRET="gh_secret",
            OAUTH_REDIRECT_URIS=[redirect],
        ):
            link = client.post(
                "/api/account/oauth/link",
                {"provider": "github", "code": "gh-code", "redirectUri": redirect},
                format="json",
            )
        self.assertEqual(link.status_code, status.HTTP_200_OK)
        providers = link.json()["user"]["socialProviders"]
        self.assertIn("google", providers)
        self.assertIn("github", providers)
        self.assertEqual(link.json()["user"]["githubLogin"], "mergeuser")
        self.assertEqual(link.json()["user"]["email"], "merge@example.com")

        user = User.objects.get(email="merge@example.com")
        self.assertTrue(user.google_linked)
        self.assertTrue(user.github_linked)
        self.assertEqual(user.avatar_url, "https://example.com/google.png")

    @patch("accounts.views.verify_google_id_token")
    @patch("accounts.views.exchange_google_authorization_code")
    def test_oauth_link_provider_rejects_email_mismatch(
        self,
        mock_exchange_google,
        mock_verify_google,
    ):
        mock_exchange_google.return_value = "id-token"
        mock_verify_google.return_value = SocialIdentity(
            email="other@example.com",
            name="Other",
            avatar_url=None,
        )
        self.register(email="owner@example.com")
        token = self.login(email="owner@example.com").json()["token"]
        client = self.auth_client(token)
        redirect = "http://localhost:3000/auth/callback"
        with self.settings(
            GOOGLE_OAUTH_CLIENT_ID="cid.apps.googleusercontent.com",
            GOOGLE_OAUTH_CLIENT_SECRET="secret",
            OAUTH_REDIRECT_URIS=[redirect],
        ):
            response = client.post(
                "/api/account/oauth/link",
                {"provider": "google", "code": "g-code", "redirectUri": redirect},
                format="json",
            )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.json()["error"]["code"], "OAUTH_EMAIL_MISMATCH")

    def test_change_password_wrong_current(self):
        self.register()
        token = self.login().json()["token"]
        client = self.auth_client(token)
        response = client.post(
            "/api/account/password/change",
            {"currentPassword": "bad", "newPassword": "NewPassword123!"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(response.json()["error"]["code"], "BAD_CURRENT")

    def test_change_password_same_password(self):
        self.register()
        token = self.login().json()["token"]
        client = self.auth_client(token)
        response = client.post(
            "/api/account/password/change",
            {"currentPassword": "Password123!", "newPassword": "Password123!"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.json()["error"]["code"], "SAME_PASSWORD")

    def test_change_password_validation_error(self):
        self.register()
        token = self.login().json()["token"]
        client = self.auth_client(token)
        response = client.post("/api/account/password/change", {"currentPassword": "a"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.json()["error"]["code"], "VALIDATION_ERROR")

    def test_change_password_ok_and_login_with_new_password(self):
        self.register()
        token = self.login().json()["token"]
        client = self.auth_client(token)
        response = client.post(
            "/api/account/password/change",
            {"currentPassword": "Password123!", "newPassword": "NewPassword123!"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.json()["ok"], True)

        response2 = self.login(password="NewPassword123!")
        self.assertEqual(response2.status_code, status.HTTP_200_OK)

    def test_password_reset_flow_ok(self):
        self.register()
        response = self.client.post("/api/auth/password/reset-request", {"email": "user@example.com"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.json()["ok"], True)
        self.assertIn("token", response.json())
        token = response.json()["token"]

        response2 = self.client.get(f"/api/auth/password/reset-validate?token={token}")
        self.assertEqual(response2.status_code, status.HTTP_200_OK)
        self.assertEqual(response2.json()["email"], "user@example.com")

        response3 = self.client.post(
            "/api/auth/password/reset-consume",
            {"token": token, "newPassword": "ResetPassword123!"},
            format="json",
        )
        self.assertEqual(response3.status_code, status.HTTP_200_OK)
        self.assertEqual(response3.json()["ok"], True)
        self.assertFalse(PasswordResetToken.objects.filter(token=token).exists())

        response4 = self.login(password="ResetPassword123!")
        self.assertEqual(response4.status_code, status.HTTP_200_OK)

    def test_password_reset_request_validation_error(self):
        response = self.client.post("/api/auth/password/reset-request", {}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.json()["error"]["code"], "VALIDATION_ERROR")

    def test_password_reset_validate_invalid(self):
        response = self.client.get("/api/auth/password/reset-validate?token=invalid")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.json()["error"]["code"], "INVALID")

    def test_password_reset_consume_invalid(self):
        response = self.client.post(
            "/api/auth/password/reset-consume",
            {"token": "invalid", "newPassword": "Xx123456!"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.json()["error"]["code"], "INVALID")

    def test_preferences_get_and_patch(self):
        self.register()
        token = self.login().json()["token"]
        client = self.auth_client(token)

        response = client.get("/api/account/preferences")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("weeklyDigest", response.json())

        response2 = client.patch("/api/account/preferences", {"weeklyDigest": True}, format="json")
        self.assertEqual(response2.status_code, status.HTTP_200_OK)
        self.assertEqual(response2.json()["weeklyDigest"], True)

    def test_preferences_patch_validation_error(self):
        self.register()
        token = self.login().json()["token"]
        client = self.auth_client(token)
        response = client.patch("/api/account/preferences", {"weeklyDigest": "not-bool"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.json()["error"]["code"], "VALIDATION_ERROR")

    def test_delete_account_deletes_projects(self):
        self.register()
        token = self.login().json()["token"]
        client = self.auth_client(token)
        user = User.objects.get(email="user@example.com")
        Project.objects.create(owner=user, name="P1", template=Project.TEMPLATE_BLANK, status=Project.STATUS_DRAFT)
        Project.objects.create(owner=user, name="P2", template=Project.TEMPLATE_BLANK, status=Project.STATUS_DRAFT)

        response = client.delete("/api/account", {"confirmText": "ELIMINAR"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.json()["ok"], True)
        self.assertEqual(response.json()["deletedProjects"], 2)
        self.assertFalse(User.objects.filter(email="user@example.com").exists())
        self.assertEqual(Project.objects.filter(owner_email="user@example.com").count(), 0)

    def test_delete_account_bad_confirm(self):
        self.register()
        token = self.login().json()["token"]
        client = self.auth_client(token)
        response = client.delete("/api/account", {"confirmText": "NO"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.json()["error"]["code"], "VALIDATION_ERROR")
