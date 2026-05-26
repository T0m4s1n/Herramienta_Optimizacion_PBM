"""Tests for mermaid sanitization in ai_chat_agent and prepare_jobs."""
from unittest.mock import patch, MagicMock
from django.test import TestCase

from accounts.models import User
from projects.models import Project

_user_counter = [0]


def _make_project():
    _user_counter[0] += 1
    user = User.objects.create_user(
        email=f"mermaid_test_{_user_counter[0]}@example.com",
        password="P@ssword1!",
        name="Test",
    )
    return Project.objects.create(
        owner=user,
        name="Mermaid Test",
        template=Project.TEMPLATE_THESIS,
        status=Project.STATUS_DRAFT,
    )


class MermaidFencedSanitizerTest(TestCase):
    """Fenced ```mermaid...``` blocks are replaced with rendered image."""

    def test_fenced_with_keyword(self):
        from projects.ai_chat_agent import _substitute_media_placeholders

        body = "Aquí hay un diagrama:\n\n```mermaid\ngraph TD\nA-->B\n```\n\nFin."
        project = _make_project()

        # Patch create_diagram directly — avoids ThreadPoolExecutor + TestCase DB isolation issues
        with patch("projects.prepare_tools.create_diagram") as mock_create:
            mock_create.return_value = {"url": "http://test.example.com/diagram.svg", "asset_id": "fake"}

            result = _substitute_media_placeholders(body, project)

        # The raw mermaid fenced block must be gone
        self.assertNotIn("```mermaid", result)
        self.assertNotIn("A-->B", result)
        # A rendered image should appear
        self.assertIn("![", result)

    def test_fenced_without_keyword(self):
        from projects.ai_chat_agent import _substitute_media_placeholders

        body = "Diagrama:\n\n```\ngraph TD\nA[Inicio] --> B[Fin]\n```"
        project = _make_project()

        with patch("projects.prepare_tools.create_diagram") as mock_create:
            mock_create.return_value = {"url": "http://test.example.com/diagram.svg", "asset_id": "fake"}

            result = _substitute_media_placeholders(body, project)

        # The raw code block must be gone; A[Inicio] is distinct enough
        self.assertNotIn("A[Inicio]", result)
        self.assertNotIn("```", result)


class MermaidBareSanitizerTest(TestCase):
    """Bare mermaid\\ngraph TD... (no backticks) is caught and removed/replaced."""

    def test_bare_mermaid_prefix(self):
        from projects.ai_chat_agent import _substitute_media_placeholders

        # Exact pattern the user reported
        body = (
            "Planteamiento del problema involucra el siguiente flujo:\n\n"
            "mermaid\n"
            "graph TD\n"
            "A[Administración] --> B(Unión al RG)\n"
            "B --> C{Complejo}\n\n"
            "Como se observa..."
        )
        project = _make_project()

        with patch("projects.prepare_tools.create_diagram") as mock_create:
            mock_create.return_value = {"url": "http://test.example.com/diagram.svg", "asset_id": "fake"}

            result = _substitute_media_placeholders(body, project)

        # The bare mermaid code lines should NOT appear as raw text in output.
        # "A[Administración]" and "B --> C{Complejo}" are distinct mermaid-only lines.
        self.assertNotIn("A[Administración]", result)
        self.assertNotIn("B --> C{Complejo}", result)
        # The surrounding prose must still be there
        self.assertIn("Como se observa", result)

    def test_bare_kroki_failure_removes_block(self):
        from projects.ai_chat_agent import _substitute_media_placeholders
        from urllib.error import URLError

        body = "Descripción:\n\nmermaid\ngraph TD\nA-->B\n\nTexto normal."
        project = _make_project()

        with patch("projects.prepare_tools.urlopen") as mock_urlopen:
            mock_urlopen.side_effect = URLError("timeout")

            result = _substitute_media_placeholders(body, project)

        # On failure, the raw mermaid code lines must not appear standalone
        self.assertNotIn("A-->B", result)
        # The surrounding text should still be there
        self.assertIn("Texto normal.", result)

    def test_clean_body_unchanged(self):
        from projects.ai_chat_agent import _substitute_media_placeholders

        body = "Este texto es limpio. No hay diagramas.\n\nSolo párrafos normales."
        project = _make_project()

        result = _substitute_media_placeholders(body, project)

        self.assertEqual(result, body)


class MermaidSanitizerInPrepareJobsTest(TestCase):
    """_sanitize_mermaid_in_body in prepare_jobs removes raw mermaid blocks."""

    def test_sanitize_bare_mermaid_removes_on_kroki_failure(self):
        from urllib.error import URLError
        from projects.prepare_jobs import _sanitize_mermaid_in_body

        project = _make_project()
        body = "Introducción del tema.\n\nmermaid\ngraph TD\nA-->B\n\nConclusion."

        with patch("projects.prepare_tools.urlopen") as mock_urlopen:
            mock_urlopen.side_effect = URLError("timeout")
            result = _sanitize_mermaid_in_body(body, project)

        self.assertNotIn("mermaid", result.lower())
        self.assertNotIn("graph TD", result)
        self.assertIn("Conclusion.", result)

    def test_sanitize_fenced_mermaid_renders_on_success(self):
        from projects.prepare_jobs import _sanitize_mermaid_in_body

        project = _make_project()
        body = "Descripción:\n\n```mermaid\nflowchart LR\nA-->B\n```\n\nFin."
        fake_svg = b"<svg xmlns='http://www.w3.org/2000/svg'></svg>"

        with patch("projects.prepare_tools.urlopen") as mock_urlopen:
            resp = MagicMock()
            resp.read.return_value = fake_svg
            resp.__enter__ = lambda s: s
            resp.__exit__ = MagicMock(return_value=False)
            mock_urlopen.return_value = resp

            result = _sanitize_mermaid_in_body(body, project)

        # Raw fenced block must be gone
        self.assertNotIn("```mermaid", result)
        # Mermaid-specific code lines must not appear as standalone source
        self.assertNotIn("A-->B", result)
        # A rendered image must appear
        self.assertIn("![", result)

    def test_sanitize_clean_body_unchanged(self):
        from projects.prepare_jobs import _sanitize_mermaid_in_body

        project = _make_project()
        body = "Solo texto académico. Sin diagramas. Párrafos normales."

        result = _sanitize_mermaid_in_body(body, project)

        self.assertEqual(result, body)
