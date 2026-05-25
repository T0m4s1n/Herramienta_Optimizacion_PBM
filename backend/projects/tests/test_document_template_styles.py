from django.test import SimpleTestCase

from projects.document_template_styles import (
    ai_style_hints_for_section,
    build_thesis_cover_seed,
    get_template_style_bundle,
    seed_section_body,
)


class DocumentTemplateStylesTestCase(SimpleTestCase):
    def test_thesis_style_bundle_exposes_portada(self):
        bundle = get_template_style_bundle("thesis")
        self.assertIsNotNone(bundle)
        assert bundle is not None
        self.assertEqual(bundle["documentDefaults"]["fontFamily"], "Times New Roman")
        titles = [s["sectionTitle"] for s in bundle["styledSections"]]
        self.assertIn("PORTADA", titles)

    def test_seed_portada_uses_project_name_only(self):
        body = seed_section_body(
            template_id="thesis",
            section_title="PORTADA",
            project_name="Herramienta PBM",
        )
        self.assertIn("HERRAMIENTA PBM", body)
        self.assertNotIn("NOMBRE DEL ESTUDIANTE", body)
        self.assertNotIn("UNIVERSIDAD COOPERATIVA", body)

    def test_seed_ignored_for_non_styled_sections(self):
        body = seed_section_body(
            template_id="thesis",
            section_title="INTRODUCCION",
            project_name="X",
        )
        self.assertEqual(body, "")

    def test_ai_hints_for_portada(self):
        hint = ai_style_hints_for_section("thesis", "portada")
        self.assertIn("Times New Roman", hint)

    def test_build_thesis_cover_seed_minimal(self):
        md = build_thesis_cover_seed("Mi tesis")
        self.assertIn("MI TESIS", md)
        self.assertNotIn("Asesor:", md)
        self.assertNotIn("NOMBRE DEL ESTUDIANTE", md)
