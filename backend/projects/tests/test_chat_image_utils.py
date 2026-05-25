from django.test import TestCase

from projects.chat_image_utils import ensure_markdown_image_embedded, parse_markdown_images


class ChatImageUtilsTestCase(TestCase):
    def test_parse_markdown_images(self):
        url = "http://127.0.0.1:8000/api/projects/x/assets/y/raw"
        body = f"Texto\n\n![Magnavox]({url})\n"
        imgs = parse_markdown_images(body)
        self.assertEqual(len(imgs), 1)
        self.assertEqual(imgs[0]["url"], url)

    def test_ensure_embedded_adds_markdown(self):
        url = "http://127.0.0.1:8000/api/projects/x/assets/y/raw"
        out = ensure_markdown_image_embedded("Solo texto.", url, "Figura 1")
        self.assertIn(f"![Figura 1]({url})", out)
