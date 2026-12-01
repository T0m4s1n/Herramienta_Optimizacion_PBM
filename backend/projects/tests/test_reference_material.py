"""The user's attached files must reach every AI path that writes the document."""

import tempfile
from unittest.mock import patch

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase, TestCase, override_settings
from rest_framework.test import APIClient

from projects.ai_chat_agent import run_agent_chat_stream, run_compose_section_stream
from projects.ai_provider import AIProviderStreamChunk
from projects.models import AIMessage, Project, ProjectRequirements, ProjectSection, RequirementAttachment
from projects.prepare_jobs import _compact_user_prompt_for_prepare, _user_prompt_for_prepare
from projects.reference_material import _chunk, build_reference_block, get_attachment_text, select_excerpts


class SelectExcerptsTestCase(SimpleTestCase):
    def test_small_documents_are_sent_whole(self):
        out = select_excerpts([("a.txt", "uno"), ("b.txt", "dos"), ("vacio.txt", "  ")], "x", 1000)
        self.assertEqual(out, [("a.txt", ["uno"]), ("b.txt", ["dos"])])

    def test_large_document_keeps_opening_and_relevant_chunks_in_order(self):
        filler = [f"Párrafo de relleno número {i} sin relación con nada en particular." * 6 for i in range(40)]
        filler[25] = "La evapotranspiración del cultivo de tomate se midió con lisímetros durante 2023." * 4
        text = "Título: estudio de riego\n" + "\n".join(filler)
        out = select_excerpts([("tesis.txt", text)], "metodología evapotranspiración tomate", 3000)
        self.assertEqual(len(out), 1)
        pieces = out[0][1]
        self.assertTrue(pieces[0].startswith("Título: estudio de riego"))
        self.assertTrue(any("evapotranspiración" in p for p in pieces))
        self.assertLessEqual(sum(len(p) for p in pieces), 3000)

    def test_accents_and_case_do_not_matter(self):
        filler = "\n".join(["texto irrelevante de relleno " * 20] * 30)
        text = filler + "\nRESULTADOS: la Producción aumentó un 18 %\n" + filler
        pieces = select_excerpts([("d.txt", text)], "produccion", 1500)[0][1]
        self.assertTrue(any("18 %" in p for p in pieces))

    def test_chunk_splits_long_paragraphs(self):
        chunks = _chunk("palabra " * 1000, size=500)
        self.assertTrue(all(len(c) <= 500 for c in chunks))
        self.assertGreater(len(chunks), 10)


@override_settings(MEDIA_ROOT=tempfile.gettempdir())
class ReferenceInjectionTestCase(TestCase):
    def setUp(self):
        cache.clear()
        from accounts.models import User

        self.user = User.objects.create_user(email="ref@example.com", password="Password123!", name="R")
        self.project = Project.objects.create(
            owner=self.user, name="Riego", template=Project.TEMPLATE_REPORT, status=Project.STATUS_DRAFT
        )
        ProjectSection.objects.create(project=self.project, title="Resultados", body="", position=0)
        self.req = ProjectRequirements.objects.create(project=self.project, objetivo="Evaluar riego")
        self.att = RequirementAttachment.objects.create(
            requirements=self.req,
            file=SimpleUploadedFile("datos.txt", "La finca El Retiro pierde el 45 % del agua.".encode()),
            filename="datos.txt",
            mime_type="text/plain",
            size_bytes=44,
        )

    def test_text_is_cached_on_the_row(self):
        self.assertEqual(get_attachment_text(self.att), "La finca El Retiro pierde el 45 % del agua.")
        self.att.refresh_from_db()
        self.assertTrue(self.att.text_extracted)
        with patch("projects.reference_material.read_attachment_text") as read:
            get_attachment_text(self.att)
            read.assert_not_called()

    def test_block_contains_rules_and_file_text(self):
        block = build_reference_block(self.project, "agua", 5000)
        self.assertIn("MATERIAL DE REFERENCIA", block)
        self.assertIn("=== Archivo: datos.txt ===", block)
        self.assertIn("45 %", block)

    def test_no_attachments_no_block(self):
        self.att.delete()
        self.assertEqual(build_reference_block(self.project, "agua", 5000), "")

    def test_prepare_prompts_include_file_text(self):
        self.project.refresh_from_db()
        self.assertIn("El Retiro", _user_prompt_for_prepare(self.project))
        self.assertIn("El Retiro", _compact_user_prompt_for_prepare(self.project))

    def _message(self, prompt):
        return AIMessage.objects.create(project=self.project, prompt=prompt, scope_mode="document")

    @patch("projects.ai_provider.chat_completion_stream")
    def test_section_compose_receives_file_text(self, stream):
        stream.return_value = iter([AIProviderStreamChunk(kind="content", delta="Texto de la sección.")])
        events = list(run_compose_section_stream(self.project, self._message("Redacta la sección Resultados.")))
        self.assertIn("message_completed", events[-1])
        user = stream.call_args.kwargs["user"]
        self.assertTrue(user.startswith("Redacta la sección Resultados."))
        self.assertIn("El Retiro", user)

    @patch("projects.ai_chat_agent.chat_completion_reasoning_with_tools")
    def test_editor_chat_receives_file_text(self, completion):
        completion.return_value = {"role": "assistant", "content": "Respuesta."}
        list(run_agent_chat_stream(self.project, self._message("¿Cuánta agua se pierde?")))
        system = completion.call_args.kwargs["messages"][0]["content"]
        self.assertIn("El Retiro", system)

    def test_upload_extracts_text_immediately(self):
        client = APIClient()
        token = client.post(
            "/api/auth/login", {"email": "ref@example.com", "password": "Password123!"}, format="json"
        ).json()["token"]
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        res = client.post(
            f"/api/projects/{self.project.id}/requirements/attachments",
            {"file": SimpleUploadedFile("nuevo.md", "# Datos\nCaudal de 3 L/h".encode(), content_type="text/markdown")},
            format="multipart",
        )
        self.assertEqual(res.status_code, 201)
        att = RequirementAttachment.objects.get(id=res.json()["attachment"]["id"])
        self.assertTrue(att.text_extracted)
        self.assertIn("3 L/h", att.extracted_text)
