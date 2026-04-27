from unittest import TestCase
from unittest.mock import patch

from projects.ai_provider import AIProviderError, reasoning_completion


class AIProviderTestCase(TestCase):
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
