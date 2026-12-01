"""Server-side section drafting, job robustness and the per-project AI context."""

import json
from datetime import timedelta
from unittest.mock import patch

from django.core.cache import cache
from django.test import SimpleTestCase, TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from projects.ai_context import get_project_ai_context, template_guide
from projects.ai_provider import AIProviderError, AIProviderResult, AIProviderStreamChunk
from projects.models import PrepareJob, Project, ProjectRequirements, ProjectSection
from projects.document_structure import base_title, structure_document
from projects.prepare_jobs import run_prepare_job
from projects.section_compose import (
    _key,
    clean_section_body,
    compose_sections,
    count_words,
    mark_stale_job_if_needed,
    parse_bibliography,
)

LONG = "Este apartado ya estaba redactado con suficiente desarrollo " * 4


def stream_of(text):
    return lambda **_kw: iter([AIProviderStreamChunk(delta=text)])


class CleanBodyTestCase(SimpleTestCase):
    def test_strips_heading_fence_and_think(self):
        raw = "```markdown\n## Introducción\n<think>x</think>Texto final del apartado.\n```"
        self.assertEqual(clean_section_body(raw, "Introducción"), "Texto final del apartado.")

    def test_keeps_mermaid_blocks(self):
        raw = "Intro.\n\n```mermaid\ngraph TD; A-->B\n```\n\nCierre."
        self.assertIn("```mermaid", clean_section_body(raw, "X"))

    def test_placeholder_is_rejected(self):
        self.assertEqual(clean_section_body("[Nombre del autor] escribió", "X"), "")

    def test_bibliography_parse(self):
        refs = parse_bibliography("- FAO. (2006). Evapotranspiración del cultivo.\n\ncorto")
        self.assertEqual(len(refs), 1)
        self.assertTrue(refs[0]["apa"].startswith("FAO."))


PLAN_JSON = {
    "thesis": "El goteo con sensores ahorra agua sin perder rendimiento.",
    "terminology": ["Escorrentía: agua que se pierde por la superficie"],
    "sections": [
        {"title": "INTRODUCCION", "purpose": "Presentar el problema", "key_points": ["Pérdida del 45 %"],
         "subsections": ["Contexto"], "author_inputs": [{"label": "Datos de campo", "instruction": "Caudal medido"}]},
        {"title": "METODOLOGIA", "purpose": "Explicar el diseño", "key_points": ["Dos ciclos"],
         "visuals": [{"type": "table", "title": "Variables", "content": "variables del estudio"}]},
    ],
}

INTRO = "### Contexto\n\nLa finca pierde agua (FAO, 2006).\n\n[[APORTE: Datos de campo | Indica el caudal medido]]"
METODO = "Se comparan dos sistemas.\n\n[TABLA: Variables]\n\n| Variable | Unidad |\n| --- | --- |\n| Caudal | L/h |"
BIB = "FAO. (2006). Evapotranspiración del cultivo. FAO."


def fake_writer(*, system, user):
    if "lista de referencias" in user:
        return iter([AIProviderStreamChunk(delta=BIB)])
    if "«METODOLOGIA»" in user:
        return iter([AIProviderStreamChunk(delta=METODO)])
    return iter([AIProviderStreamChunk(delta=INTRO)])


@patch("projects.document_citations.search_scholar", return_value={"results": [
    {"title": "Evapotranspiración del cultivo", "year": "2006", "doi": "10.1/fao"}]})
@patch("projects.document_plan.chat_completion_streamed", return_value=AIProviderResult(text=json.dumps(PLAN_JSON)))
class ComposeTestCase(TestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user(email="c@example.com", password="Password123!", name="C")
        self.project = Project.objects.create(
            owner=self.user, name="Riego", template=Project.TEMPLATE_THESIS, status=Project.STATUS_REVIEW
        )
        ProjectRequirements.objects.create(project=self.project, objetivo="Evaluar riego por goteo")
        titles = ["Brief inicial", "PORTADA", "TABLA DE CONTENIDO", "INTRODUCCION", "METODOLOGIA", "BIBLIOGRAFIA"]
        for i, t in enumerate(titles):
            body = "[WORDY_BRIEF_OK] brief" if t == "Brief inicial" else ""
            ProjectSection.objects.create(project=self.project, title=t, body=body, position=i)
        self.job = PrepareJob.objects.create(
            project=self.project,
            status=PrepareJob.STATUS_QUEUED,
            reasoning_effort="medium",
            options={"plannedSections": [{"title": "METODOLOGIA", "minParagraphs": 7}]},
        )

    def section(self, key):
        """Find a section by its base title (the structure stage numbers and accents titles)."""
        for s in ProjectSection.objects.filter(project=self.project):
            if _key(base_title(s.title)) == _key(key):
                return s
        raise AssertionError(f"no section {key}")

    def body(self, key):
        return self.section(key).body

    @patch("projects.section_compose.chat_completion_stream", side_effect=fake_writer)
    def test_full_pipeline_plan_writers_structure_bibliography(self, stream, _plan, _scholar):
        run_prepare_job(self.job.id)

        self.job.refresh_from_db()
        self.project.refresh_from_db()
        self.assertEqual(self.job.status, PrepareJob.STATUS_DONE, self.job.message)
        self.assertEqual(self.project.status, Project.STATUS_DRAFT)
        self.assertEqual(self.project.document_plan["sections"][0]["title"], "INTRODUCCION")

        # Structure: numbered + accented titles, numbered sub-headings, author input block, table caption.
        self.assertEqual(self.section("INTRODUCCION").title, "1. INTRODUCCIÓN")
        self.assertEqual(self.section("METODOLOGIA").title, "2. METODOLOGÍA")
        self.assertEqual(self.section("BIBLIOGRAFIA").title, "BIBLIOGRAFÍA")
        intro = self.body("INTRODUCCION")
        self.assertIn("### 1.1 Contexto", intro)
        self.assertIn("> ✍️ **Tu aporte — Datos de campo:** Indica el caudal medido", intro)
        self.assertIn("**Tabla 1**\n\n*Variables*\n\n| Variable | Unidad |", self.body("METODOLOGIA"))
        toc = self.body("TABLA DE CONTENIDO")
        self.assertIn("1\\. INTRODUCCIÓN", toc)
        self.assertIn(" 1.1 Contexto", toc)
        self.assertIn("**Índice de tablas**\n\nTabla 1. Variables", toc)
        self.assertTrue(self.body("Brief inicial").startswith("[WORDY_BRIEF_OK]"))  # untouched

        # Bibliography: only the cited work, verified → DOI added, no warning block.
        bib = self.body("BIBLIOGRAFIA")
        self.assertIn("FAO. (2006)", bib)
        self.assertIn("https://doi.org/10.1/fao", bib)
        self.assertNotIn("Tu aporte", bib)
        bib_prompt = next(c.kwargs["user"] for c in stream.call_args_list if "lista de referencias" in c.kwargs["user"])
        self.assertIn("- FAO, 2006", bib_prompt)

        # Writers get their plan slice + planned depth; all calls share the system prefix (prompt cache).
        metodologia = next(c for c in stream.call_args_list if "«METODOLOGIA»" in c.kwargs["user"])
        self.assertIn("al menos 7 párrafos", metodologia.kwargs["user"])
        self.assertIn("PLAN EDITORIAL", metodologia.kwargs["user"])
        self.assertIn("Incluye una TABLA «Variables»", metodologia.kwargs["user"])
        self.assertEqual(len({c.kwargs["system"] for c in stream.call_args_list}), 1)
        self.assertIn("tesis académica", stream.call_args_list[0].kwargs["system"])

    @patch("projects.section_compose.chat_completion_stream", side_effect=fake_writer)
    def test_retry_keeps_drafted_sections_and_structure_is_idempotent(self, stream, _plan, _scholar):
        ProjectSection.objects.filter(project=self.project, title="INTRODUCCION").update(body=LONG)
        run_prepare_job(self.job.id)
        self.assertEqual(self.body("INTRODUCCION"), LONG.strip())  # neither cleared nor regenerated
        self.assertFalse(any("«INTRODUCCION»" in c.kwargs["user"] for c in stream.call_args_list))
        first = {s.id: (s.title, s.body) for s in ProjectSection.objects.filter(project=self.project)}
        structure_document(self.project)  # a second pass changes nothing
        second = {s.id: (s.title, s.body) for s in ProjectSection.objects.filter(project=self.project)}
        self.assertEqual(first, second)

    @patch("projects.section_compose.time.sleep", lambda *_a: None)
    @patch("projects.section_compose.chat_completion_stream")
    def test_partial_failure_saves_finished_sections_and_fails_job(self, stream, _plan, _scholar):
        def fake(*, system, user):
            if "«METODOLOGIA»" in user:
                raise AIProviderError("AI_DOWN", "down")
            return iter([AIProviderStreamChunk(delta="Texto bueno de la introducción.")])

        stream.side_effect = fake
        run_prepare_job(self.job.id)
        self.job.refresh_from_db()
        self.project.refresh_from_db()
        self.assertEqual(self.job.status, PrepareJob.STATUS_FAILED)
        self.assertEqual(self.job.error_code, "SECTIONS_FAILED")
        self.assertEqual(self.body("INTRODUCCION"), "Texto bueno de la introducción.")
        self.assertEqual(self.project.status, Project.STATUS_REVIEW)  # not handed to the editor half-done
        statuses = {r["title"]: r["status"] for r in self.job.section_progress}
        self.assertEqual(statuses["METODOLOGIA"], "failed")

    @patch("projects.section_compose.chat_completion_stream", side_effect=stream_of("texto"))
    def test_cancel_during_compose_stops_without_finalizing(self, _stream, _plan, _scholar):
        def user_cancels(job_id):
            # What POST /prepare/cancel does while the worker is drafting.
            PrepareJob.objects.filter(id=job_id).update(status=PrepareJob.STATUS_CANCELLED)
            return True

        with patch("projects.section_compose._is_cancelled", side_effect=user_cancels):
            run_prepare_job(self.job.id)
        self.job.refresh_from_db()
        self.project.refresh_from_db()
        self.assertEqual(self.job.status, PrepareJob.STATUS_CANCELLED)
        self.assertEqual(self.project.status, Project.STATUS_REVIEW)

    @patch("projects.section_compose.chat_completion_stream", side_effect=fake_writer)
    def test_unverified_references_become_an_author_task(self, _stream, _plan, scholar):
        scholar.return_value = {"results": []}
        run_prepare_job(self.job.id)
        self.assertIn("✍️ **Tu aporte — Verifica estas referencias:**", self.body("BIBLIOGRAFIA"))

    def test_compose_with_nothing_pending_skips_writers(self, plan, _scholar):
        for t in ("INTRODUCCION", "METODOLOGIA"):
            ProjectSection.objects.filter(project=self.project, title=t).update(body=LONG)
        ProjectSection.objects.filter(project=self.project, title="BIBLIOGRAFIA").delete()
        with patch("projects.section_compose.chat_completion_stream") as stream:
            compose_sections(job_id=self.job.id, project=self.project, planned=[], extensive=False)
            stream.assert_not_called()
        plan.assert_not_called()


class JobRobustnessTestCase(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(email="r@example.com", password="Password123!", name="R")
        self.project = Project.objects.create(owner=self.user, name="P", template=Project.TEMPLATE_BLANK)
        self.job = PrepareJob.objects.create(project=self.project, status=PrepareJob.STATUS_QUEUED)

    def test_stale_running_job_is_marked_failed(self):
        PrepareJob.objects.filter(id=self.job.id).update(
            status=PrepareJob.STATUS_RUNNING, updated_at=timezone.now() - timedelta(minutes=30)
        )
        job = mark_stale_job_if_needed(PrepareJob.objects.get(id=self.job.id))
        self.assertEqual(job.status, PrepareJob.STATUS_FAILED)
        self.assertEqual(job.error_code, "WORKER_LOST")
        fresh = PrepareJob.objects.create(project=self.project, status=PrepareJob.STATUS_RUNNING)
        self.assertEqual(mark_stale_job_if_needed(fresh).status, PrepareJob.STATUS_RUNNING)

    def test_count_words(self):
        self.assertEqual(count_words("## Hola *mundo* - uno"), 3)


class AIContextTestCase(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(email="ctx@example.com", password="Password123!", name="X")
        self.project = Project.objects.create(owner=self.user, name="Informe Q1", template=Project.TEMPLATE_REPORT)
        ProjectSection.objects.create(project=self.project, title="Resumen", body="", position=0)
        self.req = ProjectRequirements.objects.create(project=self.project, objetivo="Medir ventas", tono="ejecutivo")

    def test_contains_template_guide_brief_and_structure(self):
        md = get_project_ai_context(self.project, [{"title": "Resumen", "minParagraphs": 2}])
        self.assertIn("# Contexto del proyecto: Informe Q1", md)
        self.assertIn(template_guide("report").splitlines()[0], md)
        self.assertIn("Medir ventas", md)
        self.assertIn("1. Resumen (mín. 2 párrafos)", md)

    def test_cached_until_inputs_change(self):
        first = get_project_ai_context(self.project)
        with patch("projects.ai_context.render_context_md") as render:
            self.assertEqual(get_project_ai_context(Project.objects.get(pk=self.project.pk)), first)
            render.assert_not_called()
        self.req.objetivo = "Medir margen"
        self.req.save()
        self.assertIn("Medir margen", get_project_ai_context(Project.objects.get(pk=self.project.pk)))

    def test_unknown_template_falls_back_to_blank_guide(self):
        self.assertIn("documento libre", template_guide("does-not-exist"))


class PrepareEndpointsTestCase(TestCase):
    def setUp(self):
        cache.clear()
        self.client_api = APIClient()
        token = self.client_api.post(
            "/api/auth/register", {"email": "ep@example.com", "name": "E", "password": "Password123!"}, format="json"
        ).json()["token"]
        self.client_api.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        self.pid = self.client_api.post("/api/projects", {"name": "P", "template": "blank"}, format="json").json()[
            "project"
        ]["id"]

    @patch("projects.ai_views.enqueue_prepare_job")
    def test_prepare_accepts_brief_with_optional_fields_empty_and_stores_options(self, enqueue):
        self.client_api.put(f"/api/projects/{self.pid}/requirements", {"tono": "formal"}, format="json")
        res = self.client_api.post(
            f"/api/projects/{self.pid}/prepare",
            {"options": {"plannedSections": [{"title": "A", "minParagraphs": 40}, {"title": " "}]}},
            format="json",
        )
        self.assertEqual(res.status_code, 202, res.content)
        job = PrepareJob.objects.get(id=res.json()["job"]["id"])
        self.assertEqual(job.options, {"plannedSections": [{"title": "A", "minParagraphs": 12}]})
        enqueue.assert_called_once()

    @patch("projects.ai_views.enqueue_prepare_job")
    def test_reopening_attaches_to_running_job_but_replaces_a_dead_one(self, enqueue):
        self.client_api.put(f"/api/projects/{self.pid}/requirements", {"objetivo": "x"}, format="json")
        first = self.client_api.post(f"/api/projects/{self.pid}/prepare", {}, format="json").json()["job"]["id"]
        again = self.client_api.post(f"/api/projects/{self.pid}/prepare", {}, format="json").json()["job"]["id"]
        self.assertEqual(first, again)
        PrepareJob.objects.filter(id=first).update(updated_at=timezone.now() - timedelta(hours=1))
        cache.clear()
        third = self.client_api.post(f"/api/projects/{self.pid}/prepare", {}, format="json").json()["job"]["id"]
        self.assertNotEqual(first, third)
        self.assertEqual(PrepareJob.objects.get(id=first).error_code, "WORKER_LOST")

    def test_status_reports_section_progress(self):
        project = Project.objects.get(id=self.pid)
        PrepareJob.objects.create(
            project=project,
            status=PrepareJob.STATUS_RUNNING,
            section_progress=[{"title": "A", "status": "done", "words": 10}],
        )
        job = self.client_api.get(f"/api/projects/{self.pid}/prepare/status").json()["job"]
        self.assertEqual(job["sectionProgress"][0]["status"], "done")

    def test_invalid_options(self):
        self.client_api.put(f"/api/projects/{self.pid}/requirements", {"objetivo": "x"}, format="json")
        res = self.client_api.post(f"/api/projects/{self.pid}/prepare", {"options": "x"}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_ai_context_endpoint(self):
        res = self.client_api.get(f"/api/projects/{self.pid}/ai-context")
        self.assertEqual(res.status_code, 200)
        self.assertIn("# Contexto del proyecto: P", res.json()["markdown"])
