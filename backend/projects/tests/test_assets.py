"""Tests para ProjectAsset (subida/borrado/listado/redirect de imágenes embebidas)."""

import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework import status
from rest_framework.test import APIClient


# Bytes mínimos válidos de un PNG (firma + chunk IHDR + IEND). Sirve para que
# los uploads pasen validación de tamaño aunque no haya parser de imagen.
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
        # Usuario A.
        rA = cls.client.post(
            "/api/auth/register",
            {"email": "userA@example.com", "name": "A", "password": "Password123!"},
            format="json",
        )
        cls.token_a = rA.json()["token"]
        cls.auth_a = APIClient()
        cls.auth_a.credentials(HTTP_AUTHORIZATION=f"Bearer {cls.token_a}")

        # Usuario B (para test de cross-project access).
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
        # La URL devuelta DEBE apuntar al endpoint /raw del backend, no a R2.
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
        # DRF retorna 401 o 403 según config; ambos son aceptables como "no auth".
        self.assertIn(res.status_code, (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN))

    def test_upload_to_foreign_project_returns_404(self):
        """Usuario B no puede subir assets a un proyecto del usuario A."""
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

    def test_raw_endpoint_redirects_without_auth(self):
        """`/raw` no requiere auth — la URL es secreta por el UUID v4."""
        project = self._create_project()
        pid = project["id"]

        payload = SimpleUploadedFile("foo.png", _PNG_BYTES, content_type="image/png")
        up = self.auth_a.post(
            f"/api/projects/{pid}/assets", {"file": payload}, format="multipart"
        )
        aid = up.json()["asset"]["id"]

        # Cliente SIN credenciales debe poder seguir el redirect.
        res = self.client.get(f"/api/projects/{pid}/assets/{aid}/raw")
        self.assertIn(res.status_code, (status.HTTP_302_FOUND, status.HTTP_301_MOVED_PERMANENTLY))
        # Debe traer la URL final como Location (en filesystem es /media/...).
        self.assertTrue(res["Location"])
        # Y headers anti-cache para que browsers no cacheen la 302.
        self.assertIn("no-store", res.get("Cache-Control", ""))

    def test_raw_endpoint_inline_returns_bytes_without_auth(self):
        """`?inline=1` devuelve el cuerpo del archivo (sin redirect) para fetch CORS-safe."""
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
