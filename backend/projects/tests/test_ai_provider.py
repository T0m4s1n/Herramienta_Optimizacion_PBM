from unittest import TestCase
from unittest.mock import patch

from projects.ai_provider import (
    AIProviderError,
    _endpoint_for_chat_completions,
    reasoning_completion,
)


class AIProviderTestCase(TestCase):
    def test_endpoint_for_chat_completions_appends_path_for_base_url(self):
        endpoint = _endpoint_for_chat_completions("https://api.deepseek.com")
        self.assertEqual(endpoint, "https://api.deepseek.com/chat/completions")

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_reasoning_completion_uses_deepseek_chat_payload(self, mock_urlopen, mock_get_ai_config):
        class Config:
            api_url = "https://api.deepseek.com"
            api_key = "k"
            timeout_ms = 1000

        class Response:
            def read(self):
                return b'{"choices":[{"message":{"content":"ok"}}]}'

            def __enter__(self):
                return self

            def __exit__(self, exc_type, exc, tb):
                return False

        mock_get_ai_config.return_value = Config()
        mock_urlopen.return_value = Response()

        result = reasoning_completion(system="s", user="u", model="deepseek-v4-pro", reasoning_effort="high")

        request_sent = mock_urlopen.call_args.args[0]
        self.assertEqual(request_sent.full_url, "https://api.deepseek.com/chat/completions")
        self.assertEqual(result.text, "ok")

        body = request_sent.data.decode("utf-8")
        self.assertIn('"thinking": {"type": "enabled"}', body)
        self.assertIn('"reasoning_effort": "high"', body)
        self.assertIn('"messages"', body)

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_reasoning_completion_maps_system_exit_to_timeout_error(self, mock_urlopen, mock_get_ai_config):
        class Config:
            api_url = "https://example.com/v1"
            api_key = "k"
            timeout_ms = 1000

        mock_get_ai_config.return_value = Config()
        mock_urlopen.side_effect = SystemExit(1)

        with self.assertRaises(AIProviderError) as ctx:
            reasoning_completion(system="s", user="u", model="gpt-5.5", reasoning_effort="high")
        self.assertEqual(ctx.exception.code, "AI_PROVIDER_TIMEOUT")
