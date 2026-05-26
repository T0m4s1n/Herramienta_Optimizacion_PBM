from django.test import SimpleTestCase

from projects.ai_output_sanitize import (
    clean_prepare_draft_markdown,
    looks_like_process_narration,
    sanitize_agent_chat_response,
    sanitize_section_markdown,
)


class AiOutputSanitizeTestCase(SimpleTestCase):
    def test_sanitize_section_strips_process_narration(self):
        raw = (
            "Ahora preparo la propuesta para la sección PORTADA.\n\n"
            "Titulo sugerido: MI TITULO\n\n"
            "Contenido:\n\n"
            "MI TITULO\n\n"
            "Autor Uno\n\n"
            "Párrafo académico con suficiente desarrollo para el apartado."
        )
        out = sanitize_section_markdown(raw)
        self.assertNotIn("Ahora preparo", out)
        self.assertNotIn("Titulo sugerido", out)
        self.assertIn("MI TITULO", out)
        self.assertIn("Párrafo académico", out)

    def test_sanitize_agent_chat_drops_meta_tables(self):
        raw = (
            "Listo. La propuesta quedó pendiente de aprobación.\n\n"
            "Cambios pendientes:\n\n"
            "| Aspecto | Detalle |\n"
            "| Sección | PORTADA |\n\n"
            "Pulsa «Aplicar cambios» para confirmar."
        )
        out = sanitize_agent_chat_response(raw)
        self.assertNotIn("Aspecto", out)
        self.assertNotIn("Listo", out)

    def test_looks_like_process_narration(self):
        self.assertTrue(looks_like_process_narration("Ahora preparo la propuesta. Listo."))
        self.assertFalse(
            looks_like_process_narration(
                "Propuesta lista. Revisa el apartado PORTADA y pulsa «Aplicar cambios»."
            )
        )

    def test_clean_prepare_draft_keeps_headings(self):
        raw = (
            "[long bracket thinking removed]\n\n"
            "## INTRODUCCION\n\n"
            "Texto introductorio con contenido académico desarrollado."
        )
        out = clean_prepare_draft_markdown(raw)
        self.assertIn("## INTRODUCCION", out)
        self.assertIn("Texto introductorio", out)
