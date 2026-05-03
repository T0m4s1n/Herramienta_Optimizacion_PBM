"""Small unit tests for renderers and api_utils."""

import uuid

from django.test import TestCase

from accounts.models import User
from projects.api_utils import error_response, get_project_for_user
from projects.models import Project
from projects.renderers import EventStreamRenderer


class EventStreamRendererTestCase(TestCase):
    def test_render_returns_empty_bytes(self):
        r = EventStreamRenderer()
        self.assertEqual(r.render({"x": 1}), b"")


class ErrorResponseTestCase(TestCase):
    def test_without_details(self):
        resp = error_response("C", "M", 400)
        self.assertEqual(resp.status_code, 400)
        self.assertNotIn("details", resp.data["error"])

    def test_with_details(self):
        resp = error_response("C", "M", 400, details={"a": 1})
        self.assertEqual(resp.data["error"]["details"], {"a": 1})


class GetProjectForUserTestCase(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(email="gp@example.com", password="Password123!", name="U")
        self.project = Project.objects.create(
            owner=self.user,
            name="P",
            template=Project.TEMPLATE_BLANK,
            status=Project.STATUS_DRAFT,
        )

    def test_returns_none_for_other_user(self):
        other = User.objects.create_user(email="other@example.com", password="Password123!", name="O")
        self.assertIsNone(get_project_for_user(user=other, project_id=self.project.id))

    def test_returns_none_for_missing_id(self):
        self.assertIsNone(get_project_for_user(user=self.user, project_id=uuid.uuid4()))
