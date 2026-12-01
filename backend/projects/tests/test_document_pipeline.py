"""Unit tests for the document pipeline stages: plan parsing, structure transforms, citations."""

import json
from unittest.mock import MagicMock, patch

from django.test import SimpleTestCase, TestCase

from projects.document_citations import _from_user_material, extract_citations, split_entries
from projects.document_plan import _parse_plan, gather_sources, section_brief_from_plan
from projects.prepare_tools import _render_kroki, sanitize_mermaid
from projects.document_structure import (
    _captions,
    _number_subheadings,
    base_title,
    expand_writer_markers,
)
from projects.section_compose import clean_section_body


class PlanTestCase(SimpleTestCase):
    def test_parse_keeps_known_sections_and_sanitizes(self):
        raw = "```json\n" + json.dumps({
            "thesis": "T",
            "sections": [
                {"title": "introduccion", "purpose": "P", "key_points": ["a", "b"],
                 "visuals": [{"type": "weird", "title": "V"}], "author_inputs": [{"instruction": "dato"}]},
                {"title": "Sección inventada", "purpose": "x"},
            ],
        }) + "\n```"
        plan = _parse_plan(raw, ["INTRODUCCION", "METODOLOGIA"])
        self.assertEqual([s["title"] for s in plan["sections"]], ["INTRODUCCION"])
        self.assertEqual(plan["sections"][0]["visuals"][0]["type"], "figure")
        self.assertEqual(plan["sections"][0]["author_inputs"][0]["label"], "Tu aporte")

    def test_invalid_plan(self):
        self.assertIsNone(_parse_plan("no json", ["A"]))
        self.assertIsNone(_parse_plan('{"sections": [{"title": "otra"}]}', ["A"]))

    def test_brief_lists_other_sections_to_avoid_repetition(self):
        plan = {"thesis": "T", "sections": [
            {"title": "A", "purpose": "pa", "key_points": ["k"], "subsections": [], "evidence": [],
             "visuals": [], "author_inputs": [], "avoid": ["antecedente Chía"]},
            {"title": "B", "purpose": "pb", "key_points": [], "subsections": [], "evidence": [],
             "visuals": [], "author_inputs": [], "avoid": []},
        ]}
        block = section_brief_from_plan(plan, "a")
        self.assertIn("Puntos que DEBES desarrollar:\n- k", block)
        self.assertIn("- B: pb", block)
        self.assertIn("Evita: antecedente Chía", block)
        self.assertEqual(section_brief_from_plan(None, "A"), "")


class StructureTestCase(SimpleTestCase):
    def test_writer_markers_expand(self):
        out = expand_writer_markers("Texto [FIGURA: Ciclo del agua | water cycle diagram] fin [TABLA: Costos]")
        self.assertIn("[[CAP:FIG:Ciclo del agua]]\n\n[IMAGEN: water cycle diagram]", out)
        self.assertIn("[[CAP:TAB:Costos]]", out)

    def test_subheadings_numbered_and_stray_h2_demoted(self):
        body, toc = _number_subheadings("## Uno\n\ntexto\n\n#### Detalle\n\n### 2.4 Dos", 3)
        self.assertIn("### 3.1 Uno", body)
        self.assertIn("#### 3.1.1 Detalle", body)
        self.assertIn("### 3.2 Dos", body)  # stale numbering replaced
        self.assertEqual(toc[0], (3, "3.1 Uno"))

    def test_captions_numbered_and_orphans_dropped(self):
        counters, index = {"Figura": 0, "Tabla": 0}, []
        body = (
            "[[CAP:FIG:Mapa]]\n\n![mapa](https://x/a.png)\n\n*Autor, CC BY*\n\n"
            "[[CAP:FIG:Sin imagen]]\n\nTexto normal.\n\n"
            "[[CAP:TAB:Datos]]\n\n| a |\n| --- |\n| 1 |"
        )
        out = _captions(body, counters, index)
        self.assertIn("**Figura 1**\n\n*Mapa*\n\n![mapa](https://x/a.png)\n\n*Nota.* Autor, CC BY", out)
        self.assertNotIn("Sin imagen", out)
        self.assertIn("**Tabla 1**\n\n*Datos*", out)
        self.assertEqual(index, [("Figura", 1, "Mapa"), ("Tabla", 1, "Datos")])

    def test_base_title(self):
        self.assertEqual(base_title("2. METODOLOGÍA"), "METODOLOGÍA")
        self.assertEqual(base_title("METODOLOGIA"), "METODOLOGIA")

    def test_clean_body_keeps_subheading_that_starts_with_title(self):
        body = "### Objetivo general\n\nA.\n\n### Objetivos específicos\n\n1. B"
        self.assertIn("### Objetivos específicos", clean_section_body(body, "OBJETIVOS"))
        self.assertEqual(clean_section_body("## OBJETIVOS\n\nTexto.", "OBJETIVOS"), "Texto.")


class CitationsTestCase(SimpleTestCase):
    def test_extracts_parenthetical_narrative_and_multiple(self):
        text = (
            "Según Fonseca et al. (2005) el problema persiste (Ministerio del Medio Ambiente, 1998; "
            "Decreto 1713, 2002). Otra vez (Fonseca et al., 2005, p. 12). Ver (ver Tchobanoglous, 1994)."
        )
        cited = extract_citations(text)
        self.assertIn("Fonseca et al., 2005", cited)
        self.assertIn("Ministerio del Medio Ambiente, 1998", cited)
        self.assertIn("Decreto 1713, 2002", cited)
        self.assertIn("Tchobanoglous, 1994", cited)
        self.assertEqual(sum(1 for c in cited if c.startswith("Fonseca")), 1)

    def test_ignores_non_citations(self):
        self.assertEqual(extract_citations("entre junio (de 2004) y (12 hectáreas)"), [])

    def test_split_entries_skips_author_blocks(self):
        body = "A, B. (2001). Título largo del trabajo.\n\n> ✍️ **Tu aporte — X:** y\n\ncorto"
        self.assertEqual(split_entries(body), ["A, B. (2001). Título largo del trabajo."])

    def test_user_material_detection(self):
        self.assertTrue(_from_user_material("Fonseca Fonseca, D. (2005). Manejo…", "Presentado por Fonseca…"))
        self.assertFalse(_from_user_material("Brunner, P. (2015). Waste…", "Presentado por Fonseca…"))


class MermaidTestCase(SimpleTestCase):
    def test_labels_are_quoted(self):
        out = sanitize_mermaid("flowchart TD\n A[Riego (actual)] -->|pérdida: 45 %| B{¿Más de 30 %?}\n C[(BD)]")
        self.assertIn('A["Riego (actual)"]', out)
        self.assertIn('|"pérdida: 45 %"|', out)
        self.assertIn('B{"¿Más de 30 %?"}', out)
        self.assertIn("C[(BD)]", out)  # special shapes untouched

    @patch("projects.prepare_tools.urlopen")
    def test_kroki_request_sends_user_agent(self, urlopen):
        urlopen.return_value.__enter__.return_value.read.return_value = b"<svg/>"
        _render_kroki("graph TD; A-->B")
        request = urlopen.call_args.args[0]
        self.assertIn("Wordy", request.get_header("User-agent"))  # Kroki answers 403 to Python-urllib


class ResearchAndBibliographyTestCase(TestCase):
    def setUp(self):
        from accounts.models import User
        from projects.models import Project

        user = User.objects.create_user(email="rb@example.com", password="Password123!", name="R")
        self.project = Project.objects.create(owner=user, name="P", template=Project.TEMPLATE_THESIS)

    @patch("projects.document_plan.search_scholar")
    def test_gather_sources_dedupes_and_stores(self, scholar):
        paper = {"apa": "Doe, J. (2020). Drip irrigation.", "title": "Drip irrigation", "authors": "Doe",
                 "year": "2020", "doi": "10.1/x"}
        scholar.return_value = {"results": [paper, dict(paper), {"apa": "", "year": "2021", "doi": "10.1/y"}]}
        plan = {"research_queries": ["drip irrigation", "soil moisture sensors"], "sections": []}
        sources = gather_sources(self.project, plan)
        self.assertEqual([s["doi"] for s in sources], ["10.1/x"])
        self.project.refresh_from_db()
        self.assertEqual(self.project.document_plan["sources"][0]["apa"], "Doe. (2020). Drip irrigation. https://doi.org/10.1/x")
        self.assertIn("FUENTES ACADÉMICAS VERIFICADAS", section_brief_from_plan(
            {"sources": sources, "sections": [{"title": "A", "purpose": "", "key_points": [], "subsections": [],
                                               "evidence": [], "visuals": [], "author_inputs": [], "avoid": []}]},
            "A"))

    def test_no_citations_leaves_an_author_task_instead_of_inventing(self):
        from projects.document_citations import NO_SOURCES_TASK, build_bibliography
        from projects.models import ProjectSection

        ProjectSection.objects.create(project=self.project, title="1. INTRODUCCIÓN", body="Texto sin citas.", position=0)
        bib = ProjectSection.objects.create(project=self.project, title="BIBLIOGRAFÍA", body="", position=1)
        write = MagicMock()
        summary = build_bibliography(project=self.project, write=write, system="", reference="x", user_material="")
        write.assert_not_called()
        bib.refresh_from_db()
        self.assertEqual(bib.body, NO_SOURCES_TASK)
        self.assertEqual(summary["entries"], 0)

    def test_explanations_are_not_entries(self):
        self.assertEqual(split_entries("No se identificaron fuentes bibliográficas en el material aportado."), [])
        self.assertEqual(len(split_entries("Doe, J. (s. f.). Manual de riego. Editorial X.")), 1)


class SpeedAndFormatTestCase(SimpleTestCase):
    def test_apa_reference_formats(self):
        from projects.document_plan import format_apa_reference as fmt

        self.assertEqual(
            fmt({"authors": "Francis E. Ohmes, Harry L. Manges", "year": "1977", "title": "Runoff",
                 "journal": "Trans. ASAE", "doi": "10.1/x"}),
            "Ohmes, F. E., & Manges, H. L. (1977). Runoff. Trans. ASAE. https://doi.org/10.1/x",
        )
        self.assertEqual(fmt({"authors": "Kasaka, S., & Njau, K.", "year": "2002", "title": "T."}),
                         "Kasaka, S., & Njau, K. (2002). T.")
        self.assertEqual(fmt({"authors": "Juan de la Cruz", "year": "2010", "title": "Riego"}),
                         "de la Cruz, J. (2010). Riego.")

    @patch("projects.ai_provider.urlopen")
    def test_deepseek_calls_disable_hidden_reasoning_unless_requested(self, urlopen):
        import json as _json

        from projects.ai_provider import _stream_chat_completion

        urlopen.return_value.__enter__.return_value = iter([b"data: [DONE]\n"])
        list(_stream_chat_completion(system="s", user="u", model="deepseek-v4-pro", reasoning_effort=None))
        payload = _json.loads(urlopen.call_args.args[0].data)
        self.assertEqual(payload["thinking"], {"type": "disabled"})
        list(_stream_chat_completion(system="s", user="u", model="deepseek-v4-pro", reasoning_effort="high"))
        payload = _json.loads(urlopen.call_args.args[0].data)
        self.assertEqual(payload["thinking"], {"type": "enabled"})
