import tempfile
from unittest.mock import patch

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework import status
from rest_framework.test import APIClient

from backend.ai_config import reload_ai_config
from projects.ai_provider import AIProviderResult, AIProviderStreamChunk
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

    def test_ai_messages_accepts_reasoning_effort_payload(self):
        project = self.create_project()
        pid = project["id"]

        with patch("projects.ai_messages.reasoning_completion") as reasoning:
            reasoning.return_value = AIProviderResult(text="Respuesta IA")
            res = self.auth.post(
                f"/api/projects/{pid}/ai/messages",
                {"prompt": "Hola", "scope": {"mode": "document"}, "reasoning": {"effort": "low"}},
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            from projects.models import AIMessage

            message = AIMessage.objects.get(id=res.json()["message"]["id"])
            self.assertEqual(message.reasoning_effort, "low")

    def test_ai_messages_rejects_invalid_reasoning_effort(self):
        project = self.create_project()
        pid = project["id"]
        res = self.auth.post(
            f"/api/projects/{pid}/ai/messages",
            {"prompt": "Hola", "scope": {"mode": "document"}, "reasoning": {"effort": "invalid"}},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(res.json()["error"]["code"], "VALIDATION_ERROR")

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
