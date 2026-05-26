"""Tests de herramientas del agente de chat del editor."""
import json
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings

from projects.chat_tools import dispatch_chat_tool
from projects.models import Project, ProjectSection

User = get_user_model()

_TEST_MEDIA = {
    "STORAGES": {
        "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
    },
    "MEDIA_ROOT": "/tmp/wordy_chat_tools_test_media",
}


def _make_project() -> Project:
    user = User.objects.create_user(email="chat-tools@test.local", password="x")
    p = Project.objects.create(owner=user, name="Chat tools", template="blank")
    ProjectSection.objects.create(project=p, title="Intro", body="Texto inicial.", position=0)
    return p


@override_settings(**_TEST_MEDIA)
class ChatToolsImageTestCase(TestCase):
    def setUp(self):
        self.project = _make_project()
        self.section = ProjectSection.objects.get(project=self.project)

    def test_find_web_image_inserts_markdown_in_section(self):
        fake_url = f"http://127.0.0.1:8000/api/projects/{self.project.id}/assets/00000000-0000-4000-8000-000000000099/raw"
        tool_result = {
            "asset_id": "00000000-0000-4000-8000-000000000099",
            "url": fake_url,
            "attribution": "Fuente: Wikimedia Commons — File:Test.png",
        }
        with patch("projects.prepare_tools.find_web_image", return_value=tool_result):
            text, label, project_patch = dispatch_chat_tool(
                self.project,
                "find_web_image",
                {
                    "query": "neural network",
                    "alt": "Red neuronal",
                    "section_id": str(self.section.id),
                    "caption": "Figura 1",
                },
            )

        self.assertIn("Will insert", text)
        self.assertIn("Image", label)
        self.assertIn("imageInsert", project_patch)
        ii = project_patch["imageInsert"]
        self.assertEqual(ii["sectionId"], str(self.section.id))
        self.assertEqual(ii["url"], fake_url)
        self.assertEqual(ii["alt"], "Red neuronal")
        self.assertEqual(ii["caption"], "Figura 1")
        self.section.refresh_from_db()
        self.assertEqual(self.section.body, "Texto inicial.")

    def test_rewrite_section_does_not_persist_until_client_applies(self):
        new_body = "## Intro\n\nContenido nuevo con más detalle académico."
        _text, _label, patch = dispatch_chat_tool(
            self.project,
            "rewrite_section",
            {"section_id": str(self.section.id), "new_content": new_body},
        )
        self.assertIn("rewrittenSection", patch)
        self.section.refresh_from_db()
        self.assertEqual(self.section.body, "Texto inicial.")
