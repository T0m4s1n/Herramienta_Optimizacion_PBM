"""Direct unit tests for ai_views helper functions (coverage for _iso, parsing, clip, autofill)."""

from datetime import datetime
from unittest.mock import MagicMock

import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase, TestCase, override_settings

from projects.ai_views import (
    _build_autofill_payload,
    _clip,
    _iso,
    _parse_reasoning_effort,
    _read_attachment_text,
    _requirements_status,
    _serialize_attachment,
    _serialize_requirements,
)
from projects.models import ProjectRequirements


class IsoAndParseTestCase(SimpleTestCase):
    def test_iso_none(self):
        self.assertIsNone(_iso(None))

    def test_iso_naive_datetime_becomes_utc_z(self):
        naive = datetime(2024, 6, 1, 12, 30, 0)
        self.assertIsNone(naive.tzinfo)
        out: str | None = _iso(naive)
        self.assertIsNotNone(out)
        self.assertTrue(out.endswith("Z"))

    def test_parse_reasoning_absent(self):
        self.assertIsNone(_parse_reasoning_effort({}))

    def test_parse_reasoning_not_object_raises(self):
        with self.assertRaises(ValueError):
            _parse_reasoning_effort({"reasoning": "x"})

    def test_parse_reasoning_empty_effort_returns_none(self):
        self.assertIsNone(_parse_reasoning_effort({"reasoning": {"effort": ""}}))


class ClipAndAutofillTestCase(SimpleTestCase):
    def test_clip_non_positive_limit_returns_full_stripped(self):
        self.assertEqual(_clip("  a b  ", 0), "a b")

    def test_clip_truncates(self):
        self.assertEqual(_clip("abcdefghij", 5), "abcde")

    def test_build_autofill_empty_base(self):
        d = _build_autofill_payload("")
        self.assertEqual(d["objetivo"], "")
        self.assertEqual(d["sources"], [])

    def test_build_autofill_non_empty(self):
        long_text = "word " * 200
        d = _build_autofill_payload(long_text)
        self.assertTrue(d["objetivo"])
        self.assertEqual(d["tono"], "formal")


class RequirementsStatusTestCase(SimpleTestCase):
    def test_status_with_none_requirements(self):
        s = _requirements_status(None)
        self.assertFalse(s["hasRequirements"])
        self.assertIn("objetivo", s["missingFields"])


class ReadAttachmentTextTestCase(SimpleTestCase):
    def test_read_attachment_open_raises_returns_empty(self):
        att = MagicMock()
        att.file = MagicMock()
        att.file.open.side_effect = OSError("no file")
        att.mime_type = "application/pdf"
        self.assertEqual(_read_attachment_text(att), "")

    @override_settings(MEDIA_ROOT="/tmp")
    def test_read_attachment_close_raises_ignored(self):
        att = MagicMock()
        fh = MagicMock()
        fh.read.return_value = b"hello"
        att.file = fh
        att.mime_type = "text/plain"
        att.file.close.side_effect = OSError("close")
        self.assertEqual(_read_attachment_text(att), "hello")


class SerializeRequirementsTestCase(TestCase):
    """Hit _serialize_requirements / _serialize_attachment with real model (DB)."""

    def setUp(self):
        from accounts.models import User
        from projects.models import Project

        self.user = User.objects.create_user(email="ser@example.com", password="Password123!", name="U")
        self.project = Project.objects.create(
            owner=self.user,
            name="P",
            template=Project.TEMPLATE_BLANK,
            status=Project.STATUS_DRAFT,
        )
        self.req = ProjectRequirements.objects.create(
            project=self.project,
            objetivo="O",
            contexto="C",
            historias="",
            documentos="",
            ideas="",
            audiencia="A",
            tono="neutral",
        )

    def test_serialize_requirements_shape(self):
        req = ProjectRequirements.objects.get(id=self.req.id)
        data = _serialize_requirements(req, request=None)
        self.assertEqual(data["objetivo"], "O")
        self.assertEqual(data["attachments"], [])

    @override_settings(MEDIA_ROOT=tempfile.gettempdir())
    def test_serialize_attachment_builds_absolute_url(self):
        from projects.models import RequirementAttachment

        req = ProjectRequirements.objects.get(id=self.req.id)
        up = SimpleUploadedFile("f.txt", b"x", content_type="text/plain")
        att = RequirementAttachment.objects.create(
            requirements=req,
            file=up,
            filename="f.txt",
            mime_type="text/plain",
            size_bytes=1,
        )
        request = MagicMock()
        request.build_absolute_uri.return_value = "https://example.test/media/x"
        data = _serialize_attachment(att, request)
        self.assertEqual(data["filename"], "f.txt")
        self.assertTrue(data["url"].startswith("https://"))
