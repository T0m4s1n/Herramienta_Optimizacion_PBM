from django.test import TestCase

from accounts.models import User


class UserManagerTestCase(TestCase):
    def test_create_user_normalizes_email_lowercase(self):
        user = User.objects.create_user(email="USER@Example.com", password="Password123!", name="U")
        self.assertEqual(user.email, "user@example.com")

    def test_create_user_requires_email(self):
        with self.assertRaises(ValueError):
            User.objects.create_user(email="", password="Password123!", name="U")

    def test_create_user_without_password_is_unusable(self):
        user = User.objects.create_user(email="a@b.com", password=None, name="U")
        self.assertFalse(user.has_usable_password())

    def test_create_superuser_flags(self):
        su = User.objects.create_superuser(email="admin@b.com", password="Password123!", name="Admin")
        self.assertTrue(su.is_staff)
        self.assertTrue(su.is_superuser)

