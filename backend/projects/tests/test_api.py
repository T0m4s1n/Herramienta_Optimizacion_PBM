import uuid

from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient


class ProjectsApiTestCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.client = APIClient()

        response = cls.client.post(
            "/api/auth/register",
            {"email": "user@example.com", "name": "User", "password": "Password123!"},
            format="json",
        )
        cls.token = response.json()["token"]

        cls.auth = APIClient()
        cls.auth.credentials(HTTP_AUTHORIZATION=f"Bearer {cls.token}")

    def test_health_ok(self):
        response = self.client.get("/api/health")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.json()["ok"], True)

    def test_templates_ok(self):
        response = self.client.get("/api/templates")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("items", response.json())
        self.assertTrue(any(i["id"] == "report" for i in response.json()["items"]))
        self.assertTrue(any(i["id"] == "thesis" for i in response.json()["items"]))

    def test_templates_thesis_includes_style_profile(self):
        response = self.client.get("/api/templates")
        thesis = next(i for i in response.json()["items"] if i["id"] == "thesis")
        self.assertIn("styleProfile", thesis)
        self.assertIn("styledSections", thesis["styleProfile"])
        portada = next(
            s for s in thesis["styleProfile"]["styledSections"] if s["sectionTitle"] == "PORTADA"
        )
        self.assertEqual(portada["layout"], "thesis_cover")

    def test_list_projects_empty(self):
        response = self.auth.get("/api/projects")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.json()["items"], [])

    def test_create_project_validation_error(self):
        response = self.auth.post("/api/projects", {"name": "P1"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.json()["error"]["code"], "VALIDATION_ERROR")

    def test_create_project_invalid_template(self):
        response = self.auth.post("/api/projects", {"name": "P1", "template": "nope"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.json()["error"]["code"], "VALIDATION_ERROR")

    def test_create_project_ok(self):
        response = self.auth.post("/api/projects", {"name": "P1", "template": "report"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIn("project", response.json())
        project = response.json()["project"]
        self.assertEqual(project["name"], "P1")
        self.assertEqual(project["template"], "report")
        self.assertEqual(project["status"], "draft")
        self.assertIsInstance(project["sections"], list)

    def test_create_project_thesis_creates_expected_sections(self):
        response = self.auth.post("/api/projects", {"name": "Tesis", "template": "thesis"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        project = response.json()["project"]
        self.assertEqual(project["template"], "thesis")

        expected_titles = [
            "PORTADA",
            "TABLA DE CONTENIDO",
            "INTRODUCCIÓN",
            "PLANTEAMIENTO DEL PROBLEMA",
            "JUSTIFICACIÓN",
            "OBJETIVOS",
            "METODOLOGÍA",
            "CONCLUSIONES",
            "BIBLIOGRAFÍA",
        ]
        actual_titles = [section["title"] for section in project["sections"]]
        self.assertEqual(actual_titles, expected_titles)

        portada = project["sections"][0]
        self.assertIn("TESIS", portada["body"].upper())
        # Cover seed omits institution until user/org is set (no placeholder blocks).
        self.assertNotIn("NOMBRE DEL ESTUDIANTE", portada["body"])

    def test_thesis_section_order_survives_get_after_create(self):
        """PORTADA always first regardless of generated UUID."""
        for _ in range(5):
            created = self.auth.post(
                "/api/projects",
                {"name": "Tesis order", "template": "thesis"},
                format="json",
            ).json()["project"]
            pid = created["id"]
            fetched = self.auth.get(f"/api/projects/{pid}").json()["project"]
            titles = [s["title"] for s in fetched["sections"]]
            self.assertEqual(titles[0], "PORTADA")
            self.assertEqual(titles[-1], "BIBLIOGRAFÍA")

    def test_patch_sections_preserves_client_order(self):
        """PATCH section array order is persisted and returned the same way."""
        created = self.auth.post(
            "/api/projects", {"name": "Reordenable", "template": "report"}, format="json"
        ).json()["project"]
        pid = created["id"]
        original_sections = created["sections"]
        # Reverse order and send the same ids.
        reordered = [
            {"id": s["id"], "title": s["title"], "body": s.get("body", "")}
            for s in reversed(original_sections)
        ]
        patched = self.auth.patch(
            f"/api/projects/{pid}", {"sections": reordered}, format="json"
        ).json()["project"]
        self.assertEqual(
            [s["title"] for s in patched["sections"]],
            [s["title"] for s in reordered],
        )
        # Subsequent GET also respects the new order.
        fetched = self.auth.get(f"/api/projects/{pid}").json()["project"]
        self.assertEqual(
            [s["title"] for s in fetched["sections"]],
            [s["title"] for s in reordered],
        )

    def test_get_update_delete_project_flow(self):
        created = self.auth.post("/api/projects", {"name": "P1", "template": "blank"}, format="json").json()["project"]
        project_id = created["id"]

        response = self.auth.get(f"/api/projects/{project_id}")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.json()["project"]["id"], project_id)

        new_section_id = str(uuid.uuid4())
        patch_payload = {
            "name": "P1 Updated",
            "status": "review",
            "sections": [
                {"id": new_section_id, "title": "Intro", "body": "<p>Hola</p>"},
            ],
        }
        response2 = self.auth.patch(f"/api/projects/{project_id}", patch_payload, format="json")
        self.assertEqual(response2.status_code, status.HTTP_200_OK)
        self.assertEqual(response2.json()["project"]["name"], "P1 Updated")
        self.assertEqual(response2.json()["project"]["status"], "review")
        self.assertEqual(len(response2.json()["project"]["sections"]), 1)
        self.assertEqual(response2.json()["project"]["sections"][0]["id"], new_section_id)

        response3 = self.auth.delete(f"/api/projects/{project_id}")
        self.assertEqual(response3.status_code, status.HTTP_200_OK)
        self.assertEqual(response3.json()["ok"], True)

        response4 = self.auth.get(f"/api/projects/{project_id}")
        self.assertEqual(response4.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(response4.json()["error"]["code"], "NOT_FOUND")

    def test_update_project_invalid_status(self):
        created = self.auth.post("/api/projects", {"name": "P1", "template": "blank"}, format="json").json()["project"]
        project_id = created["id"]
        response = self.auth.patch(f"/api/projects/{project_id}", {"status": "nope"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.json()["error"]["code"], "VALIDATION_ERROR")

    def test_update_project_invalid_template(self):
        created = self.auth.post("/api/projects", {"name": "P1", "template": "blank"}, format="json").json()["project"]
        project_id = created["id"]
        response = self.auth.patch(f"/api/projects/{project_id}", {"template": "not-a-template"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.json()["error"]["code"], "VALIDATION_ERROR")

    def test_update_project_invalid_sections_payload(self):
        created = self.auth.post("/api/projects", {"name": "P1", "template": "blank"}, format="json").json()["project"]
        project_id = created["id"]
        response = self.auth.patch(f"/api/projects/{project_id}", {"sections": "bad"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.json()["error"]["code"], "VALIDATION_ERROR")

    def test_projects_requires_auth(self):
        response = self.client.get("/api/projects")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_create_project_blank_has_default_section(self):
        response = self.auth.post("/api/projects", {"name": "B", "template": "blank"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        sections = response.json()["project"]["sections"]
        self.assertEqual(len(sections), 1)
        self.assertEqual(sections[0]["title"], "Contenido principal")

    def test_patch_saved_citations(self):
        """APA citation library serialized on PATCH/GET."""
        created = self.auth.post("/api/projects", {"name": "Citas", "template": "blank"}, format="json").json()[
            "project"
        ]
        pid = created["id"]
        self.assertEqual(created.get("savedCitations", []), [])

        cite_id = str(uuid.uuid4())
        body = [
            {
                "id": cite_id,
                "apa": "Doe, J. (2024). Título de prueba Journal, 12(3), 1–12.",
                "authors": "Doe",
                "title": "Título",
                "year": "2024",
                "source": "user",
                "savedAt": "2026-05-01T00:00:00Z",
            }
        ]
        patched = self.auth.patch(f"/api/projects/{pid}", {"savedCitations": body}, format="json")
        self.assertEqual(patched.status_code, status.HTTP_200_OK)
        sc = patched.json()["project"]["savedCitations"]
        self.assertEqual(len(sc), 1)
        self.assertEqual(sc[0]["apa"], body[0]["apa"])
        self.assertEqual(sc[0]["source"], "user")

        fetched = self.auth.get(f"/api/projects/{pid}").json()["project"]
        self.assertEqual(len(fetched["savedCitations"]), 1)

    def test_patch_saved_citations_invalid(self):
        created = self.auth.post("/api/projects", {"name": "BadCite", "template": "blank"}, format="json").json()[
            "project"
        ]
        pid = created["id"]
        bad = self.auth.patch(f"/api/projects/{pid}", {"savedCitations": [{}]}, format="json")
        self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)

    def test_patch_editor_change_history(self):
        created = self.auth.post(
            "/api/projects", {"name": "Hist", "template": "blank"}, format="json"
        ).json()["project"]
        pid = created["id"]
        self.assertEqual(created.get("editorChangeHistory", []), [])

        entry_id = str(uuid.uuid4())
        body = [
            {
                "id": entry_id,
                "text": "Documento guardado automáticamente",
                "createdAt": "2026-05-19T12:00:00+00:00",
            }
        ]
        patched = self.auth.patch(
            f"/api/projects/{pid}", {"editorChangeHistory": body}, format="json"
        )
        self.assertEqual(patched.status_code, status.HTTP_200_OK)
        hist = patched.json()["project"]["editorChangeHistory"]
        self.assertEqual(len(hist), 1)
        self.assertEqual(hist[0]["text"], body[0]["text"])

        fetched = self.auth.get(f"/api/projects/{pid}").json()["project"]
        self.assertEqual(len(fetched["editorChangeHistory"]), 1)

    def test_patch_editor_change_history_invalid(self):
        created = self.auth.post(
            "/api/projects", {"name": "BadHist", "template": "blank"}, format="json"
        ).json()["project"]
        pid = created["id"]
        bad = self.auth.patch(
            f"/api/projects/{pid}", {"editorChangeHistory": "not-a-list"}, format="json"
        )
        self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)

    def test_patch_editor_document_snapshots(self):
        created = self.auth.post(
            "/api/projects", {"name": "Snaps", "template": "blank"}, format="json"
        ).json()["project"]
        pid = created["id"]
        section_id = created["sections"][0]["id"]
        body = [
            {
                "id": str(uuid.uuid4()),
                "label": "Antes del chat",
                "createdAt": "2026-05-19T12:00:00+00:00",
                "reason": "chat_pending",
                "data": {
                    "name": "Snaps",
                    "sections": [
                        {
                            "id": section_id,
                            "title": created["sections"][0]["title"],
                            "body": "Cuerpo guardado",
                            "bodyPm": {},
                        }
                    ],
                    "editorDocumentPm": {},
                    "documentFormat": "apa7",
                    "documentFormatOverrides": {},
                    "savedCitations": [],
                    "thesisCover": {},
                    "editorStyleProfile": {},
                },
            }
        ]
        patched = self.auth.patch(
            f"/api/projects/{pid}", {"editorDocumentSnapshots": body}, format="json"
        )
        self.assertEqual(patched.status_code, status.HTTP_200_OK)
        snaps = patched.json()["project"]["editorDocumentSnapshots"]
        self.assertEqual(len(snaps), 1)
        self.assertEqual(snaps[0]["label"], "Antes del chat")

    def test_user_templates_crud_and_project_with_ref(self):
        create_tpl = self.auth.post(
            "/api/user-templates",
            {
                "name": "Mi guía",
                "description": "test",
                "structureHint": "Sigue esto",
                "sections": [{"title": "A", "minParagraphs": 2}, {"title": "B", "minParagraphs": 3}],
            },
            format="json",
        )
        self.assertEqual(create_tpl.status_code, status.HTTP_201_CREATED)
        tid = create_tpl.json()["item"]["id"]
        ref = f"user:{tid}"

        listed = self.auth.get("/api/user-templates")
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertTrue(any(i["id"] == tid for i in listed.json()["items"]))

        proj = self.auth.post("/api/projects", {"name": "P user tpl", "template": ref}, format="json")
        self.assertEqual(proj.status_code, status.HTTP_201_CREATED)
        p = proj.json()["project"]
        self.assertEqual(p["template"], ref)
        titles = [s["title"] for s in p["sections"]]
        self.assertEqual(titles, ["A", "B"])

        other = APIClient()
        reg = other.post(
            "/api/auth/register",
            {"email": "other@example.com", "name": "O", "password": "Password123!"},
            format="json",
        )
        self.assertEqual(reg.status_code, status.HTTP_201_CREATED)
        other.credentials(HTTP_AUTHORIZATION=f"Bearer {reg.json()['token']}")
        self.assertEqual(other.post("/api/projects", {"name": "X", "template": ref}, format="json").status_code, 400)

        deleted = self.auth.delete(f"/api/user-templates/{tid}")
        self.assertEqual(deleted.status_code, status.HTTP_409_CONFLICT)

        del_proj = self.auth.delete(f"/api/projects/{p['id']}")
        self.assertEqual(del_proj.status_code, status.HTTP_200_OK)

        deleted2 = self.auth.delete(f"/api/user-templates/{tid}")
        self.assertEqual(deleted2.status_code, status.HTTP_200_OK)

