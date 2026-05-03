import tempfile
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch

from backend.ai_config import (
    ConfigError,
    EnvVar,
    _parse_float,
    _parse_int,
    _parse_url,
    get_ai_config,
    load_ai_config,
    reload_ai_config,
)


class AIConfigTestCase(TestCase):
    def test_missing_required_raises(self):
        with tempfile.TemporaryDirectory() as td:
            base_dir = Path(td)
            with self.assertRaises(ConfigError) as ctx:
                load_ai_config(base_dir=base_dir, environ={EnvVar.ENVIRONMENT: "development"})
            self.assertIn("AI_API_KEY", str(ctx.exception))

    def test_invalid_temperature_range(self):
        with tempfile.TemporaryDirectory() as td:
            base_dir = Path(td)
            env = {
                EnvVar.ENVIRONMENT: "development",
                EnvVar.AI_API_KEY: "k",
                EnvVar.AI_API_URL: "https://example.com/v1",
                EnvVar.AI_MODEL_NAME: "m",
                EnvVar.AI_TIMEOUT: "1000",
                EnvVar.AI_RATE_LIMIT: "10",
                EnvVar.AI_MAX_TOKENS: "10",
                EnvVar.AI_TEMPERATURE: "2",
            }
            with self.assertRaises(ConfigError) as ctx:
                load_ai_config(base_dir=base_dir, environ=env)
            self.assertIn("AI_TEMPERATURE", str(ctx.exception))

    def test_priority_env_over_dotenv_local_over_dotenv(self):
        with tempfile.TemporaryDirectory() as td:
            base_dir = Path(td)
            (base_dir / ".env").write_text("AI_MODEL_NAME=from_env\nAI_API_URL=https://a.com/v1\n", encoding="utf-8")
            (base_dir / ".env.local").write_text("AI_MODEL_NAME=from_env_local\n", encoding="utf-8")

            env = {
                EnvVar.ENVIRONMENT: "development",
                EnvVar.AI_API_KEY: "k",
                EnvVar.AI_TIMEOUT: "1000",
                EnvVar.AI_RATE_LIMIT: "10",
                EnvVar.AI_MAX_TOKENS: "10",
                EnvVar.AI_TEMPERATURE: "0.2",
                EnvVar.AI_MODEL_NAME: "from_os_env",
            }
            cfg = load_ai_config(base_dir=base_dir, environ=env)
            self.assertEqual(cfg.model_name, "from_os_env")

            env2 = dict(env)
            env2.pop(EnvVar.AI_MODEL_NAME)
            cfg2 = load_ai_config(base_dir=base_dir, environ=env2)
            self.assertEqual(cfg2.model_name, "from_env_local")

    def test_does_not_need_real_key_in_tests(self):
        with tempfile.TemporaryDirectory() as td:
            base_dir = Path(td)
            env = {
                EnvVar.ENVIRONMENT: "development",
                EnvVar.AI_API_KEY: "test_dummy_key",
                EnvVar.AI_API_URL: "https://example.com/v1",
                EnvVar.AI_MODEL_NAME: "test-model",
                EnvVar.AI_TIMEOUT: "1000",
                EnvVar.AI_RATE_LIMIT: "10",
                EnvVar.AI_MAX_TOKENS: "10",
                EnvVar.AI_TEMPERATURE: "0.2",
            }
            cfg = load_ai_config(base_dir=base_dir, environ=env)
            self.assertEqual(cfg.api_key, "test_dummy_key")

    def test_load_uses_extended_defaults_for_rate_and_tokens(self):
        with tempfile.TemporaryDirectory() as td:
            base_dir = Path(td)
            env = {
                EnvVar.ENVIRONMENT: "development",
                EnvVar.AI_API_KEY: "k",
                EnvVar.AI_API_URL: "https://example.com/v1",
                EnvVar.AI_MODEL_NAME: "m",
            }
            cfg = load_ai_config(
                base_dir=base_dir,
                environ=env,
                defaults={
                    EnvVar.AI_TIMEOUT: "60000",
                    EnvVar.AI_RATE_LIMIT: "120",
                    EnvVar.AI_MAX_TOKENS: "4096",
                    EnvVar.AI_TEMPERATURE: "0.2",
                },
            )
            self.assertEqual(cfg.rate_limit_per_min, 120)
            self.assertEqual(cfg.max_tokens, 4096)

    def test_parse_int_invalid_text(self):
        with self.assertRaises(ConfigError) as ctx:
            _parse_int("N", "abc")
        self.assertIn("integer", str(ctx.exception).lower())

    def test_parse_float_invalid_text(self):
        with self.assertRaises(ConfigError) as ctx:
            _parse_float("N", "x")
        self.assertIn("float", str(ctx.exception).lower())

    def test_parse_url_invalid_scheme(self):
        with self.assertRaises(ConfigError):
            _parse_url(EnvVar.AI_API_URL, "ftp://example.com")

    def test_parse_url_empty(self):
        with self.assertRaises(ConfigError):
            _parse_url(EnvVar.AI_API_URL, "")

    def test_invalid_prepare_reasoning_effort(self):
        with tempfile.TemporaryDirectory() as td:
            base_dir = Path(td)
            env = {
                EnvVar.ENVIRONMENT: "development",
                EnvVar.AI_API_KEY: "k",
                EnvVar.AI_API_URL: "https://example.com/v1",
                EnvVar.AI_MODEL_NAME: "m",
                EnvVar.AI_TIMEOUT: "1000",
                EnvVar.AI_RATE_LIMIT: "10",
                EnvVar.AI_MAX_TOKENS: "10",
                EnvVar.AI_TEMPERATURE: "0.2",
                EnvVar.AI_PREPARE_REASONING_EFFORT: "ultra",
            }
            with self.assertRaises(ConfigError) as ctx:
                load_ai_config(base_dir=base_dir, environ=env)
            self.assertIn("AI_PREPARE_REASONING_EFFORT", str(ctx.exception))

    def test_invalid_environment(self):
        with tempfile.TemporaryDirectory() as td:
            base_dir = Path(td)
            env = {
                EnvVar.ENVIRONMENT: "prod",
                EnvVar.AI_API_KEY: "k",
                EnvVar.AI_API_URL: "https://example.com/v1",
                EnvVar.AI_MODEL_NAME: "m",
                EnvVar.AI_TIMEOUT: "1000",
                EnvVar.AI_RATE_LIMIT: "10",
                EnvVar.AI_MAX_TOKENS: "10",
                EnvVar.AI_TEMPERATURE: "0.2",
            }
            with self.assertRaises(ConfigError) as ctx:
                load_ai_config(base_dir=base_dir, environ=env)
            self.assertIn("ENVIRONMENT", str(ctx.exception))


class GetAIConfigCacheTestCase(TestCase):
    def tearDown(self):
        reload_ai_config()

    def test_get_ai_config_returns_cached_when_auto_reload_false(self):
        reload_ai_config()
        first = get_ai_config(auto_reload=False)
        second = get_ai_config(auto_reload=False)
        self.assertIs(first, second)

    @patch("backend.ai_config._dotenv_mtimes")
    def test_get_ai_config_reload_when_mtimes_change(self, mock_mtimes):
        mock_mtimes.side_effect = [(1.0, None), (1.0, None), (99.0, None), (99.0, None)]
        reload_ai_config()
        calls_after_reload = mock_mtimes.call_count
        self.assertGreaterEqual(calls_after_reload, 1)
        cfg1 = get_ai_config(auto_reload=True)
        self.assertIsNotNone(cfg1.api_key)
        cfg2 = get_ai_config(auto_reload=True)
        self.assertIsNotNone(cfg2.api_key)
        self.assertGreater(mock_mtimes.call_count, calls_after_reload)
