from unittest import mock

from django.test import SimpleTestCase

from projects.asset_urls import build_asset_raw_url, default_api_base_url


class DefaultApiBaseUrlTest(SimpleTestCase):
    def test_explicit_setting_wins(self):
        env = {"PUBLIC_API_BASE_URL": "https://api.example.com/", "RAILWAY_PUBLIC_DOMAIN": "x.up.railway.app"}
        with mock.patch.dict("os.environ", env):
            self.assertEqual(default_api_base_url(), "https://api.example.com")

    def test_railway_domain_fallback(self):
        env = {"PUBLIC_API_BASE_URL": "", "RAILWAY_PUBLIC_DOMAIN": "x.up.railway.app"}
        with mock.patch.dict("os.environ", env):
            self.assertEqual(default_api_base_url(), "https://x.up.railway.app")
            self.assertEqual(
                build_asset_raw_url("p", "a"), "https://x.up.railway.app/api/projects/p/assets/a/raw"
            )

    def test_local_default(self):
        with mock.patch.dict("os.environ", {"PUBLIC_API_BASE_URL": "", "RAILWAY_PUBLIC_DOMAIN": ""}):
            self.assertEqual(default_api_base_url(), "http://127.0.0.1:8000")
