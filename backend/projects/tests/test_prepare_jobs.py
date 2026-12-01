"""Coverage for projects.prepare_jobs."""

import json
import tempfile
import uuid
from datetime import timedelta
from unittest.mock import MagicMock, patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone

from accounts.models import User
from projects.ai_provider import AIProviderError, AIProviderStreamChunk
from projects.models import PrepareJob, Project, ProjectRequirements, ProjectSection, RequirementAttachment
from projects.prepare_jobs import (
    _apply_draft_to_project,
    _draft_is_substantive,
    _effective_prepare_reasoning_effort,
    _set_job_state,
    _user_prompt_for_prepare,
    enqueue_prepare_job,
    run_prepare_job,
    split_markdown_draft_into_section_bodies,
)


LONG_ONE = "Cuerpo uno " + "con desarrollo suficiente " * 10
LONG_TWO = "Cuerpo dos " + "con desarrollo suficiente " * 10


class SetJobStateTestCase(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(email="u@example.com", password="Password123!", name="U")
        self.project = Project.objects.create(
            owner=self.user,
            name="P",
            template=Project.TEMPLATE_BLANK,
            status=Project.STATUS_DRAFT,
        )
        self.job = PrepareJob.objects.create(project=self.project, status=PrepareJob.STATUS_QUEUED)

    def test_updates_all_fields(self):
        started = timezone.now()
        finished = timezone.now() + timedelta(minutes=1)
        _set_job_state(
            job_id=self.job.id,
            status=PrepareJob.STATUS_RUNNING,
            phase=PrepareJob.PHASE_DOCS,
            progress=150,
            message="msg",
            error_code="E",
            started_at=started,
            finished_at=finished,
        )
        self.job.refresh_from_db()
        self.assertEqual(self.job.status, PrepareJob.STATUS_RUNNING)
        self.assertEqual(self.job.phase, PrepareJob.PHASE_DOCS)
        self.assertEqual(self.job.progress, 100)
        self.assertEqual(self.job.message, "msg")
        self.assertEqual(self.job.error_code, "E")
        self.assertEqual(self.job.started_at, started)
        self.assertEqual(self.job.finished_at, finished)

    def test_negative_progress_clamped_to_zero(self):
        _set_job_state(job_id=self.job.id, progress=-5)
        self.job.refresh_from_db()
        self.assertEqual(self.job.progress, 0)

    def test_no_updates_when_all_none(self):
        old_msg = self.job.message
        _set_job_state(job_id=self.job.id)
        self.job.refresh_from_db()
        self.assertEqual(self.job.message, old_msg)


class EffectivePrepareReasoningEffortTestCase(TestCase):
    def test_low_effort_upgraded_to_medium(self):
        cfg = MagicMock(prepare_reasoning_effort="high")
        self.assertEqual(_effective_prepare_reasoning_effort("low", cfg), "medium")
        self.assertEqual(_effective_prepare_reasoning_effort("minimal", cfg), "medium")
        self.assertEqual(_effective_prepare_reasoning_effort("high", cfg), "high")


class DraftSubstantiveTestCase(TestCase):
    def test_short_plain_text_not_substantive(self):
        self.assertFalse(_draft_is_substantive("Hola", 3))

    def test_markdown_sections_substantive(self):
        body = "## Intro\n\n" + ("párrafo largo. " * 40)
        self.assertTrue(_draft_is_substantive(body, 2))


class UserPromptForPrepareTestCase(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(email="u2@example.com", password="Password123!", name="U")
        self.project = Project.objects.create(
            owner=self.user,
            name="Nombre",
            template=Project.TEMPLATE_REPORT,
            status=Project.STATUS_DRAFT,
        )
        ProjectSection.objects.create(project=self.project, title="Sec A", body="", position=0)
        ProjectSection.objects.create(project=self.project, title="Sec B", body="", position=1)

    def test_prompt_without_requirements(self):
        text = _user_prompt_for_prepare(self.project)
        self.assertIn("Nombre", text)
        self.assertIn("report", text)
        self.assertIn("Sec A", text)
        self.assertIn("Sec B", text)
        # Section title order in the prompt must follow `position`.
        self.assertLess(text.index("Sec A"), text.index("Sec B"))

    @override_settings(MEDIA_ROOT=tempfile.gettempdir())
    def test_prompt_with_requirements_and_attachments(self):
        req = ProjectRequirements.objects.create(
            project=self.project,
            objetivo="obj",
            contexto="ctx",
            historias="h",
            documentos="d",
            ideas="i",
            audiencia="aud",
            tono="formal",
        )
        f = SimpleUploadedFile("f.txt", b"x", content_type="text/plain")
        RequirementAttachment.objects.create(
            requirements=req,
            file=f,
            filename="f.txt",
            mime_type="text/plain",
            size_bytes=1,
        )
        self.project.refresh_from_db()
        text = _user_prompt_for_prepare(self.project)
        self.assertIn("obj", text)
        self.assertIn("Attachments:", text)
        self.assertIn("f.txt", text)


class ApplyDraftTestCase(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(email="u3@example.com", password="Password123!", name="U")
        self.project = Project.objects.create(
            owner=self.user,
            name="P",
            template=Project.TEMPLATE_BLANK,
            status=Project.STATUS_DRAFT,
        )

    def test_no_sections_noop(self):
        _apply_draft_to_project(self.project, "draft")
        self.project.refresh_from_db()
        self.assertEqual(self.project.status, Project.STATUS_DRAFT)

    def test_applies_draft_to_first_section_and_sets_ready(self):
        # Create B before A but give A position=0 so the draft applies to the
        # lowest-position section (not the smaller UUID).
        ProjectSection.objects.create(project=self.project, title="B", body="", position=1)
        a = ProjectSection.objects.create(project=self.project, title="A", body="", position=0)
        _apply_draft_to_project(self.project, "  full draft  ")
        a.refresh_from_db()
        self.assertEqual(a.body.strip(), "full draft")
        self.project.refresh_from_db()
        self.assertEqual(self.project.status, Project.STATUS_READY)
        self.assertIn("full draft", self.project.content)

    def test_apply_draft_splits_h2_across_sections(self):
        ProjectSection.objects.create(project=self.project, title="Intro", body="", position=0)
        ProjectSection.objects.create(project=self.project, title="Cuerpo", body="", position=1)
        draft = "## Intro\n\nTexto intro.\n\n## Cuerpo\n\nTexto cuerpo."
        _apply_draft_to_project(self.project, draft)
        rows = list(ProjectSection.objects.filter(project=self.project).order_by("position", "id"))
        self.assertIn("Texto intro", rows[0].body)
        self.assertIn("Texto cuerpo", rows[1].body)
        self.project.refresh_from_db()
        self.assertIn("Texto intro", self.project.content)
        self.assertIn("Texto cuerpo", self.project.content)

    def test_split_markdown_aligns_h2_blocks_to_positions(self):
        ProjectSection.objects.create(project=self.project, title="S1", body="", position=0)
        ProjectSection.objects.create(project=self.project, title="S2", body="", position=1)
        secs = list(ProjectSection.objects.filter(project=self.project).order_by("position", "id"))
        bodies = split_markdown_draft_into_section_bodies("## S1\n\nx\n\n## S2\n\ny", secs)
        self.assertEqual(bodies[0].strip(), "x")
        self.assertEqual(bodies[1].strip(), "y")

    def test_split_markdown_drops_thinking_preamble_before_first_h2(self):
        ProjectSection.objects.create(project=self.project, title="PORTADA", body="", position=0)
        ProjectSection.objects.create(project=self.project, title="INTRO", body="", position=1)
        secs = list(ProjectSection.objects.filter(project=self.project).order_by("position", "id"))
        draft = (
            "Ahora preparo la propuesta para la sección PORTADA.\n\n"
            "## PORTADA\n\n"
            "Título del trabajo\n\n"
            "## INTRO\n\n"
            "Párrafo introductorio académico con contenido real."
        )
        bodies = split_markdown_draft_into_section_bodies(draft, secs)
        self.assertNotIn("Ahora preparo", bodies[0])
        self.assertIn("Título del trabajo", bodies[0])
        self.assertIn("Párrafo introductorio", bodies[1])


class RunPrepareJobTestCase(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(email="u4@example.com", password="Password123!", name="U")
        self.project = Project.objects.create(
            owner=self.user,
            name="P",
            template=Project.TEMPLATE_BLANK,
            status=Project.STATUS_DRAFT,
        )
        ProjectSection.objects.create(project=self.project, title="S1", body="")
        self.job = PrepareJob.objects.create(
            project=self.project,
            status=PrepareJob.STATUS_QUEUED,
            reasoning_effort="medium",
        )

    @patch(
        "projects.section_compose.chat_completion_stream",
        side_effect=lambda **_kw: iter([AIProviderStreamChunk(delta="Texto redactado por el worker.")]),
    )
    @patch("projects.document_plan.chat_completion_streamed", side_effect=AIProviderError("AI_DOWN", "down"))
    def test_run_prepare_job_light_success(self, _plan, _stream):
        """Normal mode: styles/cover, then the worker drafts each section itself (no browser needed)."""
        run_prepare_job(self.job.id)

        self.job.refresh_from_db()
        self.project.refresh_from_db()
        self.assertEqual(self.job.status, PrepareJob.STATUS_DONE)
        self.assertEqual(self.job.progress, 100)
        self.assertEqual(self.project.status, Project.STATUS_DRAFT)
        sec = ProjectSection.objects.get(project=self.project)
        self.assertEqual(sec.title, "1. S1")  # the structure stage numbers headings
        self.assertEqual(sec.body.strip(), "Texto redactado por el worker.")
        self.assertEqual(self.job.section_progress, [{"title": "S1", "status": "done", "words": 5}])
        self.assertIsInstance(self.project.editor_style_profile, dict)
        self.assertGreater(len(self.project.editor_style_profile), 0)

    @patch("projects.ai_provider.document_completion_stream")
    @patch("projects.ai_provider.prepare_chat_completion", side_effect=AIProviderError("AI_DOWN", "down"))
    def test_run_prepare_job_ai_provider_error(self, _mock_prepare, mock_stream):
        self.job.reasoning_effort = "high"
        self.job.save(update_fields=["reasoning_effort"])

        def raise_error(**_kwargs):
            raise AIProviderError("AI_DOWN", "down")
            yield  # pragma: no cover
        mock_stream.side_effect = raise_error

        run_prepare_job(self.job.id)

        self.job.refresh_from_db()
        self.assertEqual(self.job.status, PrepareJob.STATUS_FAILED)
        self.assertEqual(self.job.error_code, "AI_DOWN")

    @patch("projects.ai_provider.document_completion_stream")
    @patch("projects.ai_provider.prepare_chat_completion", side_effect=RuntimeError("boom"))
    def test_run_prepare_job_generic_exception(self, _mock_prepare, mock_stream):
        self.job.reasoning_effort = "high"
        self.job.save(update_fields=["reasoning_effort"])

        def raise_runtime(**_kwargs):
            raise RuntimeError("boom")
            yield  # pragma: no cover
        mock_stream.side_effect = raise_runtime

        run_prepare_job(self.job.id)

        self.job.refresh_from_db()
        self.assertEqual(self.job.status, PrepareJob.STATUS_FAILED)
        self.assertEqual(self.job.error_code, "PROCESSING_FAILED")

    @patch("projects.ai_provider.document_completion_stream")
    @patch("projects.ai_provider.prepare_chat_completion", return_value=MagicMock(text=""))
    def test_run_prepare_job_empty_stream_fails_extensive(self, _mock_prepare, mock_stream):
        self.job.reasoning_effort = "high"
        self.job.save(update_fields=["reasoning_effort"])
        mock_stream.return_value = iter([])

        run_prepare_job(self.job.id)

        self.job.refresh_from_db()
        self.assertEqual(self.job.status, PrepareJob.STATUS_FAILED)
        self.assertEqual(self.job.error_code, "AI_PROVIDER_ERROR")

    @patch(
        "projects.section_compose.chat_completion_stream",
        side_effect=lambda **_kw: iter([AIProviderStreamChunk(delta="no debería usarse")]),
    )
    @patch("projects.ai_provider.prepare_chat_completion", return_value=MagicMock(text=""))
    @patch("projects.prepare_jobs.chat_completion_reasoning_with_tools")
    def test_run_prepare_job_with_tool_calls(self, mock_tools, _mock_prepare, _stream):
        """Extensive mode: tool output is kept; only sections still too short go to the per-section pass."""
        self.job.reasoning_effort = "high"
        self.job.save(update_fields=["reasoning_effort"])
        ProjectSection.objects.create(project=self.project, title="S2", body="", position=1)
        mock_tools.return_value = {
            "role": "assistant",
            "content": "",
            "tool_calls": [
                {
                    "id": "call_1",
                    "type": "function",
                    "function": {
                        "name": "set_document_sections",
                        "arguments": json.dumps(
                            {
                                "sections": [
                                    {
                                        "section_index": 0,
                                        "content_blocks": [{"type": "paragraph", "text": LONG_ONE}],
                                    },
                                    {
                                        "section_index": 1,
                                        "content_blocks": [{"type": "paragraph", "text": LONG_TWO}],
                                    },
                                ]
                            }
                        ),
                    },
                }
            ],
        }

        run_prepare_job(self.job.id)

        mock_tools.assert_called()
        self.job.refresh_from_db()
        self.assertEqual(self.job.status, PrepareJob.STATUS_DONE)
        rows = list(ProjectSection.objects.filter(project=self.project).order_by("position", "id"))
        self.assertEqual(rows[0].body, LONG_ONE.strip())
        _stream.assert_not_called()
        self.assertEqual(rows[1].body, LONG_TWO.strip())

    @patch("projects.prepare_jobs.time.sleep", lambda *a, **k: None)
    def test_run_prepare_job_missing_job_returns_early(self):
        missing_id = uuid.uuid4()
        run_prepare_job(missing_id)
        self.assertFalse(PrepareJob.objects.filter(id=missing_id).exists())


class EnqueuePrepareJobTestCase(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(email="u5@example.com", password="Password123!", name="U")
        self.project = Project.objects.create(
            owner=self.user,
            name="P",
            template=Project.TEMPLATE_BLANK,
            status=Project.STATUS_DRAFT,
        )
        self.job = PrepareJob.objects.create(project=self.project, status=PrepareJob.STATUS_QUEUED)

    @patch("projects.prepare_jobs.threading.Thread")
    def test_enqueue_starts_daemon_thread(self, mock_thread_cls):
        mock_thread = MagicMock()
        mock_thread_cls.return_value = mock_thread

        enqueue_prepare_job(self.job.id)

        mock_thread_cls.assert_called_once()
        kwargs = mock_thread_cls.call_args.kwargs
        self.assertTrue(kwargs.get("daemon"))
        self.assertEqual(kwargs.get("args"), (self.job.id,))
        mock_thread.start.assert_called_once()
