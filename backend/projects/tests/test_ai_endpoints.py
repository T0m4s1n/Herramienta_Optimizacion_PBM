import tempfile
import uuid
from unittest.mock import patch

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework import status
from rest_framework.test import APIClient

from backend.ai_config import reload_ai_config
from projects.ai_provider import AIProviderError, AIProviderResult, AIProviderStreamChunk
from projects.models import PrepareJob


class ProjectAIEndpointsTestCase(TestCase):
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

    def setUp(self):
        cache.clear()

    def create_project(self):
        return self.auth.post("/api/projects", {"name": "P1", "template": "blank"}, format="json").json()["project"]

    def test_requirements_put_get_status(self):
        project = self.create_project()
        pid = project["id"]

        r0 = self.auth.get(f"/api/projects/{pid}/requirements/status")
        self.assertEqual(r0.status_code, status.HTTP_200_OK)
        self.assertEqual(r0.json()["hasRequirements"], False)
        self.assertIn("objetivo", r0.json()["missingFields"])

        put = self.auth.put(
            f"/api/projects/{pid}/requirements",
            {"objetivo": "O", "contexto": "C", "tono": "formal"},
            format="json",
        )
        self.assertEqual(put.status_code, status.HTTP_200_OK)
        self.assertEqual(put.json()["requirements"]["projectId"], pid)
        self.assertEqual(put.json()["requirements"]["objetivo"], "O")

        get = self.auth.get(f"/api/projects/{pid}/requirements")
        self.assertEqual(get.status_code, status.HTTP_200_OK)
        self.assertEqual(get.json()["requirements"]["tono"], "formal")

        r1 = self.auth.get(f"/api/projects/{pid}/requirements/status")
        self.assertEqual(r1.status_code, status.HTTP_200_OK)
        self.assertEqual(r1.json()["hasRequirements"], True)
        self.assertEqual(r1.json()["missingFields"], [])

    @override_settings(MEDIA_ROOT=tempfile.gettempdir())
    def test_attachments_upload_and_delete(self):
        project = self.create_project()
        pid = project["id"]

        payload = SimpleUploadedFile("brief.pdf", b"%PDF-1.4\n%", content_type="application/pdf")
        res = self.auth.post(f"/api/projects/{pid}/requirements/attachments", {"file": payload}, format="multipart")
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertIn("attachment", res.json())
        att = res.json()["attachment"]
        self.assertEqual(att["filename"], "brief.pdf")
        self.assertTrue(att["url"])

        del_res = self.auth.delete(f"/api/projects/{pid}/requirements/attachments/{att['id']}")
        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)

    @override_settings(MEDIA_ROOT=tempfile.gettempdir())
    def test_attachment_content_endpoint(self):
        project = self.create_project()
        pid = project["id"]

        payload = SimpleUploadedFile("brief.txt", b"Linea 1\nLinea 2\nLinea 3", content_type="text/plain")
        up = self.auth.post(f"/api/projects/{pid}/requirements/attachments", {"file": payload}, format="multipart")
        self.assertEqual(up.status_code, status.HTTP_201_CREATED)
        att_id = up.json()["attachment"]["id"]

        res = self.auth.get(f"/api/projects/{pid}/requirements/attachments/{att_id}/content?mode=preview&maxChars=12")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        data = res.json()
        self.assertEqual(data["attachmentId"], att_id)
        self.assertEqual(data["mode"], "preview")
        self.assertIn("content", data)
        self.assertIn("truncated", data)

    @override_settings(MEDIA_ROOT=tempfile.gettempdir())
    def test_requirements_autofill_endpoint(self):
        project = self.create_project()
        pid = project["id"]

        payload = SimpleUploadedFile(
            "source.md",
            b"Objetivo: mejorar redaccion academica. Audiencia: estudiantes universitarios.",
            content_type="text/markdown",
        )
        up = self.auth.post(f"/api/projects/{pid}/requirements/attachments", {"file": payload}, format="multipart")
        self.assertEqual(up.status_code, status.HTTP_201_CREATED)
        att_id = up.json()["attachment"]["id"]

        res = self.auth.post(
            f"/api/projects/{pid}/requirements/autofill",
            {"attachmentIds": [att_id], "mergeMode": "suggest"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        data = res.json()
        for key in ["contexto", "historias", "documentos", "ideas", "objetivo", "audiencia", "tono", "sources"]:
            self.assertIn(key, data)
        self.assertEqual(data["sources"][0]["attachmentId"], att_id)

    def test_prepare_requires_requirements(self):
        project = self.create_project()
        pid = project["id"]

        res = self.auth.post(f"/api/projects/{pid}/prepare", format="json")
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(res.json()["error"]["code"], "REQUIREMENTS_REQUIRED")

    def test_prepare_idempotent_while_active(self):
        project = self.create_project()
        pid = project["id"]
        self.auth.put(f"/api/projects/{pid}/requirements", {"objetivo": "O", "contexto": "C"}, format="json")

        with patch("projects.ai_views.enqueue_prepare_job") as enqueue:
            enqueue.return_value = None
            r1 = self.auth.post(f"/api/projects/{pid}/prepare", format="json")
            self.assertEqual(r1.status_code, status.HTTP_202_ACCEPTED)
            job1 = r1.json()["job"]["id"]

            r2 = self.auth.post(f"/api/projects/{pid}/prepare", format="json")
            self.assertEqual(r2.status_code, status.HTTP_202_ACCEPTED)
            job2 = r2.json()["job"]["id"]
            self.assertEqual(job1, job2)

    def test_prepare_accepts_reasoning_effort_payload(self):
        project = self.create_project()
        pid = project["id"]
        self.auth.put(f"/api/projects/{pid}/requirements", {"objetivo": "O", "contexto": "C"}, format="json")

        with patch("projects.ai_views.enqueue_prepare_job") as enqueue:
            enqueue.return_value = None
            res = self.auth.post(
                f"/api/projects/{pid}/prepare",
                {"reasoning": {"effort": "low"}},
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_202_ACCEPTED)
            job = PrepareJob.objects.get(id=res.json()["job"]["id"])
            self.assertEqual(job.reasoning_effort, "low")

    def test_prepare_rejects_invalid_reasoning_effort(self):
        project = self.create_project()
        pid = project["id"]
        self.auth.put(f"/api/projects/{pid}/requirements", {"objetivo": "O", "contexto": "C"}, format="json")
        res = self.auth.post(
            f"/api/projects/{pid}/prepare",
            {"reasoning": {"effort": "ultra"}},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(res.json()["error"]["code"], "VALIDATION_ERROR")

    def test_prepare_events_snapshot_completed(self):
        project = self.create_project()
        pid = project["id"]
        self.auth.put(f"/api/projects/{pid}/requirements", {"objetivo": "O", "contexto": "C"}, format="json")

        with patch("projects.ai_views.enqueue_prepare_job") as enqueue:
            enqueue.return_value = None
            r1 = self.auth.post(f"/api/projects/{pid}/prepare", format="json")
            job_id = r1.json()["job"]["id"]

        PrepareJob.objects.filter(id=job_id).update(status=PrepareJob.STATUS_DONE, progress=100, message="Listo para editar")
        sse = self.auth.get(f"/api/projects/{pid}/prepare/events", HTTP_ACCEPT="text/event-stream")
        self.assertEqual(sse.status_code, status.HTTP_200_OK)
        first = next(iter(sse.streaming_content)).decode("utf-8")
        self.assertIn("event: completed", first)

    def test_prepare_events_snapshot_job_started(self):
        project = self.create_project()
        pid = project["id"]
        self.auth.put(f"/api/projects/{pid}/requirements", {"objetivo": "O", "contexto": "C"}, format="json")

        with patch("projects.ai_views.enqueue_prepare_job") as enqueue:
            enqueue.return_value = None
            r1 = self.auth.post(f"/api/projects/{pid}/prepare", format="json")
            job_id = r1.json()["job"]["id"]

        PrepareJob.objects.filter(id=job_id).update(
            status=PrepareJob.STATUS_RUNNING,
            phase=PrepareJob.PHASE_RECEIVE,
            progress=0,
            message="Iniciando",
        )
        sse = self.auth.get(f"/api/projects/{pid}/prepare/events", HTTP_ACCEPT="text/event-stream")
        self.assertEqual(sse.status_code, status.HTTP_200_OK)
        first = next(iter(sse.streaming_content)).decode("utf-8")
        self.assertIn("event: job_started", first)

    def test_ai_messages_selection_validation(self):
        project = self.create_project()
        pid = project["id"]
        res = self.auth.post(
            f"/api/projects/{pid}/ai/messages",
            {"prompt": "x", "scope": {"mode": "selection"}},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(res.json()["error"]["code"], "AI_MESSAGE_INVALID_SCOPE")

    def test_ai_messages_sync_success(self):
        project = self.create_project()
        pid = project["id"]

        with patch("projects.ai_messages.chat_completion") as chat:
            chat.return_value = AIProviderResult(text="Respuesta IA")
            res = self.auth.post(
                f"/api/projects/{pid}/ai/messages",
                {"prompt": "Hola", "scope": {"mode": "document"}},
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            self.assertEqual(res.json()["message"]["status"], "done")
            self.assertEqual(res.json()["message"]["response"], "Respuesta IA")

    def test_ai_messages_ignores_reasoning_effort_payload(self):
        project = self.create_project()
        pid = project["id"]

        with patch("projects.ai_messages.chat_completion") as chat:
            chat.return_value = AIProviderResult(text="Respuesta IA")
            res = self.auth.post(
                f"/api/projects/{pid}/ai/messages",
                {"prompt": "Hola", "scope": {"mode": "document"}, "reasoning": {"effort": "low"}},
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            chat.assert_called_once()
            from projects.models import AIMessage

            message = AIMessage.objects.get(id=res.json()["message"]["id"])
            self.assertEqual(message.reasoning_effort, "")

    def test_ai_messages_stream_ignores_reasoning_effort(self):
        project = self.create_project()
        pid = project["id"]

        with patch("projects.ai_provider.reasoning_completion_stream") as reasoning_stream:
            with patch("projects.ai_views.chat_completion_stream") as chat_stream:
                chat_stream.return_value = iter([AIProviderStreamChunk(delta="Hola")])
                res = self.auth.post(
                    f"/api/projects/{pid}/ai/messages?stream=1",
                    {"prompt": "Hola", "scope": {"mode": "document"}, "reasoning": {"effort": "high"}},
                    format="json",
                )
                self.assertEqual(res.status_code, status.HTTP_200_OK)
                list(res.streaming_content)
                reasoning_stream.assert_not_called()
                chat_stream.assert_called_once()
                from projects.models import AIMessage

                message = AIMessage.objects.order_by("-created_at").first()
                self.assertEqual(message.reasoning_effort, "")

    def test_ai_messages_async_returns_accepted_with_message_shape(self):
        project = self.create_project()
        pid = project["id"]

        with patch("projects.ai_views.enqueue_ai_message") as enqueue:
            enqueue.return_value = None
            res = self.auth.post(
                f"/api/projects/{pid}/ai/messages?async=1",
                {"prompt": "Hola async", "scope": {"mode": "document"}},
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_202_ACCEPTED)
            self.assertIn("message", res.json())
            self.assertIn("id", res.json()["message"])
            self.assertIn("response", res.json()["message"])
            self.assertEqual(res.json()["message"]["status"], "queued")

    def test_ai_messages_sync_accepts_long_prompt(self):
        project = self.create_project()
        pid = project["id"]
        long_prompt = "Contenido largo. " * 1200

        with patch("projects.ai_messages.chat_completion") as chat:
            chat.return_value = AIProviderResult(text="Respuesta extensa")
            res = self.auth.post(
                f"/api/projects/{pid}/ai/messages",
                {"prompt": long_prompt, "scope": {"mode": "document"}},
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            self.assertEqual(res.json()["message"]["response"], "Respuesta extensa")

    def test_ai_messages_stream_retransmits_deltas_and_persists_response(self):
        project = self.create_project()
        pid = project["id"]

        with patch("projects.ai_views.chat_completion_stream") as stream:
            stream.return_value = iter(
                [
                    AIProviderStreamChunk(delta="Hola"),
                    AIProviderStreamChunk(delta=" mundo"),
                ]
            )
            res = self.auth.post(
                f"/api/projects/{pid}/ai/messages?stream=1",
                {"prompt": "Hola", "scope": {"mode": "document"}},
                format="json",
            )

            self.assertEqual(res.status_code, status.HTTP_200_OK)
            chunks = [c.decode("utf-8") for c in res.streaming_content]
            all_events = "".join(chunks)
            self.assertIn("event: message_started", all_events)
            self.assertIn("event: message_delta", all_events)
            self.assertIn("event: message_completed", all_events)
            self.assertIn('"response":"Hola mundo"', all_events)

            from projects.models import AIMessage

            message = AIMessage.objects.order_by("-created_at").first()
            self.assertIsNotNone(message)
            self.assertEqual(message.status, "done")
            self.assertEqual(message.response, "Hola mundo")

    def test_ai_messages_rejects_stream_with_async(self):
        project = self.create_project()
        pid = project["id"]
        res = self.auth.post(
            f"/api/projects/{pid}/ai/messages?stream=1&async=1",
            {"prompt": "Hola", "scope": {"mode": "document"}},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(res.json()["error"]["code"], "VALIDATION_ERROR")

    def test_ai_document_selection_endpoint(self):
        project = self.create_project()
        pid = project["id"]

        with patch("projects.ai_messages.chat_completion") as chat:
            chat.return_value = AIProviderResult(text="Texto mejorado final.")
            res = self.auth.post(
                f"/api/projects/{pid}/ai/document-selection",
                {
                    "sectionId": "11111111-1111-1111-1111-111111111111",
                    "blockIndex": 0,
                    "selectedText": "texto original",
                    "action": "improve",
                    "context": {
                        "sectionTitle": "INTRODUCCION",
                        "before": "contexto antes",
                        "after": "contexto despues",
                        "documentName": "Mi tesis",
                        "paperSize": "carta",
                    },
                },
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            payload = res.json()
            self.assertEqual(payload["replacementText"], "Texto mejorado final.")
            self.assertIn("message", payload)
            self.assertEqual(payload["message"]["scope"]["mode"], "selection")

    def test_ai_inline_edit_stream_success(self):
        """Endpoint nuevo SSE para edits rápidos: sin AIMessage en DB, streaming chunks."""
        from projects.models import AIMessage

        project = self.create_project()
        pid = project["id"]
        messages_before = AIMessage.objects.count()

        with patch("projects.ai_views.chat_completion_stream") as stream:
            stream.return_value = iter(
                [
                    AIProviderStreamChunk(delta="Texto"),
                    AIProviderStreamChunk(delta=" mejorado."),
                ]
            )
            res = self.auth.post(
                f"/api/projects/{pid}/ai/inline-edit",
                {
                    "selectedText": "texto original",
                    "action": "improve",
                    "context": {
                        "sectionTitle": "INTRODUCCION",
                        "before": "antes",
                        "after": "después",
                        "documentName": "Tesis",
                    },
                },
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            self.assertEqual(res["content-type"], "text/event-stream")
            # `Content-Encoding: identity` evita que algún middleware comprima y bufferee el stream.
            self.assertEqual(res["content-encoding"], "identity")
            payload = "".join(c.decode("utf-8") for c in res.streaming_content)
            # Pre-flush de ~2KB para deshabilitar buffering de proxies/CDN.
            self.assertIn(":", payload[:64])
            self.assertIn("event: started", payload)
            self.assertIn("event: connecting", payload)
            self.assertIn("event: delta", payload)
            self.assertIn("event: completed", payload)
            self.assertIn('"text":"Texto mejorado."', payload)
            self.assertEqual(stream.call_count, 1)
            # CRÍTICO: el endpoint nuevo NO persiste AIMessage en DB.
            self.assertEqual(AIMessage.objects.count(), messages_before)

    def test_ai_inline_edit_stream_ignores_thinking_chunks(self):
        """No debe filtrar reasoning_content al cliente (pensamientos en inglés)."""
        project = self.create_project()
        pid = project["id"]

        with patch("projects.ai_views.chat_completion_stream") as stream:
            stream.return_value = iter(
                [
                    AIProviderStreamChunk(
                        delta="We need to output only the replacement text.",
                        kind="thinking",
                    ),
                    AIProviderStreamChunk(delta="Texto ", kind="content"),
                    AIProviderStreamChunk(delta="mejorado.", kind="content"),
                ]
            )
            res = self.auth.post(
                f"/api/projects/{pid}/ai/inline-edit",
                {
                    "selectedText": "texto original",
                    "action": "improve",
                    "context": {"sectionTitle": "Intro", "documentName": "Tesis"},
                },
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            payload = "".join(c.decode("utf-8") for c in res.streaming_content)
            self.assertIn('"text":"Texto mejorado."', payload)
            self.assertNotIn("We need to output", payload)

    def test_ai_inline_edit_stream_validation(self):
        project = self.create_project()
        pid = project["id"]
        cases = [
            ({"selectedText": "  ", "action": "improve", "context": {}}, "VALIDATION_ERROR"),
            ({"selectedText": "x", "action": "nope", "context": {}}, "VALIDATION_ERROR"),
            ({"selectedText": "x", "action": "custom", "context": {}}, "VALIDATION_ERROR"),
            ({"selectedText": "x", "action": "improve", "context": "bad"}, "VALIDATION_ERROR"),
        ]
        for body, expected in cases:
            res = self.auth.post(
                f"/api/projects/{pid}/ai/inline-edit", body, format="json"
            )
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST, msg=str(body))
            self.assertEqual(res.json()["error"]["code"], expected, msg=str(body))

    def test_ai_inline_edit_stream_empty_response(self):
        project = self.create_project()
        pid = project["id"]
        with patch("projects.ai_views.chat_completion_stream") as stream:
            stream.return_value = iter([AIProviderStreamChunk(delta="   ")])
            res = self.auth.post(
                f"/api/projects/{pid}/ai/inline-edit",
                {"selectedText": "x", "action": "improve", "context": {}},
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            payload = "".join(c.decode("utf-8") for c in res.streaming_content)
            self.assertIn("event: failed", payload)
            self.assertIn("AI_PROVIDER_ERROR", payload)

    def test_ai_inline_edit_stream_provider_error(self):
        project = self.create_project()
        pid = project["id"]
        with patch("projects.ai_views.chat_completion_stream") as stream:
            def boom(**_kwargs):
                raise AIProviderError("AI_PROVIDER_TIMEOUT", "timeout")
                yield  # pragma: no cover
            stream.side_effect = boom
            res = self.auth.post(
                f"/api/projects/{pid}/ai/inline-edit",
                {"selectedText": "x", "action": "improve", "context": {}},
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            payload = "".join(c.decode("utf-8") for c in res.streaming_content)
            self.assertIn("event: failed", payload)
            self.assertIn("AI_PROVIDER_TIMEOUT", payload)

    def test_ai_inline_edit_stream_insert_mode_uses_fim(self):
        """mode='insert' rutea a FIM en vez de chat. FIM tiene TTFT más bajo (~30–50%) porque
        no procesa instruction-following: solo continúa el contexto entre prefix y suffix."""
        project = self.create_project()
        pid = project["id"]
        with (
            patch("projects.ai_views.fim_completion_stream") as fim,
            patch("projects.ai_views.chat_completion_stream") as chat,
        ):
            fim.return_value = iter([AIProviderStreamChunk(delta="texto FIM")])
            res = self.auth.post(
                f"/api/projects/{pid}/ai/inline-edit",
                {
                    "selectedText": "bloque actual",
                    "action": "custom",
                    "customInstruction": "continúa el párrafo",
                    "mode": "insert",
                    "context": {
                        "sectionTitle": "INTRO",
                        "before": "Antes del cursor.",
                        "after": "Después del cursor.",
                        "documentName": "Doc",
                    },
                },
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            payload = "".join(c.decode("utf-8") for c in res.streaming_content)
            self.assertIn('"engine":"fim"', payload)
            self.assertIn('"text":"texto FIM"', payload)
            fim.assert_called_once()
            chat.assert_not_called()
            # El prefix de FIM debe incluir el `before` y el `selectedText` para que el modelo
            # continúe naturalmente; el suffix debe contener el `after`.
            kwargs = fim.call_args.kwargs
            self.assertIn("Antes del cursor.", kwargs.get("prefix", ""))
            self.assertIn("bloque actual", kwargs.get("prefix", ""))
            self.assertIn("Después del cursor.", kwargs.get("suffix", ""))
            # La instrucción custom va como comentario HTML (no atraviesa la frontera FIM).
            self.assertIn("continúa el párrafo", kwargs.get("prefix", ""))

    def test_ai_inline_edit_stream_insert_mode_falls_back_to_chat_on_fim_unavailable(self):
        """Si el proveedor no expone /beta/completions, FIM lanza AI_FIM_UNAVAILABLE y la vista
        degrada a chat completion sin que el usuario lo perciba (solo se emite un evento extra)."""
        project = self.create_project()
        pid = project["id"]

        def _fim_404(**_kwargs):
            raise AIProviderError("AI_FIM_UNAVAILABLE", "no fim here")
            yield  # pragma: no cover

        with (
            patch("projects.ai_views.fim_completion_stream", side_effect=_fim_404),
            patch("projects.ai_views.chat_completion_stream") as chat,
        ):
            chat.return_value = iter([AIProviderStreamChunk(delta="from chat")])
            res = self.auth.post(
                f"/api/projects/{pid}/ai/inline-edit",
                {
                    "selectedText": "x",
                    "action": "improve",
                    "mode": "insert",
                    "context": {},
                },
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            payload = "".join(c.decode("utf-8") for c in res.streaming_content)
            self.assertIn('"engine":"chat_fallback"', payload)
            self.assertIn('"text":"from chat"', payload)
            chat.assert_called_once()

    def test_ai_inline_edit_stream_replace_mode_keeps_chat(self):
        """mode='replace' (default) sigue usando chat porque las quick actions necesitan
        instruction-following ("mejora esto"), cosa que FIM puro no maneja."""
        project = self.create_project()
        pid = project["id"]
        with (
            patch("projects.ai_views.chat_completion_stream") as chat,
            patch("projects.ai_views.fim_completion_stream") as fim,
        ):
            chat.return_value = iter([AIProviderStreamChunk(delta="mejorado")])
            res = self.auth.post(
                f"/api/projects/{pid}/ai/inline-edit",
                {
                    "selectedText": "texto",
                    "action": "improve",
                    "mode": "replace",
                    "context": {},
                },
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            payload = "".join(c.decode("utf-8") for c in res.streaming_content)
            self.assertIn('"engine":"chat"', payload)
            chat.assert_called_once()
            fim.assert_not_called()

    def test_ai_inline_edit_stream_invalid_mode(self):
        project = self.create_project()
        pid = project["id"]
        res = self.auth.post(
            f"/api/projects/{pid}/ai/inline-edit",
            {"selectedText": "x", "action": "improve", "mode": "bogus", "context": {}},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(res.json()["error"]["code"], "VALIDATION_ERROR")

    def test_ai_inline_edit_stream_custom_action(self):
        project = self.create_project()
        pid = project["id"]
        with patch("projects.ai_views.chat_completion_stream") as stream:
            stream.return_value = iter([AIProviderStreamChunk(delta="resultado")])
            res = self.auth.post(
                f"/api/projects/{pid}/ai/inline-edit",
                {
                    "selectedText": "x",
                    "action": "custom",
                    "customInstruction": "Formaliza el lenguaje",
                    "context": {},
                },
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            # Forzamos a consumir el generador SSE para que el mock se invoque.
            b"".join(res.streaming_content)
            self.assertIsNotNone(stream.call_args)
            kwargs = stream.call_args.kwargs
            user_prompt = kwargs.get("user", "")
            self.assertIn("Formaliza el lenguaje", user_prompt)

    def test_ai_inline_edit_unauthorized_project(self):
        # Proyecto de otro usuario → 404 NOT_FOUND.
        res = self.auth.post(
            f"/api/projects/{uuid.uuid4()}/ai/inline-edit",
            {"selectedText": "x", "action": "improve", "context": {}},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(res.json()["error"]["code"], "NOT_FOUND")

    def test_ai_rate_limit_enforced(self):
        import os

        old = os.environ.get("AI_RATE_LIMIT")
        os.environ["AI_RATE_LIMIT"] = "1"
        reload_ai_config()
        cache.clear()

        project = self.create_project()
        pid = project["id"]

        with patch("projects.ai_messages.chat_completion") as chat:
            chat.return_value = AIProviderResult(text="ok")
            r1 = self.auth.post(
                f"/api/projects/{pid}/ai/messages",
                {"prompt": "1", "scope": {"mode": "document"}},
                format="json",
            )
            self.assertEqual(r1.status_code, status.HTTP_200_OK)
            r2 = self.auth.post(
                f"/api/projects/{pid}/ai/messages",
                {"prompt": "2", "scope": {"mode": "document"}},
                format="json",
            )
            self.assertEqual(r2.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
            self.assertEqual(r2.json()["error"]["code"], "RATE_LIMITED")

        if old is None:
            os.environ.pop("AI_RATE_LIMIT", None)
        else:
            os.environ["AI_RATE_LIMIT"] = old
        reload_ai_config()

    def _foreign_project_id(self) -> str:
        other = APIClient()
        suffix = uuid.uuid4().hex[:10]
        email = f"foreign_{suffix}@example.com"
        other.post(
            "/api/auth/register",
            {"email": email, "name": "F", "password": "Password123!"},
            format="json",
        )
        tok = other.post(
            "/api/auth/login",
            {"email": email, "password": "Password123!"},
            format="json",
        ).json()["token"]
        oc = APIClient()
        oc.credentials(HTTP_AUTHORIZATION=f"Bearer {tok}")
        return oc.post("/api/projects", {"name": "Foreign", "template": "blank"}, format="json").json()["project"]["id"]

    def test_ai_endpoints_not_found_for_foreign_project(self):
        fid = self._foreign_project_id()
        paths = [
            ("get", f"/api/projects/{fid}/requirements"),
            ("get", f"/api/projects/{fid}/requirements/status"),
            ("post", f"/api/projects/{fid}/requirements/autofill"),
            ("post", f"/api/projects/{fid}/prepare"),
            ("get", f"/api/projects/{fid}/prepare/events"),
            ("get", f"/api/projects/{fid}/ai/messages"),
            ("post", f"/api/projects/{fid}/ai/messages"),
            ("post", f"/api/projects/{fid}/ai/document-selection"),
            ("post", f"/api/projects/{fid}/ai/inline-edit"),
            ("get", f"/api/projects/{fid}/ai/messages/events"),
        ]
        for method, path in paths:
            if method == "get":
                if "events" in path:
                    res = self.auth.get(path, HTTP_ACCEPT="text/event-stream")
                else:
                    res = self.auth.get(path)
            else:
                payload = (
                    {"attachmentIds": [str(uuid.uuid4())], "mergeMode": "suggest"}
                    if "autofill" in path
                    else {"selectedText": "t", "action": "improve", "context": {}}
                    if ("document-selection" in path or "inline-edit" in path)
                    else {"prompt": "x", "scope": {"mode": "document"}}
                )
                res = self.auth.post(path, payload, format="json")
            self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND, msg=path)

    def test_prepare_status_foreign_project_returns_synthetic_cancelled(self):
        """Caso especial de /prepare/status: en vez de 404 (como en otros
        endpoints) devolvemos 200 con un job sintético cancelled. Razón: este
        endpoint es polled en bucle por la UI; un 404 atrapado por un cliente
        viejo provoca spam infinito. El cancelled hace que el cliente limpie
        su interval. Como get_project_for_user devuelve None tanto para
        proyectos inexistentes como para proyectos ajenos, esto no filtra
        información (la respuesta es idéntica en ambos casos)."""
        fid = self._foreign_project_id()
        res = self.auth.get(f"/api/projects/{fid}/prepare/status")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        body = res.json()
        self.assertEqual(body["job"]["status"], "cancelled")
        self.assertEqual(body["job"]["errorCode"], "NOT_FOUND")

    @override_settings(MEDIA_ROOT=tempfile.gettempdir())
    def test_attachment_post_missing_file(self):
        project = self.create_project()
        pid = project["id"]
        res = self.auth.post(f"/api/projects/{pid}/requirements/attachments", {}, format="multipart")
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(res.json()["error"]["code"], "VALIDATION_ERROR")

    @override_settings(MEDIA_ROOT=tempfile.gettempdir())
    def test_attachment_post_file_too_large(self):
        project = self.create_project()
        pid = project["id"]
        huge = SimpleUploadedFile(
            "big.pdf",
            b"x" * (10 * 1024 * 1024 + 1),
            content_type="application/pdf",
        )
        res = self.auth.post(f"/api/projects/{pid}/requirements/attachments", {"file": huge}, format="multipart")
        self.assertEqual(res.status_code, status.HTTP_413_REQUEST_ENTITY_TOO_LARGE)
        self.assertEqual(res.json()["error"]["code"], "FILE_TOO_LARGE")

    @override_settings(MEDIA_ROOT=tempfile.gettempdir())
    def test_attachment_post_unsupported_media(self):
        project = self.create_project()
        pid = project["id"]
        bad = SimpleUploadedFile("x.html", b"<html/>", content_type="text/html")
        res = self.auth.post(f"/api/projects/{pid}/requirements/attachments", {"file": bad}, format="multipart")
        self.assertEqual(res.status_code, status.HTTP_415_UNSUPPORTED_MEDIA_TYPE)
        self.assertEqual(res.json()["error"]["code"], "UNSUPPORTED_MEDIA")

    def test_attachment_delete_not_found(self):
        project = self.create_project()
        pid = project["id"]
        res = self.auth.delete(f"/api/projects/{pid}/requirements/attachments/{uuid.uuid4()}")
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)

    @override_settings(MEDIA_ROOT=tempfile.gettempdir())
    def test_attachment_content_invalid_mode(self):
        project = self.create_project()
        pid = project["id"]
        up = self.auth.post(
            f"/api/projects/{pid}/requirements/attachments",
            {"file": SimpleUploadedFile("a.txt", b"hi", content_type="text/plain")},
            format="multipart",
        )
        att_id = up.json()["attachment"]["id"]
        res = self.auth.get(f"/api/projects/{pid}/requirements/attachments/{att_id}/content?mode=bad")
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    @override_settings(MEDIA_ROOT=tempfile.gettempdir())
    def test_attachment_content_invalid_max_chars(self):
        project = self.create_project()
        pid = project["id"]
        up = self.auth.post(
            f"/api/projects/{pid}/requirements/attachments",
            {"file": SimpleUploadedFile("a.txt", b"hi", content_type="text/plain")},
            format="multipart",
        )
        att_id = up.json()["attachment"]["id"]
        res = self.auth.get(f"/api/projects/{pid}/requirements/attachments/{att_id}/content?maxChars=nan")
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_requirements_get_not_found_when_missing(self):
        project = self.create_project()
        pid = project["id"]
        res = self.auth.get(f"/api/projects/{pid}/requirements")
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(res.json()["error"]["code"], "REQUIREMENTS_NOT_FOUND")

    def test_autofill_validation_attachment_ids_not_list(self):
        project = self.create_project()
        pid = project["id"]
        res = self.auth.post(f"/api/projects/{pid}/requirements/autofill", {"attachmentIds": "x"}, format="json")
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_autofill_validation_merge_mode(self):
        project = self.create_project()
        pid = project["id"]
        res = self.auth.post(
            f"/api/projects/{pid}/requirements/autofill",
            {"attachmentIds": ["00000000-0000-0000-0000-000000000001"], "mergeMode": "bad"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_autofill_no_valid_attachments(self):
        project = self.create_project()
        pid = project["id"]
        res = self.auth.post(
            f"/api/projects/{pid}/requirements/autofill",
            {"attachmentIds": [str(uuid.uuid4())], "mergeMode": "suggest"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)

    @override_settings(MEDIA_ROOT=tempfile.gettempdir())
    def test_autofill_merge_overwrite_empty_keeps_nonempty_fields(self):
        project = self.create_project()
        pid = project["id"]
        self.auth.put(
            f"/api/projects/{pid}/requirements",
            {"objetivo": "Obj fijo", "contexto": "Ctx fijo", "historias": "H"},
            format="json",
        )
        up = self.auth.post(
            f"/api/projects/{pid}/requirements/attachments",
            {"file": SimpleUploadedFile("src.md", b"texto largo " * 50, content_type="text/markdown")},
            format="multipart",
        )
        att_id = up.json()["attachment"]["id"]
        res = self.auth.post(
            f"/api/projects/{pid}/requirements/autofill",
            {"attachmentIds": [att_id], "mergeMode": "overwrite_empty"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        data = res.json()
        self.assertEqual(data["objetivo"], "Obj fijo")
        self.assertEqual(data["contexto"], "Ctx fijo")

    def test_prepare_status_without_job_returns_synthetic_cancelled(self):
        """Sin un PrepareJob activo, devolvemos un job sintético en estado
        cancelled (en vez de 404) para que el cliente deje de polear sin
        entrar en un bucle de reintentos."""
        project = self.create_project()
        pid = project["id"]
        res = self.auth.get(f"/api/projects/{pid}/prepare/status")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        body = res.json()
        self.assertEqual(body["job"]["status"], "cancelled")
        self.assertEqual(body["job"]["errorCode"], "PROCESSING_NOT_FOUND")
        self.assertEqual(body["job"]["projectId"], pid)
        self.assertIsNone(body["job"]["id"])

    def test_prepare_events_snapshot_failed(self):
        project = self.create_project()
        pid = project["id"]
        self.auth.put(f"/api/projects/{pid}/requirements", {"objetivo": "O", "contexto": "C"}, format="json")
        with patch("projects.ai_views.enqueue_prepare_job"):
            r1 = self.auth.post(f"/api/projects/{pid}/prepare", format="json")
            job_id = r1.json()["job"]["id"]
        PrepareJob.objects.filter(id=job_id).update(
            status=PrepareJob.STATUS_FAILED,
            progress=80,
            message="Error",
            error_code="X",
        )
        sse = self.auth.get(f"/api/projects/{pid}/prepare/events", HTTP_ACCEPT="text/event-stream")
        first = next(iter(sse.streaming_content)).decode("utf-8")
        self.assertIn("event: failed", first)

    def test_prepare_events_snapshot_cancelled(self):
        project = self.create_project()
        pid = project["id"]
        self.auth.put(f"/api/projects/{pid}/requirements", {"objetivo": "O", "contexto": "C"}, format="json")
        with patch("projects.ai_views.enqueue_prepare_job"):
            r1 = self.auth.post(f"/api/projects/{pid}/prepare", format="json")
            job_id = r1.json()["job"]["id"]
        PrepareJob.objects.filter(id=job_id).update(status=PrepareJob.STATUS_CANCELLED, progress=50)
        sse = self.auth.get(f"/api/projects/{pid}/prepare/events", HTTP_ACCEPT="text/event-stream")
        first = next(iter(sse.streaming_content)).decode("utf-8")
        self.assertIn("event: failed", first)

    def test_ai_messages_list_ok(self):
        project = self.create_project()
        pid = project["id"]
        res = self.auth.get(f"/api/projects/{pid}/ai/messages")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.json()["messages"], [])

    def test_ai_messages_post_empty_prompt(self):
        project = self.create_project()
        pid = project["id"]
        res = self.auth.post(
            f"/api/projects/{pid}/ai/messages",
            {"prompt": "  ", "scope": {"mode": "document"}},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_ai_messages_post_invalid_scope_mode(self):
        project = self.create_project()
        pid = project["id"]
        res = self.auth.post(
            f"/api/projects/{pid}/ai/messages",
            {"prompt": "hi", "scope": {"mode": "invalid"}},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(res.json()["error"]["code"], "AI_MESSAGE_INVALID_SCOPE")

    def test_ai_messages_stream_provider_error(self):
        project = self.create_project()
        pid = project["id"]

        def _raise_provider(**kwargs):
            raise AIProviderError("PROV_ERR", "e")

        with patch("projects.ai_views.chat_completion_stream", new=_raise_provider):
            res = self.auth.post(
                f"/api/projects/{pid}/ai/messages?stream=1",
                {"prompt": "Hola", "scope": {"mode": "document"}},
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            body = b"".join(res.streaming_content).decode("utf-8")
        self.assertIn("message_failed", body)
        self.assertIn("PROV_ERR", body)
        from projects.models import AIMessage

        msg = AIMessage.objects.order_by("-created_at").first()
        self.assertEqual(msg.status, AIMessage.STATUS_FAILED)
        self.assertEqual(msg.error_code, "PROV_ERR")

    def test_ai_document_selection_empty_selected_text(self):
        project = self.create_project()
        pid = project["id"]
        res = self.auth.post(
            f"/api/projects/{pid}/ai/document-selection",
            {"selectedText": "  ", "action": "improve", "context": {}},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_ai_document_selection_invalid_action(self):
        project = self.create_project()
        pid = project["id"]
        res = self.auth.post(
            f"/api/projects/{pid}/ai/document-selection",
            {"selectedText": "x", "action": "nope", "context": {}},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_ai_document_selection_custom_without_instruction(self):
        project = self.create_project()
        pid = project["id"]
        res = self.auth.post(
            f"/api/projects/{pid}/ai/document-selection",
            {"selectedText": "x", "action": "custom", "context": {}},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_ai_document_selection_context_not_object(self):
        project = self.create_project()
        pid = project["id"]
        res = self.auth.post(
            f"/api/projects/{pid}/ai/document-selection",
            {"selectedText": "x", "action": "improve", "context": "not-a-dict"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_ai_document_selection_empty_replacement(self):
        project = self.create_project()
        pid = project["id"]
        with patch("projects.ai_messages.chat_completion") as chat:
            chat.return_value = AIProviderResult(text="   ")
            res = self.auth.post(
                f"/api/projects/{pid}/ai/document-selection",
                {"selectedText": "orig", "action": "improve", "context": {}},
                format="json",
            )
        self.assertEqual(res.status_code, status.HTTP_502_BAD_GATEWAY)
        self.assertEqual(res.json()["error"]["code"], "AI_PROVIDER_ERROR")
