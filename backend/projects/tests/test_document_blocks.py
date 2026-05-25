from django.test import TestCase

from projects.document_blocks import (
    blocks_to_markdown,
    extract_section_style_data,
    normalize_block_style,
    section_payload_to_body,
)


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

    # -----------------------------------------------------------------------
    # image / diagram blocks
    # -----------------------------------------------------------------------

    def test_image_block_renders_markdown(self):
        md = blocks_to_markdown([
            {"type": "image", "url": "/api/projects/x/assets/y/raw", "alt": "Gráfico", "caption": "Figura 1"},
        ])
        self.assertIn("![Gráfico](/api/projects/x/assets/y/raw)", md)
        self.assertIn("*Figura 1*", md)

    def test_diagram_block_without_caption(self):
        md = blocks_to_markdown([
            {"type": "diagram", "url": "/api/projects/x/assets/z/raw", "alt": "Diagrama"},
        ])
        self.assertIn("![Diagrama]", md)
        self.assertNotIn("**", md)

    def test_image_block_missing_url_skipped(self):
        md = blocks_to_markdown([
            {"type": "image", "alt": "sin url"},
            {"type": "paragraph", "text": "Hola"},
        ])
        self.assertNotIn("![", md)
        self.assertIn("Hola", md)


class NormalizeBlockStyleTestCase(TestCase):
    def test_valid_style_passes(self):
        raw = {
            "font_family": "Times New Roman",
            "font_size_pt": 12,
            "alignment": "justify",
            "bold": True,
            "italic": False,
            "spacing_before_pt": 6,
        }
        result = normalize_block_style(raw)
        self.assertIsNotNone(result)
        self.assertEqual(result["fontFamily"], "Times New Roman")
        self.assertEqual(result["fontSizePt"], 12.0)
        self.assertEqual(result["alignment"], "justify")
        self.assertTrue(result["bold"])
        self.assertFalse(result["italic"])
        self.assertEqual(result["spacingBeforePt"], 6.0)

    def test_invalid_font_family_excluded(self):
        result = normalize_block_style({"font_family": "Comic Sans MS"})
        self.assertIsNone(result)

    def test_font_size_out_of_range_excluded(self):
        result = normalize_block_style({"font_size_pt": 100})
        self.assertIsNone(result)

    def test_alignment_invalid_excluded(self):
        result = normalize_block_style({"alignment": "diagonal"})
        self.assertIsNone(result)

    def test_empty_dict_returns_none(self):
        self.assertIsNone(normalize_block_style({}))
        self.assertIsNone(normalize_block_style(None))  # type: ignore[arg-type]

    def test_partial_valid_keeps_valid_keys(self):
        result = normalize_block_style({"font_family": "Arial", "font_size_pt": 999})
        self.assertIsNotNone(result)
        self.assertEqual(result["fontFamily"], "Arial")
        self.assertNotIn("fontSizePt", result)

    def test_bold_must_be_bool(self):
        result = normalize_block_style({"bold": "yes"})
        self.assertIsNone(result)


class ExtractSectionStyleDataTestCase(TestCase):
    def test_extracts_section_and_block_styles(self):
        item = {
            "section_index": 0,
            "section_style": {"font_family": "Times New Roman", "alignment": "center"},
            "content_blocks": [
                {"type": "paragraph", "text": "A", "style": {"font_size_pt": 16, "bold": True}},
                {"type": "paragraph", "text": "B"},
            ],
        }
        data = extract_section_style_data(item)
        self.assertEqual(data["version"], 1)
        self.assertEqual(data["section_style"]["fontFamily"], "Times New Roman")
        self.assertEqual(data["section_style"]["alignment"], "center")
        block_styles = data["block_styles"]
        self.assertIsNotNone(block_styles[0])
        self.assertEqual(block_styles[0]["fontSizePt"], 16.0)
        self.assertTrue(block_styles[0]["bold"])
        self.assertIsNone(block_styles[1])

    def test_no_styles_returns_empty(self):
        item = {
            "section_index": 0,
            "content_blocks": [{"type": "paragraph", "text": "Sin estilos"}],
        }
        data = extract_section_style_data(item)
        self.assertEqual(data, {})

    def test_invalid_section_style_excluded(self):
        item = {
            "section_index": 0,
            "section_style": {"font_family": "Wingdings", "alignment": "diagonal"},
        }
        data = extract_section_style_data(item)
        self.assertEqual(data, {})
