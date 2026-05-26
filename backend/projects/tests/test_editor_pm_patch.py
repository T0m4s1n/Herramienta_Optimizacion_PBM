"""PATCH project with editorDocumentPm and sections."""

from django.test import TestCase
from rest_framework.test import APIClient


class ProjectEditorPmPatchTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.client = APIClient()
        r = cls.client.post(
            "/api/auth/register",
            {"email": "pmuser@example.com", "name": "U", "password": "Password123!"},
            format="json",
        )
        cls.token = r.json()["token"]
        cls.auth = APIClient()
        cls.auth.credentials(HTTP_AUTHORIZATION=f"Bearer {cls.token}")

    def test_patch_editor_document_pm_rebuilds_content(self):
        p = self.auth.post("/api/projects", {"name": "Doc", "template": "blank"}, format="json").json()["project"]
        pid = p["id"]
        sec = p["sections"][0]
        doc_json = {
            "type": "doc",
            "content": [
                {
                    "type": "paragraph",
                    "content": [{"type": "text", "text": "Hola mundo desde PM JSON."}],
                }
            ],
        }
        r = self.auth.patch(
            f"/api/projects/{pid}",
            {
                "editorDocumentPm": doc_json,
                "sections": [
                    {
                        "id": sec["id"],
                        "title": sec["title"],
                        "body": sec.get("body", "") or "",
                        "bodyPm": {},
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(r.status_code, 200, r.content)
        proj = r.json()["project"]
        self.assertIn("Hola mundo", proj["content"])
        self.assertEqual(proj["editorDocumentPm"]["type"], "doc")
