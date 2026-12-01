"""AI cover suggestion: values are applied, typed values are kept, files are used as evidence."""

import json
import tempfile
from unittest.mock import patch

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from projects.ai_provider import AIProviderResult
from projects.cover_page import cover_suggestion_args

AI_ANSWER = {
    "layoutId": "thesis_ucc",
    "fields": {
        "title": "EVALUACIÓN DEL RIEGO POR GOTEO",
        "author1": "OTRO NOMBRE",
        "advisor": "Asesor: Dr. Carlos Pérez",
        "university": "UNIVERSIDAD NACIONAL DE COLOMBIA",
        "faculty": "",
        "city": "",
    },
    "confidence": {"title": 0.9, "university": 0.9, "advisor": 0.9},
}


class CoverSuggestionArgsTestCase(SimpleTestCase):
    def test_nested_fields_are_flattened_and_typed_values_win(self):
        args = cover_suggestion_args(
            AI_ANSWER, {"author1": "TOMAS"}, layout_id="thesis_ucc", defaults={"year": "2026"}, locked={"author1"}
        )
        self.assertEqual(args["university"], "UNIVERSIDAD NACIONAL DE COLOMBIA")
        self.assertNotIn("author1", args)  # typed by the user
        self.assertNotIn("faculty", args)  # empty answer and no default: stays empty
        self.assertEqual(args["year"], "2026")  # default for an unambiguous gap
        self.assertEqual(set(args["confidence"]), {"title", "advisor", "university", "year"})
        self.assertTrue(all(c < 0.5 for c in args["confidence"].values()))  # shown as "Sugerido por IA"

    def test_automatic_values_can_be_improved_but_locked_ones_cannot(self):
        current = {"title": "PROYECTOPRUEBA1", "author1": "TOMAS"}
        args = cover_suggestion_args(AI_ANSWER, current, layout_id="thesis_ucc", locked={"author1"})
        self.assertEqual(args["title"], "EVALUACIÓN DEL RIEGO POR GOTEO")  # seeded from project name → improved
        self.assertNotIn("author1", args)  # typed by the user → kept
        empty_answer = cover_suggestion_args({"fields": {"title": ""}}, current, layout_id="thesis_ucc")
        self.assertNotIn("title", empty_answer)  # an empty answer never blanks an existing value

    def test_flat_answers_are_accepted(self):
        args = cover_suggestion_args({"title": "X"}, {}, layout_id="thesis_ucc")
        self.assertEqual(args["title"], "X")


@override_settings(MEDIA_ROOT=tempfile.gettempdir())
class CoverSuggestEndpointTestCase(TestCase):
    def setUp(self):
        cache.clear()
        self.api = APIClient()
        token = self.api.post(
            "/api/auth/register",
            {"email": "cov@example.com", "name": "Tomas Benavides", "password": "Password123!"},
            format="json",
        ).json()["token"]
        self.api.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        self.pid = self.api.post("/api/projects", {"name": "Riego", "template": "thesis"}, format="json").json()[
            "project"
        ]["id"]
        self.api.put(f"/api/projects/{self.pid}/requirements", {"objetivo": "Evaluar riego"}, format="json")
        self.api.post(
            f"/api/projects/{self.pid}/requirements/attachments",
            {"file": SimpleUploadedFile("ante.txt", "Universidad Nacional de Colombia. Director: Dr. Carlos Pérez".encode(), content_type="text/plain")},
            format="multipart",
        )

    @patch("projects.ai_views.chat_completion_streamed")
    def test_suggestion_fills_cover_and_keeps_typed_values(self, chat):
        chat.return_value = AIProviderResult(text=json.dumps(AI_ANSWER))
        res = self.api.post(
            f"/api/projects/{self.pid}/cover/suggest", {"fields": {"author1": "TOMAS BENAVIDES CALDERON"}}, format="json"
        )
        self.assertEqual(res.status_code, 200, res.content)
        cover = res.json()["thesisCover"]
        self.assertEqual(cover["university"], "UNIVERSIDAD NACIONAL DE COLOMBIA")
        self.assertEqual(cover["advisor"], "Asesor: Dr. Carlos Pérez")
        self.assertEqual(cover["author1"], "TOMAS BENAVIDES CALDERON")
        self.assertEqual(cover["year"], str(timezone.now().year))
        self.assertEqual(cover["faculty"], "")  # no evidence → stays empty (the UI won't label it)
        self.assertIn("UNIVERSIDAD NACIONAL DE COLOMBIA", res.json()["coverBody"])

        prompt = json.loads(chat.call_args.kwargs["user"])
        self.assertIn("Carlos Pérez", prompt["referenceMaterial"])
        self.assertEqual(prompt["currentYear"], timezone.now().year)
        self.assertEqual(prompt["currentCover"]["author1"], "TOMAS BENAVIDES CALDERON")
