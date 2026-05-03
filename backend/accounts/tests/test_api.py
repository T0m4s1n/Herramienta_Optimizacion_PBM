from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from accounts.models import PasswordResetToken, Preferences, Session, User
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
        self.assertEqual(response.json()["error"]["code"], "INVALID_CREDENTIALsS")

    def test_login_validation_error(self):
        response = self.client.post("/api/auth/login", {"email": "user@example.com"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.json()["error"]["code"], "VALIDATION_ERROR")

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
