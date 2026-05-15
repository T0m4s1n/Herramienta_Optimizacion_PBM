from django.test import TestCase

from projects.pm_plaintext import pm_json_to_plaintext


class PmPlaintextTests(TestCase):
    def test_extracts_text_nodes(self):
        doc = {
            "type": "doc",
            "content": [
                {
                    "type": "paragraph",
                    "content": [{"type": "text", "text": "Hello "}, {"type": "text", "text": "world"}],
                }
            ],
        }
        self.assertIn("Hello", pm_json_to_plaintext(doc))
        self.assertIn("world", pm_json_to_plaintext(doc))

    def test_empty(self):
        self.assertEqual(pm_json_to_plaintext({}), "")
        self.assertEqual(pm_json_to_plaintext(None), "")
