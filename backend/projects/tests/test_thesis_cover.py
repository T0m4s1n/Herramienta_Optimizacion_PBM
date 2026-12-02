"""Tests for thesis cover auto-fill (thesis_cover JSONField)."""
from unittest.mock import MagicMock

from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import User
from projects.document_template_styles import render_thesis_cover_body
from projects.models import Project, ProjectSection
from projects.prepare_jobs import _apply_thesis_cover_tool_call
from projects.views import _build_default_thesis_cover, _merge_thesis_cover_from_request


def _make_user(name: str = "", organization: str = "") -> User:
    idx = User.objects.count()
    u = User.objects.create_user(
        email=f"u{idx}@x.com", password="P@ssword1!", name=name
    )
    if organization:
        u.organization = organization
        u.save(update_fields=["organization"])
    return u


def _make_thesis_project(user: User, name: str = "Mi tesis") -> Project:
    return Project.objects.create(owner=user, name=name, template=Project.TEMPLATE_THESIS)


def _make_api_client(user: User) -> APIClient:
    """APIClient with authenticated user and mock session satisfying Session2FAVerified."""
    mock_session = MagicMock()
    mock_session.two_factor_verified = True
    client = APIClient()
    client.force_authenticate(user=user, token=mock_session)
    return client


class RenderThesisCoverBodyTest(TestCase):
    def test_basic_cover(self):
        cover = {
            "title": "Análisis de sistemas",
            "author1": "Juan García",
            "author2": "",
            "advisor": "Dr. Pedro López",
            "university": "UNIVERSIDAD COOPERATIVA",
            "faculty": "FACULTAD DE INGENIERIA",
            "program": "INGENIERIA DE SOFTWARE",
            "city": "PASTO",
            "year": "2026",
        }
        body = render_thesis_cover_body(cover)
        self.assertIn("ANÁLISIS DE SISTEMAS", body)
        self.assertIn("JUAN GARCÍA", body)
        self.assertIn("Asesor: Dr. Pedro López", body)
        self.assertIn("UNIVERSIDAD COOPERATIVA", body)
        self.assertIn("2026", body)

    def test_advisor_prefix_added_if_missing(self):
        cover = {"advisor": "María Pérez"}
        body = render_thesis_cover_body(cover)
        self.assertIn("Asesor: María Pérez", body)

    def test_advisor_prefix_not_doubled(self):
        cover = {"advisor": "Asesor: María Pérez"}
        body = render_thesis_cover_body(cover)
        self.assertEqual(body.count("Asesor:"), 1)

    def test_empty_cover_has_no_placeholders(self):
        body = render_thesis_cover_body({})
        self.assertNotIn("NOMBRE DEL ESTUDIANTE", body)
        self.assertNotIn("TÍTULO DEL TRABAJO", body)

    def test_title_uppercased(self):
        cover = {"title": "análisis comparativo"}
        body = render_thesis_cover_body(cover)
        self.assertIn("ANÁLISIS COMPARATIVO", body)


class BuildDefaultThesisCoverTest(TestCase):
    def test_uses_user_name_as_author1(self):
        user = _make_user(name="Ana Torres")
        project = _make_thesis_project(user, name="Tesis de prueba")
        cover = _build_default_thesis_cover(user, project)
        self.assertEqual(cover["author1"], "ANA TORRES")
        self.assertGreater(cover["confidence"]["author1"], 0.5)

    def test_uses_project_name_as_title(self):
        user = _make_user()
        project = _make_thesis_project(user, name="Análisis NLP")
        cover = _build_default_thesis_cover(user, project)
        self.assertEqual(cover["title"], "ANÁLISIS NLP")
        self.assertGreater(cover["confidence"]["title"], 0.5)

    def test_uses_organization_as_university(self):
        user = _make_user(organization="Universidad del Valle")
        project = _make_thesis_project(user)
        cover = _build_default_thesis_cover(user, project)
        self.assertEqual(cover["university"], "UNIVERSIDAD DEL VALLE")
        self.assertGreaterEqual(cover["confidence"]["university"], 0.55)

    def test_default_university_empty_when_no_org(self):
        user = _make_user()
        project = _make_thesis_project(user)
        cover = _build_default_thesis_cover(user, project)
        self.assertEqual(cover["university"], "")

    def test_advisor_confidence_low(self):
        user = _make_user()
        project = _make_thesis_project(user)
        cover = _build_default_thesis_cover(user, project)
        self.assertLess(cover["confidence"]["advisor"], 0.5)

    def test_year_present(self):
        from datetime import datetime
        user = _make_user()
        project = _make_thesis_project(user)
        cover = _build_default_thesis_cover(user, project)
        self.assertEqual(cover["year"], str(datetime.now().year))


class MergeThesisCoverFromRequestTest(TestCase):
    def _base_cover(self) -> dict:
        return {
            "title": "TESIS ORIGINAL",
            "author1": "JUAN GARCÍA",
            "author2": "",
            "advisor": "",
            "university": "UNIVERSIDAD COOPERATIVA DE COLOMBIA",
            "faculty": "FACULTAD DE INGENIERIA",
            "program": "INGENIERIA",
            "city": "PASTO",
            "year": "2026",
            "confidence": {
                "title": 1.0,
                "author1": 0.7,
                "author2": 0.0,
                "advisor": 0.1,
                "university": 0.5,
                "faculty": 0.5,
                "program": 0.5,
                "city": 0.5,
                "year": 0.9,
            },
        }

    def test_user_can_overwrite_any_field(self):
        """User input always wins, even when the field was at confidence=1.0."""
        base = self._base_cover()
        incoming = {"title": "NUEVO TÍTULO", "confidence": {"title": 1.0}}
        result = _merge_thesis_cover_from_request(base, incoming)
        self.assertEqual(result["title"], "NUEVO TÍTULO")

    def test_updates_unlocked_field(self):
        base = self._base_cover()
        incoming = {"advisor": "Dr. Pedro López", "confidence": {"advisor": 0.8}}
        result = _merge_thesis_cover_from_request(base, incoming)
        self.assertEqual(result["advisor"], "Dr. Pedro López")
        self.assertAlmostEqual(result["confidence"]["advisor"], 0.8, places=5)

    def test_user_confirms_field_sets_confidence_10(self):
        base = self._base_cover()
        incoming = {"author1": "ANA TORRES", "confidence": {"author1": 1.0}}
        result = _merge_thesis_cover_from_request(base, incoming)
        self.assertEqual(result["author1"], "ANA TORRES")
        self.assertEqual(result["confidence"]["author1"], 1.0)

    def test_invalid_incoming_returns_none(self):
        result = _merge_thesis_cover_from_request({}, "not a dict")  # type: ignore[arg-type]
        self.assertIsNone(result)

    def test_missing_fields_not_touched(self):
        """Fields not sent in incoming are preserved as-is."""
        base = self._base_cover()
        incoming = {"advisor": "Dr. X"}
        result = _merge_thesis_cover_from_request(base, incoming)
        self.assertEqual(result["title"], "TESIS ORIGINAL")
        self.assertEqual(result["author1"], "JUAN GARCÍA")

    def test_empty_body_markdown_still_saves_fields(self):
        """An empty text clears a stale AI cover and the typed fields are kept (styles step)."""
        base = {**self._base_cover(), "bodyMarkdown": "TESIS ORIGINAL\n\nJUAN GARCÍA"}
        incoming = {"bodyMarkdown": "", "advisor": "Asesor: Dr. X", "city": "BOGOTÁ"}
        result = _merge_thesis_cover_from_request(base, incoming)
        self.assertEqual(result["bodyMarkdown"], "")
        self.assertEqual(result["advisor"], "Asesor: Dr. X")
        self.assertEqual(result["fields"]["city"], "BOGOTÁ")
        self.assertIn("Asesor: Dr. X", render_thesis_cover_body(result))

    def test_custom_body_markdown_wins(self):
        base = self._base_cover()
        result = _merge_thesis_cover_from_request(base, {"bodyMarkdown": "PORTADA LIBRE", "city": "CALI"})
        self.assertEqual(result["bodyMarkdown"], "PORTADA LIBRE")
        self.assertEqual(result["city"], "PASTO")


class ApplyThesisCoverToolCallTest(TestCase):
    """AI tool calls must respect confidence=1.0 (user-confirmed fields)."""

    def setUp(self):
        user = _make_user(name="Juan García")
        self.project = _make_thesis_project(user, name="Mi tesis")
        ProjectSection.objects.create(
            project=self.project, title="PORTADA", body="placeholder", position=0
        )
        self.project.thesis_cover = {
            "title": "MI TESIS",
            "author1": "JUAN GARCÍA",
            "author2": "",
            "advisor": "",
            "university": "UNIVERSIDAD COOPERATIVA DE COLOMBIA",
            "faculty": "FACULTAD DE INGENIERIA",
            "program": "INGENIERIA",
            "city": "PASTO",
            "year": "2026",
            "confidence": {
                "title": 1.0,
                "author1": 0.7,
                "author2": 0.0,
                "advisor": 0.1,
                "university": 0.5,
                "faculty": 0.5,
                "program": 0.5,
                "city": 0.5,
                "year": 0.9,
            },
        }
        self.project.save()

    def test_ai_does_not_overwrite_locked_field(self):
        args = {"title": "TÍTULO DIFERENTE", "confidence": {"title": 0.9}}
        ok = _apply_thesis_cover_tool_call(self.project, args)
        self.assertFalse(ok)
        self.project.refresh_from_db()
        self.assertEqual(self.project.thesis_cover["title"], "MI TESIS")

    def test_ai_updates_unlocked_field(self):
        args = {"advisor": "Dr. Pedro López", "confidence": {"advisor": 0.8}}
        ok = _apply_thesis_cover_tool_call(self.project, args)
        self.assertTrue(ok)
        self.project.refresh_from_db()
        self.assertEqual(self.project.thesis_cover["advisor"], "Dr. Pedro López")
        self.assertAlmostEqual(self.project.thesis_cover["confidence"]["advisor"], 0.8, places=5)

    def test_ai_updates_regenerate_portada_body(self):
        args = {"advisor": "Dra. Ana Ruiz", "confidence": {"advisor": 0.9}}
        _apply_thesis_cover_tool_call(self.project, args)
        portada = ProjectSection.objects.get(project=self.project, title="PORTADA")
        self.assertIn("Asesor: Dra. Ana Ruiz", portada.body)

    def test_ai_confidence_capped_at_099(self):
        """AI cannot set confidence=1.0 (only the user can)."""
        args = {"author1": "NUEVO AUTOR", "confidence": {"author1": 1.0}}
        _apply_thesis_cover_tool_call(self.project, args)
        self.project.refresh_from_db()
        self.assertLess(self.project.thesis_cover["confidence"]["author1"], 1.0)


class ThesisCoverCreateApiTest(TestCase):
    def setUp(self):
        self.user = _make_user(name="Tomás Flórez", organization="Universidad del Quindío")
        self.client = _make_api_client(self.user)

    def test_create_thesis_populates_thesis_cover(self):
        resp = self.client.post("/api/projects", {"name": "Tesis de NLP", "template": "thesis"}, format="json")
        self.assertEqual(resp.status_code, 201)
        cover = resp.data["project"].get("thesisCover")
        self.assertIsNotNone(cover)
        self.assertEqual(cover["title"], "TESIS DE NLP")
        self.assertEqual(cover["author1"], "TOMÁS FLÓREZ")
        self.assertEqual(cover["university"], "UNIVERSIDAD DEL QUINDÍO")
        self.assertGreater(cover["confidence"]["title"], 0.5)
        self.assertGreater(cover["confidence"]["author1"], 0.5)

    def test_create_thesis_portada_body_matches_cover(self):
        resp = self.client.post("/api/projects", {"name": "Tesis de prueba", "template": "thesis"}, format="json")
        self.assertEqual(resp.status_code, 201)
        cover = resp.data["project"].get("thesisCover", {})
        sections = resp.data["project"].get("sections", [])
        portada = next((s for s in sections if s["title"].upper() == "PORTADA"), None)
        self.assertIsNotNone(portada)
        expected_body = render_thesis_cover_body(cover)
        self.assertEqual(portada["body"], expected_body)

    def test_non_thesis_no_thesis_cover(self):
        resp = self.client.post("/api/projects", {"name": "Mi memo", "template": "memo"}, format="json")
        self.assertEqual(resp.status_code, 201)
        cover = resp.data["project"].get("thesisCover") or {}
        self.assertFalse(cover.get("title"))
        self.assertFalse(cover.get("layoutId"))

    def test_patch_thesis_cover_updates_portada_body(self):
        resp = self.client.post("/api/projects", {"name": "Tesis X", "template": "thesis"}, format="json")
        self.assertEqual(resp.status_code, 201)
        project_id = resp.data["project"]["id"]

        patch_cover = {"advisor": "Dr. Ana López", "confidence": {"advisor": 1.0}}
        resp2 = self.client.patch(
            f"/api/projects/{project_id}",
            {"thesisCover": patch_cover},
            format="json",
        )
        self.assertEqual(resp2.status_code, 200)
        cover2 = resp2.data["project"]["thesisCover"]
        self.assertEqual(cover2["advisor"], "Dr. Ana López")
        self.assertEqual(cover2["confidence"]["advisor"], 1.0)

        sections2 = resp2.data["project"]["sections"]
        portada2 = next((s for s in sections2 if s["title"].upper() == "PORTADA"), None)
        self.assertIsNotNone(portada2)
        self.assertIn("Asesor: Dr. Ana López", portada2["body"])
