"""Tests for projects.rate_limit."""

from unittest.mock import patch

from django.core.cache import cache
from django.test import TestCase

from projects.rate_limit import check_rate_limit


class RateLimitTestCase(TestCase):
    def setUp(self):
        cache.clear()

    def test_first_request_allowed(self):
        self.assertTrue(check_rate_limit(key="u1:test", limit_per_minute=3))

    def test_within_limit(self):
        self.assertTrue(check_rate_limit(key="u2:test", limit_per_minute=3))
        self.assertTrue(check_rate_limit(key="u2:test", limit_per_minute=3))
        self.assertTrue(check_rate_limit(key="u2:test", limit_per_minute=3))

    def test_exceeds_limit(self):
        self.assertTrue(check_rate_limit(key="u3:test", limit_per_minute=2))
        self.assertTrue(check_rate_limit(key="u3:test", limit_per_minute=2))
        self.assertFalse(check_rate_limit(key="u3:test", limit_per_minute=2))

    @patch("projects.rate_limit.cache.incr")
    @patch("projects.rate_limit.cache.add")
    def test_incr_value_error_resets_and_allows(self, mock_add, mock_incr):
        mock_add.return_value = False
        mock_incr.side_effect = ValueError("missing")
        self.assertTrue(check_rate_limit(key="u4:test", limit_per_minute=5))
