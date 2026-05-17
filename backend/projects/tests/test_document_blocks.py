from django.test import TestCase

from projects.document_blocks import blocks_to_markdown, section_payload_to_body


class DocumentBlocksTestCase(TestCase):
    def test_blocks_to_markdown_paragraphs_and_heading(self):
        md = blocks_to_markdown(
            [
                {"type": "heading", "level": 3, "text": "Subtítulo"},
                {"type": "paragraph", "text": "Primer párrafo."},
                {"type": "bullet_list", "items": ["Uno", "Dos"]},
            ]
        )
        self.assertIn("### Subtítulo", md)
        self.assertIn("Primer párrafo.", md)
        self.assertIn("- Uno", md)

    def test_section_payload_prefers_content_blocks(self):
        body = section_payload_to_body(
            {
                "section_index": 0,
                "content_blocks": [{"type": "paragraph", "text": "Desde bloques"}],
                "body_markdown": "Ignorado",
            }
        )
        self.assertEqual(body, "Desde bloques")

    def test_section_payload_fallback_markdown(self):
        body = section_payload_to_body({"section_index": 0, "body_markdown": "  legacy  "})
        self.assertEqual(body, "legacy")
