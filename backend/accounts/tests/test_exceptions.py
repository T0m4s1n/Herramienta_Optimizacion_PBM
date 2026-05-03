"""Tests for accounts.exceptions.api_exception_handler."""

from unittest.mock import MagicMock, patch

from django.test import TestCase
from rest_framework.exceptions import AuthenticationFailed, NotAuthenticated, NotFound, ValidationError

from accounts.exceptions import api_exception_handler


class ApiExceptionHandlerTestCase(TestCase):
    def test_authentication_failed(self):
        exc = AuthenticationFailed()
        resp = api_exception_handler(exc, {})
        self.assertEqual(resp.status_code, 401)
        self.assertEqual(resp.data["error"]["code"], "UNAUTHORIZED")

    def test_not_authenticated(self):
        exc = NotAuthenticated()
        resp = api_exception_handler(exc, {})
        self.assertEqual(resp.status_code, 401)

    def test_validation_error(self):
        exc = ValidationError("bad")
        resp = api_exception_handler(exc, {})
        self.assertEqual(resp.status_code, 400)
        self.assertEqual(resp.data["error"]["code"], "VALIDATION_ERROR")

    def test_not_found(self):
        exc = NotFound()
        resp = api_exception_handler(exc, {})
        self.assertEqual(resp.status_code, 404)
        self.assertEqual(resp.data["error"]["code"], "NOT_FOUND")

    @patch("accounts.exceptions.exception_handler")
    def test_default_delegates_to_drf_handler(self, mock_handler):
        mock_handler.return_value = MagicMock(status_code=500)
        exc = RuntimeError("unexpected")
        resp = api_exception_handler(exc, {"request": None})
        mock_handler.assert_called_once_with(exc, {"request": None})
        self.assertEqual(resp.status_code, 500)
