"""Brief AI suggestions: text extraction, prompt/parse helpers and the ai-suggest endpoint."""

import io
import json
import tempfile
import uuid
import zipfile
from unittest.mock import patch

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase, TestCase, override_settings
from rest_framework import status
from rest_framework.test import APIClient

from projects.ai_provider import AIProviderError, AIProviderResult
from projects.requirements_ai import (
    build_brief_prompt,
    clip_sources,
    extract_text,
    parse_brief_json,
    resolve_attachment_mime,
)

DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def make_docx(paragraphs):
    ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    body = "".join(f"<w:p><w:r><w:t>{p}</w:t></w:r></w:p>" for p in paragraphs)
    xml = f'<?xml version="1.0"?><w:document xmlns:w="{ns}"><w:body>{body}</w:body></w:document>'
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("word/document.xml", xml)
    return buf.getvalue()


def make_pdf(text):
    from pypdf import PdfWriter
    from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

    writer = PdfWriter()
    page = writer.add_blank_page(width=300, height=200)
    font = DictionaryObject(
        {
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject("/Helvetica"),
        }
    )
    page[NameObject("/Resources")] = DictionaryObject(
        {NameObject("/Font"): DictionaryObject({NameObject("/F1"): writer._add_object(font)})}
    )
    stream = DecodedStreamObject()
    stream.set_data(f"BT /F1 12 Tf 20 100 Td ({text}) Tj ET".encode("latin-1"))
    page[NameObject("/Contents")] = writer._add_object(stream)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


class ExtractTextTestCase(SimpleTestCase):
    def test_plain_text(self):
        self.assertEqual(extract_text("hola ñandú".encode(), "text/plain"), "hola ñandú")

    def test_docx_paragraphs(self):
        raw = make_docx(["Primer párrafo", "Segundo párrafo"])
        self.assertEqual(extract_text(raw, DOCX_MIME), "Primer párrafo\nSegundo párrafo")

    def test_pdf_text(self):
        self.assertIn("Objetivo del estudio", extract_text(make_pdf("Objetivo del estudio"), "application/pdf"))

    def test_unreadable_formats_return_empty_not_bytes(self):
        self.assertEqual(extract_text(b"%PDF-garbage\x00\x01", "application/pdf"), "")
        self.assertEqual(extract_text(b"\xd0\xcf\x11\xe0binary", "application/msword"), "")
        self.assertEqual(extract_text(b"not a zip", DOCX_MIME), "")
        self.assertEqual(extract_text(b"", "text/plain"), "")


class MimeResolutionTestCase(SimpleTestCase):
    def test_declared_allowed_mime_wins(self):
        self.assertEqual(resolve_attachment_mime("a.bin", "application/pdf"), "application/pdf")

    def test_falls_back_to_extension(self):
        self.assertEqual(resolve_attachment_mime("notas.md", ""), "text/markdown")
        self.assertEqual(resolve_attachment_mime("Informe.DOCX", "application/octet-stream"), DOCX_MIME)

    def test_unknown_stays_unknown(self):
        self.assertNotIn(resolve_attachment_mime("tabla.xlsx", ""), {"application/pdf", "text/plain"})


class PromptAndParseTestCase(SimpleTestCase):
    def test_prompt_includes_inputs_and_skips_requested_fields_from_current(self):
        system, user = build_brief_prompt(
            project_name="Tesis X",
            template_label="Tesis académica",
            template_guide="",
            sections=["Introducción", "Metodología"],
            description="Estudio sobre riego",
            current={"objetivo": "Medir consumo", "audiencia": "vieja audiencia"},
            fields=["audiencia", "tono"],
            sources=[("datos.txt", "contenido del archivo")],
        )
        self.assertIn("JSON", system)
        self.assertIn("Estudio sobre riego", user)
        self.assertIn("objetivo: Medir consumo", user)
        self.assertNotIn("vieja audiencia", user)  # requested field is regenerated, not shown as fixed
        self.assertIn("contenido del archivo", user)
        self.assertIn('"tono"', user)

    def test_parse_plain_and_fenced_json(self):
        self.assertEqual(parse_brief_json('{"tono": " formal "}', ["tono"]), {"tono": "formal"})
        self.assertEqual(parse_brief_json('```json\n{"tono": "formal"}\n```', ["tono"]), {"tono": "formal"})

    def test_parse_only_requested_fields_and_lists(self):
        out = parse_brief_json('{"tono": "x", "ideas": ["a", "b"], "otro": "y"}', ["ideas"])
        self.assertEqual(out, {"ideas": "- a\n- b"})

    def test_parse_drops_no_data_placeholders(self):
        raw = json.dumps(
            {
                "historias": "No se proporcionan antecedentes ni historias en la información disponible.",
                "contexto": "Sin información suficiente.",
                "documentos": "N/A",
                "ideas": "No hay suficientes estudios sobre energía solar en escuelas rurales de Boyacá.",
            }
        )
        out = parse_brief_json(raw, ["historias", "contexto", "documentos", "ideas"])
        # Real content that happens to start with «No hay…» stays.
        self.assertEqual(list(out), ["ideas"])

    def test_parse_invalid(self):
        self.assertIsNone(parse_brief_json("no json here", ["tono"]))
        self.assertIsNone(parse_brief_json("[1, 2]", ["tono"]))

    def test_clip_sources_shares_budget(self):
        out = clip_sources([("a", "x" * 10000), ("b", "y" * 10000), ("c", "")], budget=6000)
        self.assertEqual([n for n, _ in out], ["a", "b"])
        self.assertTrue(all(len(t) <= 3000 + 20 for _, t in out))


@override_settings(MEDIA_ROOT=tempfile.gettempdir())
class AISuggestEndpointTestCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        token = APIClient().post(
            "/api/auth/register",
            {"email": "brief@example.com", "name": "Brief", "password": "Password123!"},
            format="json",
        ).json()["token"]
        cls.auth = APIClient()
        cls.auth.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    def setUp(self):
        cache.clear()
        self.pid = self.auth.post("/api/projects", {"name": "Tesis riego", "template": "thesis"}, format="json").json()[
            "project"
        ]["id"]
        self.url = f"/api/projects/{self.pid}/requirements/ai-suggest"

    def upload(self, name, data, content_type):
        res = self.auth.post(
            f"/api/projects/{self.pid}/requirements/attachments",
            {"file": SimpleUploadedFile(name, data, content_type=content_type)},
            format="multipart",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED, res.content)
        return res.json()["attachment"]["id"]

    @patch("projects.ai_views.chat_completion_streamed")
    def test_fills_only_empty_fields_by_default_using_attachments(self, mock_chat):
        att = self.upload("brief.docx", make_docx(["Proyecto de riego por goteo en Valle Alto"]), DOCX_MIME)
        mock_chat.return_value = AIProviderResult(
            text='{"objetivo": "NO", "audiencia": "Jurado", "tono": "Formal", "contexto": "Riego"}'
        )
        res = self.auth.post(
            self.url,
            {"description": "Tesis de ingeniería", "current": {"objetivo": "Medir eficiencia"}},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK, res.content)
        body = res.json()
        self.assertNotIn("objetivo", body["suggestions"])  # was already filled
        self.assertEqual(body["suggestions"]["audiencia"], "Jurado")
        self.assertEqual(body["sources"], [{"attachmentId": att, "filename": "brief.docx", "readable": True}])
        prompt = mock_chat.call_args.kwargs["user"]
        self.assertIn("Valle Alto", prompt)
        self.assertIn("Tesis académica", prompt)
        self.assertIn("Medir eficiencia", prompt)

    @patch("projects.ai_views.chat_completion_streamed")
    def test_explicit_fields_regenerate_a_single_field(self, mock_chat):
        mock_chat.return_value = AIProviderResult(text='{"tono": "Técnico", "audiencia": "X"}')
        res = self.auth.post(self.url, {"fields": ["tono"], "current": {"tono": "viejo"}}, format="json")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.json()["suggestions"], {"tono": "Técnico"})

    @patch("projects.ai_views.chat_completion_streamed")
    def test_nothing_to_fill_skips_ai(self, mock_chat):
        full = {f: "x" for f in ["objetivo", "audiencia", "tono", "contexto", "historias", "ideas", "documentos"]}
        res = self.auth.post(self.url, {"current": full}, format="json")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.json()["suggestions"], {})
        mock_chat.assert_not_called()

    def test_validation_errors(self):
        self.assertEqual(self.auth.post(self.url, {"fields": "tono"}, format="json").status_code, 400)
        self.assertEqual(self.auth.post(self.url, {"fields": ["nope"]}, format="json").status_code, 400)
        self.assertEqual(self.auth.post(self.url, {"attachmentIds": "x"}, format="json").status_code, 400)
        self.assertEqual(self.auth.post(self.url, {"attachmentIds": ["bad-id"]}, format="json").status_code, 400)

    @patch("projects.ai_views.chat_completion_streamed")
    def test_ai_errors(self, mock_chat):
        mock_chat.side_effect = AIProviderError("AI_PROVIDER_ERROR", "AI provider error")
        self.assertEqual(self.auth.post(self.url, {}, format="json").status_code, 503)
        mock_chat.side_effect = None
        mock_chat.return_value = AIProviderResult(text="lo siento, no puedo")
        self.assertEqual(self.auth.post(self.url, {}, format="json").status_code, 502)

    def test_foreign_or_missing_project(self):
        res = self.auth.post(f"/api/projects/{uuid.uuid4()}/requirements/ai-suggest", {}, format="json")
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)

    def test_upload_infers_mime_from_extension(self):
        res = self.auth.post(
            f"/api/projects/{self.pid}/requirements/attachments",
            {"file": SimpleUploadedFile("notas.md", b"# Notas", content_type="application/octet-stream")},
            format="multipart",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.json()["attachment"]["mimeType"], "text/markdown")
