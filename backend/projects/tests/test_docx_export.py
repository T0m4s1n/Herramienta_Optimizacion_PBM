import uuid

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from rest_framework.test import APIClient

from projects.models import Project


class ProjectDocxExportApiTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.client = APIClient()
        r = cls.client.post(
            "/api/auth/register",
            {"email": "exportuser@example.com", "name": "U", "password": "Password123!"},
            format="json",
        )
        cls.token = r.json()["token"]
        cls.auth = APIClient()
        cls.auth.credentials(HTTP_AUTHORIZATION=f"Bearer {cls.token}")

    def test_export_docx_returns_url(self):
        p = self.auth.post("/api/projects", {"name": "Doc", "template": "blank"}, format="json").json()["project"]
        pid = p["id"]
        blob = b"PK\x03\x04fake-docx-bytes" + b"\x00" * 20
        up = SimpleUploadedFile(
            "test.docx",
            blob,
            content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        )
        res = self.auth.post(f"/api/projects/{pid}/exports/docx", {"file": up}, format="multipart")
        self.assertEqual(res.status_code, 201, res.content)
        data = res.json()
        self.assertIn("url", data)
        self.assertIn("exportId", data)

    def test_export_rejects_wrong_mime(self):
        p = self.auth.post("/api/projects", {"name": "Doc2", "template": "blank"}, format="json").json()["project"]
        pid = p["id"]
        up = SimpleUploadedFile("x.png", b"\x89PNG", content_type="image/png")
        res = self.auth.post(f"/api/projects/{pid}/exports/docx", {"file": up}, format="multipart")
        self.assertEqual(res.status_code, 415)

    def test_download_requires_auth(self):
        from accounts.models import User

        u = User.objects.get(email="exportuser@example.com")
        p = Project.objects.create(
            owner=u,
            owner_email="exportuser@example.com",
            name="Doc",
            template=Project.TEMPLATE_BLANK,
            content="",
        )
        eid = str(uuid.uuid4())
        res = self.client.get(f"/api/projects/{p.id}/exports/docx/{eid}/download")
        self.assertIn(res.status_code, (401, 403))
