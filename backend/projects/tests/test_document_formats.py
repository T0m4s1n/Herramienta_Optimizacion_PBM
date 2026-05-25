"""Tests for document_formats.py and the /api/formats endpoint."""
from unittest.mock import MagicMock

from django.test import TestCase
from rest_framework.test import APIClient

from projects.document_formats import (
    FORMAT_CHOICES,
    FORMAT_DEFAULTS_BY_TEMPLATE,
    FORMATS,
    build_format_prompt_section,
    get_format_spec,
)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _make_api_client():
    from accounts.models import User
    from django.contrib.auth import get_user_model

    User = get_user_model()
    user = User.objects.create_user(
        email="fmt@test.com",
        password="pass",
        name="Fmt User",
    )
    mock_session = MagicMock()
    mock_session.two_factor_verified = True

    client = APIClient()
    client.force_authenticate(user=user, token=mock_session)
    return client, user


# ---------------------------------------------------------------------------
# FORMATS dict completeness
# ---------------------------------------------------------------------------

class FormatsCompletenessTest(TestCase):
    def test_all_expected_formats_present(self):
        expected = {"apa7", "ieee", "mla9", "chicago_author_date", "vancouver"}
        self.assertEqual(set(FORMATS.keys()), expected)

    def test_get_format_spec_includes_page_numbers(self):
        spec = get_format_spec("apa7")
        self.assertIn("page_numbers", spec)
        self.assertEqual(spec["page_numbers"]["position"], "top-right")
        self.assertTrue(spec["page_numbers"]["enabled"])

    def test_each_format_has_required_keys(self):
        required = {"id", "label", "body", "headings", "citations", "page"}
        for fmt_id, spec in FORMATS.items():
            with self.subTest(fmt=fmt_id):
                for key in required:
                    self.assertIn(key, spec, f"{fmt_id} missing key '{key}'")

    def test_format_choices_align_with_formats(self):
        choice_ids = {c[0] for c in FORMAT_CHOICES}
        self.assertEqual(choice_ids, set(FORMATS.keys()))

    def test_format_defaults_by_template_all_valid(self):
        for template, fmt_id in FORMAT_DEFAULTS_BY_TEMPLATE.items():
            with self.subTest(template=template):
                self.assertIn(fmt_id, FORMATS, f"Template '{template}' maps to unknown format '{fmt_id}'")


# ---------------------------------------------------------------------------
# get_format_spec
# ---------------------------------------------------------------------------

class GetFormatSpecTest(TestCase):
    def test_returns_apa7_by_default(self):
        spec = get_format_spec("apa7")
        self.assertEqual(spec["id"], "apa7")

    def test_falls_back_to_apa7_for_unknown_id(self):
        spec = get_format_spec("nonexistent_format")
        self.assertEqual(spec["id"], "apa7")

    def test_returns_deep_copy(self):
        spec1 = get_format_spec("apa7")
        spec2 = get_format_spec("apa7")
        spec1["body"]["font_size_pt"] = 999
        self.assertNotEqual(spec2["body"]["font_size_pt"], 999)

    def test_overrides_deep_merged(self):
        overrides = {"body": {"font_size_pt": 14}}
        spec = get_format_spec("apa7", overrides)
        self.assertEqual(spec["body"]["font_size_pt"], 14)
        # Other body fields preserved
        self.assertEqual(spec["body"]["font_family_default"], "Times New Roman")

    def test_overrides_do_not_modify_original(self):
        overrides = {"body": {"font_size_pt": 99}}
        get_format_spec("apa7", overrides)
        self.assertEqual(FORMATS["apa7"]["body"]["font_size_pt"], 12)

    def test_ieee_format_spec(self):
        spec = get_format_spec("ieee")
        self.assertEqual(spec["id"], "ieee")
        self.assertEqual(spec["body"]["font_size_pt"], 10)
        self.assertEqual(spec["body"]["alignment"], "justify")

    def test_vancouver_format_spec(self):
        spec = get_format_spec("vancouver")
        self.assertEqual(spec["id"], "vancouver")
        self.assertTrue(spec["citations"]["numbered"])


# ---------------------------------------------------------------------------
# build_format_prompt_section
# ---------------------------------------------------------------------------

class BuildFormatPromptSectionTest(TestCase):
    def test_returns_string(self):
        result = build_format_prompt_section("apa7")
        self.assertIsInstance(result, str)

    def test_apa7_contains_label(self):
        result = build_format_prompt_section("apa7")
        self.assertIn("APA 7", result)

    def test_apa7_contains_font(self):
        result = build_format_prompt_section("apa7")
        self.assertIn("Times New Roman", result)

    def test_ieee_contains_label(self):
        result = build_format_prompt_section("ieee")
        self.assertIn("IEEE", result)

    def test_ieee_contains_numbered_citation(self):
        result = build_format_prompt_section("ieee")
        self.assertIn("[N]", result)

    def test_mla9_contains_label(self):
        result = build_format_prompt_section("mla9")
        self.assertIn("MLA 9", result)

    def test_contains_coherence_restriction(self):
        result = build_format_prompt_section("apa7")
        self.assertIn("NO combines", result)

    def test_overrides_applied_to_prompt(self):
        overrides = {"body": {"font_size_pt": 14}}
        result = build_format_prompt_section("apa7", overrides)
        self.assertIn("14pt", result)

    def test_fallback_to_apa7_for_unknown(self):
        result = build_format_prompt_section("unknown_format")
        self.assertIn("APA 7", result)


# ---------------------------------------------------------------------------
# /api/formats endpoint
# ---------------------------------------------------------------------------

class FormatsEndpointTest(TestCase):
    def test_formats_list_public(self):
        client = APIClient()
        resp = client.get("/api/formats")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertIn("items", data)
        self.assertEqual(len(data["items"]), len(FORMATS))

    def test_each_item_has_required_fields(self):
        client = APIClient()
        resp = client.get("/api/formats")
        for item in resp.json()["items"]:
            for key in ("id", "label", "body", "headings", "citations", "page"):
                self.assertIn(key, item)

    def test_apa7_in_response(self):
        client = APIClient()
        resp = client.get("/api/formats")
        ids = {item["id"] for item in resp.json()["items"]}
        self.assertIn("apa7", ids)

    def test_ieee_in_response(self):
        client = APIClient()
        resp = client.get("/api/formats")
        ids = {item["id"] for item in resp.json()["items"]}
        self.assertIn("ieee", ids)


# ---------------------------------------------------------------------------
# Project CREATE sets document_format from template default
# ---------------------------------------------------------------------------

class ProjectCreateFormatTest(TestCase):
    def test_thesis_gets_apa7_by_default(self):
        client, _ = _make_api_client()
        resp = client.post("/api/projects", {"name": "Mi tesis", "template": "thesis"}, format="json")
        self.assertEqual(resp.status_code, 201)
        project = resp.json()["project"]
        self.assertEqual(project["documentFormat"], "apa7")

    def test_proposal_gets_ieee_by_default(self):
        client, _ = _make_api_client()
        resp = client.post("/api/projects", {"name": "Mi propuesta", "template": "proposal"}, format="json")
        self.assertEqual(resp.status_code, 201)
        project = resp.json()["project"]
        self.assertEqual(project["documentFormat"], "ieee")

    def test_wiki_gets_mla9_by_default(self):
        client, _ = _make_api_client()
        resp = client.post("/api/projects", {"name": "Mi wiki", "template": "wiki"}, format="json")
        self.assertEqual(resp.status_code, 201)
        project = resp.json()["project"]
        self.assertEqual(project["documentFormat"], "mla9")


# ---------------------------------------------------------------------------
# Project PATCH documentFormat
# ---------------------------------------------------------------------------

class ProjectPatchFormatTest(TestCase):
    def _create_project(self):
        client, user = _make_api_client()
        resp = client.post("/api/projects", {"name": "Proyecto test", "template": "thesis"}, format="json")
        self.assertEqual(resp.status_code, 201)
        return client, resp.json()["project"]["id"]

    def test_patch_document_format(self):
        client, pid = self._create_project()
        resp = client.patch(f"/api/projects/{pid}", {"documentFormat": "ieee"}, format="json")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["project"]["documentFormat"], "ieee")

    def test_patch_invalid_format_returns_400(self):
        client, pid = self._create_project()
        resp = client.patch(f"/api/projects/{pid}", {"documentFormat": "badformat"}, format="json")
        self.assertEqual(resp.status_code, 400)

    def test_patch_format_overrides(self):
        client, pid = self._create_project()
        overrides = {"body": {"font_size_pt": 11}}
        resp = client.patch(
            f"/api/projects/{pid}",
            {"documentFormatOverrides": overrides},
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["project"]["documentFormatOverrides"], overrides)

    def test_patch_format_overrides_null_resets(self):
        client, pid = self._create_project()
        resp = client.patch(
            f"/api/projects/{pid}",
            {"documentFormatOverrides": None},
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["project"]["documentFormatOverrides"], {})
