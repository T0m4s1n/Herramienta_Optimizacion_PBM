"""Tests para projects.prepare_tools (find_web_image, create_diagram, add_citation).

Todas las llamadas HTTP externas están mockeadas para no hacer hits reales en CI.
"""
import json
from io import BytesIO
from unittest.mock import MagicMock, patch

from django.test import TestCase, override_settings

from accounts.models import User
from projects.models import Project, ProjectAsset
from projects.prepare_tools import add_citation, create_diagram, find_web_image

# Forzar filesystem local durante tests (sin R2).
_TEST_MEDIA = {"DEFAULT_FILE_STORAGE": "django.core.files.storage.FileSystemStorage"}


def _make_project() -> Project:
    user = User.objects.create_user(email=f"u{Project.objects.count()}@x.com", password="P@ssword1!", name="U")
    return Project.objects.create(owner=user, name="Test", template=Project.TEMPLATE_BLANK)


def _fake_urlopen(responses: list):
    """Devuelve un context manager que itera sobre las responses dadas."""
    call_count = [0]

    class FakeResp:
        def __init__(self, data: bytes):
            self._data = data

        def read(self):
            return self._data

        def __enter__(self):
            return self

        def __exit__(self, *a):
            pass

    empty_wiki = json.dumps({"query": {"pages": {}}}).encode("utf-8")

    def _urlopen(req, timeout=None):
        idx = call_count[0]
        call_count[0] += 1
        if idx < len(responses):
            return FakeResp(responses[idx])
        return FakeResp(empty_wiki)

    return _urlopen


@override_settings(**_TEST_MEDIA)
class FindWebImageTestCase(TestCase):
    def setUp(self):
        self.project = _make_project()

    def _wikimedia_api_response(
        self,
        url: str,
        mime: str = "image/png",
        size: int = 1000,
        width: int = 800,
        extmetadata: dict | None = None,
    ) -> bytes:
        imageinfo: dict = {"url": url, "mime": mime, "size": size, "width": width}
        if extmetadata is not None:
            imageinfo["extmetadata"] = extmetadata
        data = {
            "query": {
                "pages": {
                    "12345": {
                        "title": "File:Test.png",
                        "imageinfo": [imageinfo],
                    }
                }
            }
        }
        return json.dumps(data).encode("utf-8")

    def test_creates_asset_on_success(self):
        fake_image = b"\x89PNG\r\n\x1a\n" + b"\x00" * 100  # fake PNG bytes
        api_resp = self._wikimedia_api_response("https://upload.wikimedia.org/test.png")

        with patch("projects.prepare_tools.urlopen", side_effect=_fake_urlopen([api_resp, fake_image])):
            result = find_web_image(self.project, query="neural network diagram", alt="Red neuronal")

        self.assertIn("asset_id", result, f"Expected asset_id in result, got: {result}")
        self.assertIn("url", result)
        self.assertIn("attribution", result)
        self.assertTrue(len(result["attribution"]) > 0)

        asset = ProjectAsset.objects.get(id=result["asset_id"])
        self.assertEqual(asset.project, self.project)
        self.assertEqual(asset.mime_type, "image/png")
        self.assertIn("Red neuronal", asset.alt_text)

    def test_empty_query_returns_error(self):
        result = find_web_image(self.project, query="", alt="alt")
        self.assertIn("error", result)

    def test_no_matching_mime_returns_error(self):
        api_resp = self._wikimedia_api_response(
            "https://upload.wikimedia.org/test.tif", mime="image/tiff"
        )
        with patch("projects.prepare_tools.urlopen", side_effect=_fake_urlopen([api_resp] * 4)):
            result = find_web_image(self.project, query="something", alt="alt")
        self.assertIn("error", result)

    def test_file_too_large_returns_error(self):
        big_size = 11 * 1024 * 1024
        api_resp = self._wikimedia_api_response(
            "https://upload.wikimedia.org/huge.png", size=big_size
        )
        with patch("projects.prepare_tools.urlopen", side_effect=_fake_urlopen([api_resp] * 4)):
            result = find_web_image(self.project, query="huge", alt="alt")
        self.assertIn("error", result)

    def test_network_error_returns_error(self):
        from urllib.error import URLError

        with patch("projects.prepare_tools.urlopen", side_effect=URLError("network")):
            result = find_web_image(self.project, query="test", alt="alt")
        self.assertIn("error", result)

    def test_svg_mime_rejected(self):
        """SVG images must be filtered out (XSS risk)."""
        api_resp = self._wikimedia_api_response(
            "https://upload.wikimedia.org/diagram.svg",
            mime="image/svg+xml",
            width=800,
        )
        with patch("projects.prepare_tools.urlopen", side_effect=_fake_urlopen([api_resp] * 4)):
            result = find_web_image(self.project, query="diagram", alt="Diagrama")
        self.assertIn("error", result)

    def test_narrow_image_rejected(self):
        """Images below _MIN_WIDTH_PX must be filtered out."""
        api_resp = self._wikimedia_api_response(
            "https://upload.wikimedia.org/tiny.png",
            mime="image/png",
            width=100,
        )
        with patch("projects.prepare_tools.urlopen", side_effect=_fake_urlopen([api_resp] * 4)):
            result = find_web_image(self.project, query="tiny image", alt="Small")
        self.assertIn("error", result)


@override_settings(**_TEST_MEDIA)
class CreateDiagramTestCase(TestCase):
    def setUp(self):
        self.project = _make_project()

    def test_creates_asset_on_success(self):
        fake_svg = b'<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>'
        with patch("projects.prepare_tools.urlopen", side_effect=_fake_urlopen([fake_svg])):
            result = create_diagram(
                self.project,
                mermaid_source="flowchart LR\n  A --> B",
                caption="Flujo de datos",
            )

        self.assertIn("asset_id", result, f"Expected asset_id, got: {result}")
        self.assertIn("url", result)

        asset = ProjectAsset.objects.get(id=result["asset_id"])
        self.assertEqual(asset.mime_type, "image/svg+xml")
        self.assertEqual(asset.alt_text, "Flujo de datos")

    def test_empty_source_returns_error(self):
        result = create_diagram(self.project, mermaid_source="", caption="cap")
        self.assertIn("error", result)

    def test_non_svg_response_returns_error(self):
        with patch("projects.prepare_tools.urlopen", side_effect=_fake_urlopen([b"not svg content"])):
            result = create_diagram(self.project, mermaid_source="graph LR\n A-->B", caption="c")
        self.assertIn("error", result)

    def test_network_error_returns_error(self):
        from urllib.error import URLError

        with patch("projects.prepare_tools.urlopen", side_effect=URLError("timeout")):
            result = create_diagram(self.project, mermaid_source="flowchart LR\nA-->B", caption="c")
        self.assertIn("error", result)


class AddCitationTestCase(TestCase):
    def setUp(self):
        self.project = _make_project()

    def test_adds_citation(self):
        ref = {
            "apa": "García, J. (2020). Machine Learning. Editorial Tech.",
            "authors": "García, J.",
            "title": "Machine Learning",
            "year": "2020",
        }
        result = add_citation(self.project, ref)
        self.assertIn("citation_id", result)
        self.assertNotIn("error", result)

        self.project.refresh_from_db()
        cites = self.project.saved_citations
        self.assertEqual(len(cites), 1)
        self.assertEqual(cites[0]["apa"], ref["apa"])
        self.assertEqual(cites[0]["source"], "ai")

    def test_duplicate_returns_existing_id(self):
        ref = {"apa": "García, J. (2020). ML. Tech."}
        r1 = add_citation(self.project, ref)
        r2 = add_citation(self.project, ref)

        self.assertEqual(r1["citation_id"], r2["citation_id"])
        self.assertTrue(r2.get("duplicate"))

        self.project.refresh_from_db()
        self.assertEqual(len(self.project.saved_citations), 1)

    def test_empty_apa_returns_error(self):
        result = add_citation(self.project, {"apa": ""})
        self.assertIn("error", result)

    def test_citation_limit(self):
        # Preload 160 citations
        citations = [{"id": f"id{i}", "apa": f"Ref {i}. (2020).", "source": "user", "savedAt": "2024-01-01T00:00:00"} for i in range(160)]
        self.project.saved_citations = citations
        self.project.save(update_fields=["saved_citations"])

        result = add_citation(self.project, {"apa": "Nueva cita 2024."})
        self.assertIn("error", result)
        self.assertIn("160", result["error"])
