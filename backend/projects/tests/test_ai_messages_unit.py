"""Unit tests for projects.ai_messages."""

from unittest.mock import MagicMock, patch

from django.test import TestCase

from accounts.models import User
from projects.ai_messages import (
    _user_prompt_for_message,
    enqueue_ai_message,
    run_ai_message,
)
from projects.ai_provider import AIProviderError, AIProviderResult
from projects.models import AIMessage, Project


class UserPromptForMessageTestCase(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(email="msg@example.com", password="Password123!", name="U")
        self.project = Project.objects.create(
            owner=self.user,
            name="Doc",
            template=Project.TEMPLATE_BLANK,
            status=Project.STATUS_DRAFT,
            content="Contenido del doc",
        )

    def test_selection_scope_prompt(self):
        m = AIMessage(
            project=self.project,
            role=AIMessage.ROLE_USER,
            prompt="Hazlo corto",
            scope_mode=AIMessage.SCOPE_SELECTION,
            selected_text="fragmento",
        )
        text = _user_prompt_for_message(m)
        self.assertIn("fragmento", text)
        self.assertIn("Hazlo corto", text)

    def test_document_scope_prompt(self):
        m = AIMessage(
            project=self.project,
            role=AIMessage.ROLE_USER,
            prompt="Resume",
            scope_mode=AIMessage.SCOPE_DOCUMENT,
            selected_text="",
        )
        text = _user_prompt_for_message(m)
        self.assertIn("Contenido del doc", text)
        self.assertIn("Resume", text)


class RunAiMessageTestCase(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(email="msg2@example.com", password="Password123!", name="U")
        self.project = Project.objects.create(
            owner=self.user,
            name="P",
            template=Project.TEMPLATE_BLANK,
            status=Project.STATUS_DRAFT,
            content="body",
        )

    @patch("projects.ai_messages.chat_completion")
    def test_run_success_without_reasoning(self, mock_chat):
        mock_chat.return_value = AIProviderResult(text="OK")
        m = AIMessage.objects.create(
            project=self.project,
            role=AIMessage.ROLE_USER,
            prompt="hi",
            scope_mode=AIMessage.SCOPE_DOCUMENT,
            status=AIMessage.STATUS_QUEUED,
            reasoning_effort="",
        )
        run_ai_message(m.id)
        m.refresh_from_db()
        self.assertEqual(m.status, AIMessage.STATUS_DONE)
        self.assertEqual(m.response, "OK")
        self.assertIsNone(m.error_code)

    @patch("projects.ai_messages.chat_completion")
    def test_run_ignores_stored_reasoning_effort(self, mock_chat):
        mock_chat.return_value = AIProviderResult(text="R")
        m = AIMessage.objects.create(
            project=self.project,
            role=AIMessage.ROLE_USER,
            prompt="hi",
            scope_mode=AIMessage.SCOPE_DOCUMENT,
            status=AIMessage.STATUS_QUEUED,
            reasoning_effort="low",
        )
        run_ai_message(m.id)
        m.refresh_from_db()
        self.assertEqual(m.status, AIMessage.STATUS_DONE)
        self.assertEqual(m.response, "R")
        mock_chat.assert_called_once()

    @patch("projects.ai_messages.chat_completion")
    def test_run_ai_provider_error(self, mock_chat):
        mock_chat.side_effect = AIProviderError("E_CODE", "msg")
        m = AIMessage.objects.create(
            project=self.project,
            role=AIMessage.ROLE_USER,
            prompt="hi",
            scope_mode=AIMessage.SCOPE_DOCUMENT,
            status=AIMessage.STATUS_QUEUED,
        )
        run_ai_message(m.id)
        m.refresh_from_db()
        self.assertEqual(m.status, AIMessage.STATUS_FAILED)
        self.assertEqual(m.error_code, "E_CODE")

    @patch("projects.ai_messages.chat_completion")
    def test_run_generic_exception(self, mock_chat):
        mock_chat.side_effect = RuntimeError("x")
        m = AIMessage.objects.create(
            project=self.project,
            role=AIMessage.ROLE_USER,
            prompt="hi",
            scope_mode=AIMessage.SCOPE_DOCUMENT,
            status=AIMessage.STATUS_QUEUED,
        )
        run_ai_message(m.id)
        m.refresh_from_db()
        self.assertEqual(m.status, AIMessage.STATUS_FAILED)
        self.assertEqual(m.error_code, "AI_PROVIDER_ERROR")

    @patch("projects.ai_messages.chat_completion")
    def test_run_base_exception_sets_timeout_code(self, mock_chat):
        mock_chat.side_effect = SystemExit(1)
        m = AIMessage.objects.create(
            project=self.project,
            role=AIMessage.ROLE_USER,
            prompt="hi",
            scope_mode=AIMessage.SCOPE_DOCUMENT,
            status=AIMessage.STATUS_QUEUED,
        )
        run_ai_message(m.id)
        m.refresh_from_db()
        self.assertEqual(m.status, AIMessage.STATUS_FAILED)
        self.assertEqual(m.error_code, "AI_PROVIDER_TIMEOUT")

    def test_run_missing_message_returns_early(self):
        import uuid

        missing = uuid.uuid4()
        run_ai_message(missing)
        self.assertFalse(AIMessage.objects.filter(id=missing).exists())


class EnqueueAiMessageTestCase(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(email="msg3@example.com", password="Password123!", name="U")
        self.project = Project.objects.create(
            owner=self.user,
            name="P",
            template=Project.TEMPLATE_BLANK,
            status=Project.STATUS_DRAFT,
        )

    @patch("projects.ai_messages.threading.Thread")
    def test_enqueue_starts_thread(self, mock_thread_cls):
        mock_thread = MagicMock()
        mock_thread_cls.return_value = mock_thread
        m = AIMessage.objects.create(
            project=self.project,
            role=AIMessage.ROLE_USER,
            prompt="x",
            scope_mode=AIMessage.SCOPE_DOCUMENT,
            status=AIMessage.STATUS_QUEUED,
        )
        enqueue_ai_message(m.id)
        kwargs = mock_thread_cls.call_args.kwargs
        self.assertTrue(kwargs.get("daemon"))
        self.assertEqual(kwargs.get("args"), (m.id,))
        mock_thread.start.assert_called_once()
