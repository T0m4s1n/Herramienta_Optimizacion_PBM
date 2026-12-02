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


class AgentChatJsonReplyTest(SimpleTestCase):
    """Document analysis goes through the chat agent and must keep its JSON arrays."""

    PAYLOAD = (
        '{"sections": [{"sectionId": "73b290c7-899f-48b4-b50b-e2eb3da1358f", "sectionTitle": "1. INTRODUCCIÓN", '
        '"issues": [{"type": "grammar", "severity": "warning", "description": "Concordancia de número en la frase"}], '
        '"score": 90}], "globalSummary": "Bien", "overallScore": 90}'
    )

    def test_json_reply_kept_intact(self):
        self.assertEqual(sanitize_agent_chat_response(self.PAYLOAD), self.PAYLOAD)

    def test_fenced_json_reply_unwrapped(self):
        out = sanitize_agent_chat_response(f"```json\n{self.PAYLOAD}\n```")
        self.assertEqual(out, self.PAYLOAD)

    def test_sanitizing_twice_is_stable(self):
        once = sanitize_agent_chat_response(self.PAYLOAD)
        self.assertEqual(sanitize_agent_chat_response(once), self.PAYLOAD)
