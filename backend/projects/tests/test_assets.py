"""Tests for ProjectAsset (upload/delete/list/redirect of embedded images)."""

import tempfile
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework import status
from rest_framework.test import APIClient


# Minimal valid PNG bytes (signature + IHDR + IEND). Lets uploads pass size
# validation even without an image parser.
_PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n"  # firma
    b"\x00\x00\x00\rIHDR"  # IHDR chunk header
    b"\x00\x00\x00\x01\x00\x00\x00\x01"  # 1x1
    b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"  # rest of IHDR + CRC
    b"\x00\x00\x00\x00IEND\xaeB`\x82"  # IEND
)


@override_settings(MEDIA_ROOT=tempfile.gettempdir())
class ProjectAssetEndpointsTestCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.client = APIClient()
        # User A.
        rA = cls.client.post(
            "/api/auth/register",
            {"email": "userA@example.com", "name": "A", "password": "Password123!"},
            format="json",
        )
        cls.token_a = rA.json()["token"]
        cls.auth_a = APIClient()
        cls.auth_a.credentials(HTTP_AUTHORIZATION=f"Bearer {cls.token_a}")

        # User B (for cross-project access test).
        rB = cls.client.post(
            "/api/auth/register",
            {"email": "userB@example.com", "name": "B", "password": "Password123!"},
            format="json",
        )
        cls.token_b = rB.json()["token"]
        cls.auth_b = APIClient()
        cls.auth_b.credentials(HTTP_AUTHORIZATION=f"Bearer {cls.token_b}")

    def _create_project(self, auth=None):
        client = auth or self.auth_a
        return client.post(
            "/api/projects", {"name": "P1", "template": "blank"}, format="json"
        ).json()["project"]

    def test_upload_happy_path_returns_proxy_url(self):
        project = self._create_project()
        pid = project["id"]

        payload = SimpleUploadedFile("foo.png", _PNG_BYTES, content_type="image/png")
        res = self.auth_a.post(
            f"/api/projects/{pid}/assets",
            {"file": payload, "width": "1", "height": "1", "alt": "tiny pixel"},
            format="multipart",
        )

        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.content)
        body = res.json()
        self.assertIn("asset", body)
        asset = body["asset"]
        self.assertEqual(asset["mimeType"], "image/png")
        self.assertEqual(asset["originalFilename"], "foo.png")
        self.assertEqual(asset["width"], 1)
        self.assertEqual(asset["height"], 1)
        self.assertEqual(asset["altText"], "tiny pixel")
        # Returned URL MUST point at the backend /raw endpoint, not R2.
        self.assertIn(f"/api/projects/{pid}/assets/{asset['id']}/raw", asset["url"])

    def test_upload_rejects_unsupported_mime(self):
        project = self._create_project()
        pid = project["id"]

        payload = SimpleUploadedFile("script.txt", b"plain text", content_type="text/plain")
        res = self.auth_a.post(
            f"/api/projects/{pid}/assets", {"file": payload}, format="multipart"
        )
        self.assertEqual(res.status_code, status.HTTP_415_UNSUPPORTED_MEDIA_TYPE)

    def test_upload_rejects_empty_file(self):
        project = self._create_project()
        pid = project["id"]

        payload = SimpleUploadedFile("empty.png", b"", content_type="image/png")
        res = self.auth_a.post(
            f"/api/projects/{pid}/assets", {"file": payload}, format="multipart"
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_upload_requires_authentication(self):
        project = self._create_project()
        pid = project["id"]

        payload = SimpleUploadedFile("foo.png", _PNG_BYTES, content_type="image/png")
        res = self.client.post(
            f"/api/projects/{pid}/assets", {"file": payload}, format="multipart"
        )
        # DRF may return 401 or 403 depending on config; both mean "no auth".
        self.assertIn(res.status_code, (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN))

    def test_upload_to_foreign_project_returns_404(self):
        """User B cannot upload assets to user A's project."""
        project = self._create_project(auth=self.auth_a)
        pid = project["id"]

        payload = SimpleUploadedFile("foo.png", _PNG_BYTES, content_type="image/png")
        res = self.auth_b.post(
            f"/api/projects/{pid}/assets", {"file": payload}, format="multipart"
        )
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)

    def test_list_returns_assets_of_project(self):
        project = self._create_project()
        pid = project["id"]

        # Sube 2 assets.
        for i in range(2):
            payload = SimpleUploadedFile(f"img-{i}.png", _PNG_BYTES, content_type="image/png")
            up = self.auth_a.post(
                f"/api/projects/{pid}/assets", {"file": payload}, format="multipart"
            )
            self.assertEqual(up.status_code, status.HTTP_201_CREATED)

        res = self.auth_a.get(f"/api/projects/{pid}/assets")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        body = res.json()
        self.assertIn("assets", body)
        self.assertEqual(len(body["assets"]), 2)

    def test_delete_removes_asset(self):
        project = self._create_project()
        pid = project["id"]

        payload = SimpleUploadedFile("foo.png", _PNG_BYTES, content_type="image/png")
        up = self.auth_a.post(
            f"/api/projects/{pid}/assets", {"file": payload}, format="multipart"
        )
        aid = up.json()["asset"]["id"]

        # Borrado correcto.
        res = self.auth_a.delete(f"/api/projects/{pid}/assets/{aid}")
        self.assertEqual(res.status_code, status.HTTP_204_NO_CONTENT)

        # Segundo intento → 404.
        res2 = self.auth_a.delete(f"/api/projects/{pid}/assets/{aid}")
        self.assertEqual(res2.status_code, status.HTTP_404_NOT_FOUND)

    def test_raw_endpoint_serves_bytes_without_auth_on_filesystem(self):
        """Filesystem storage serves the bytes itself (CORS-safe for the editor and exports)."""
        project = self._create_project()
        pid = project["id"]
        payload = SimpleUploadedFile("foo.png", _PNG_BYTES, content_type="image/png")
        up = self.auth_a.post(f"/api/projects/{pid}/assets", {"file": payload}, format="multipart")
        aid = up.json()["asset"]["id"]

        res = self.client.get(f"/api/projects/{pid}/assets/{aid}/raw")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(b"".join(res.streaming_content), _PNG_BYTES)

    def test_raw_endpoint_redirects_without_auth(self):
        """`/raw` needs no auth — the v4 asset UUID is practically unguessable."""
        project = self._create_project()
        pid = project["id"]

        payload = SimpleUploadedFile("foo.png", _PNG_BYTES, content_type="image/png")
        up = self.auth_a.post(
            f"/api/projects/{pid}/assets", {"file": payload}, format="multipart"
        )
        aid = up.json()["asset"]["id"]

        # Object storage (R2/S3) answers with a redirect to a fresh signed URL. Tests use the
        # filesystem, so make the storage check fail to exercise that branch.
        class _NotFilesystem:
            pass

        # Client without credentials must be able to follow the redirect.
        with patch("django.core.files.storage.FileSystemStorage", _NotFilesystem):
            res = self.client.get(f"/api/projects/{pid}/assets/{aid}/raw")
        self.assertIn(res.status_code, (status.HTTP_302_FOUND, status.HTTP_301_MOVED_PERMANENTLY))
        # Must expose the final URL as Location (on filesystem it is /media/...).
        self.assertTrue(res["Location"])
        # Anti-cache headers so browsers do not cache the 302.
        self.assertIn("no-store", res.get("Cache-Control", ""))

    def test_raw_endpoint_inline_returns_bytes_without_auth(self):
        """`?inline=1` returns file bytes (no redirect) for CORS-safe fetch."""
        project = self._create_project()
        pid = project["id"]

        payload = SimpleUploadedFile("foo.png", _PNG_BYTES, content_type="image/png")
        up = self.auth_a.post(
            f"/api/projects/{pid}/assets", {"file": payload}, format="multipart"
        )
        aid = up.json()["asset"]["id"]

        res = self.client.get(f"/api/projects/{pid}/assets/{aid}/raw?inline=1")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res["Content-Type"].split(";")[0], "image/png")
        body = b"".join(res.streaming_content)
        self.assertEqual(body, _PNG_BYTES)

    def test_raw_endpoint_returns_404_for_missing_asset(self):
        project = self._create_project()
        pid = project["id"]
        fake_uuid = "11111111-1111-1111-1111-111111111111"
        res = self.client.get(f"/api/projects/{pid}/assets/{fake_uuid}/raw")
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
