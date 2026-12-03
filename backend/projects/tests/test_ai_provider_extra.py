"""Extra coverage for projects.ai_provider (endpoints, HTTP paths, streaming)."""

import json
import socket
from io import BytesIO
from unittest import TestCase
from unittest.mock import MagicMock, patch

from urllib.error import HTTPError, URLError
from urllib.request import Request

from projects.ai_provider import (
    AIProviderError,
    AIProviderResult,
    AIProviderStreamChunk,
    _endpoint_for_chat_completions,
    _endpoint_for_fim_completions,
    _endpoint_for_responses,
    _extract_fim_stream_delta,
    _extract_stream_delta,
    chat_completion,
    chat_completion_stream,
    fim_completion_stream,
    reasoning_completion,
    reasoning_completion_stream,
)


class EndpointHelpersTestCase(TestCase):
    def test_chat_endpoint_v1_suffix(self):
        self.assertEqual(
            _endpoint_for_chat_completions("https://api.example.com/v1"),
            "https://api.example.com/v1/chat/completions",
        )

    def test_chat_endpoint_already_completions(self):
        self.assertEqual(
            _endpoint_for_chat_completions("https://api.example.com/v1/chat/completions"),
            "https://api.example.com/v1/chat/completions",
        )

    def test_chat_endpoint_plain_base(self):
        self.assertEqual(
            _endpoint_for_chat_completions("https://api.example.com"),
            "https://api.example.com/chat/completions",
        )

    def test_responses_endpoint_variants(self):
        self.assertEqual(_endpoint_for_responses("https://x/v1"), "https://x/v1/responses")
        self.assertEqual(_endpoint_for_responses("https://x/v1/responses"), "https://x/v1/responses")
        self.assertEqual(
            _endpoint_for_responses("https://x/v1/chat/completions"),
            "https://x/v1/responses",
        )
        self.assertEqual(_endpoint_for_responses("https://x"), "https://x/responses")


class _MockResponse:
    def __init__(self, body: bytes):
        self._body = body

    def read(self):
        return self._body

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False


class _StreamResponse:
    def __init__(self, lines: list[bytes]):
        self._lines = lines

    def __iter__(self):
        return iter(self._lines)

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False


class ChatCompletionTestCase(TestCase):
    def _config(self):
        class C:
            api_url = "https://example.com/v1"
            api_key = "k"
            model_name = "m"
            max_tokens = 10
            temperature = 0.2
            timeout_ms = 1000

        return C()

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_chat_success_choices_message(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        mock_urlopen.return_value = _MockResponse(b'{"choices":[{"message":{"content":"  hi  "}}]}')

        result: AIProviderResult = chat_completion(system="s", user="u")
        self.assertEqual(result.text, "hi")

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_chat_success_output_text(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        mock_urlopen.return_value = _MockResponse(b'{"output_text":"out"}')

        result = chat_completion(system="s", user="u")
        self.assertEqual(result.text, "out")

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_chat_success_text_field(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        mock_urlopen.return_value = _MockResponse(b'{"text":"plain"}')

        result = chat_completion(system="s", user="u")
        self.assertEqual(result.text, "plain")

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_chat_invalid_json_returns_raw(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        mock_urlopen.return_value = _MockResponse(b"not json")

        result = chat_completion(system="s", user="u")
        self.assertEqual(result.text, "not json")

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_chat_non_string_content_falls_back_to_raw(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        mock_urlopen.return_value = _MockResponse(b'{"choices":[{"message":{"content":123}}]}')

        result = chat_completion(system="s", user="u")
        self.assertTrue(result.text)

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_chat_http_error(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        mock_urlopen.side_effect = HTTPError("u", 500, "err", hdrs=None, fp=BytesIO())

        with self.assertRaises(AIProviderError) as ctx:
            chat_completion(system="s", user="u")
        self.assertEqual(ctx.exception.code, "AI_PROVIDER_ERROR")

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_chat_url_error_timeout(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        mock_urlopen.side_effect = URLError("timeout")

        with self.assertRaises(AIProviderError) as ctx:
            chat_completion(system="s", user="u")
        self.assertEqual(ctx.exception.code, "AI_PROVIDER_TIMEOUT")

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_chat_socket_timeout(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        mock_urlopen.side_effect = socket.timeout()

        with self.assertRaises(AIProviderError) as ctx:
            chat_completion(system="s", user="u")
        self.assertEqual(ctx.exception.code, "AI_PROVIDER_TIMEOUT")

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_chat_system_exit_maps_to_timeout(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        mock_urlopen.side_effect = SystemExit(1)

        with self.assertRaises(AIProviderError) as ctx:
            chat_completion(system="s", user="u")
        self.assertEqual(ctx.exception.code, "AI_PROVIDER_TIMEOUT")


class ReasoningCompletionTestCase(TestCase):
    def _config(self):
        class C:
            api_url = "https://example.com/v1"
            api_key = "k"
            timeout_ms = 1000

        return C()

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_reasoning_http_error(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        mock_urlopen.side_effect = HTTPError("u", 500, "e", hdrs=None, fp=BytesIO())

        with self.assertRaises(AIProviderError) as ctx:
            reasoning_completion(system="s", user="u", model="m", reasoning_effort="low")
        self.assertEqual(ctx.exception.code, "AI_PROVIDER_ERROR")

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_reasoning_url_error(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        mock_urlopen.side_effect = URLError("x")

        with self.assertRaises(AIProviderError) as ctx:
            reasoning_completion(system="s", user="u", model="m", reasoning_effort="low")
        self.assertEqual(ctx.exception.code, "AI_PROVIDER_TIMEOUT")

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_reasoning_invalid_json(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        mock_urlopen.return_value = _MockResponse(b"  raw body  ")

        result = reasoning_completion(system="s", user="u", model="m", reasoning_effort="low")
        self.assertEqual(result.text, "raw body")

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_reasoning_empty_choices_falls_back(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        mock_urlopen.return_value = _MockResponse(b'{"choices":[]}')

        result = reasoning_completion(system="s", user="u", model="m", reasoning_effort="low")
        self.assertEqual(result.text, '{"choices":[]}')


class ExtractStreamDeltaTestCase(TestCase):
    def test_no_choices(self):
        self.assertEqual(_extract_stream_delta({}), ("", "content"))

    def test_choices_not_list(self):
        self.assertEqual(_extract_stream_delta({"choices": "x"}), ("", "content"))

    def test_empty_choices(self):
        self.assertEqual(_extract_stream_delta({"choices": []}), ("", "content"))

    def test_first_choice_not_dict(self):
        self.assertEqual(_extract_stream_delta({"choices": [None]}), ("", "content"))

    def test_delta_not_dict(self):
        self.assertEqual(_extract_stream_delta({"choices": [{"delta": "bad"}]}), ("", "content"))

    def test_content_string(self):
        self.assertEqual(_extract_stream_delta({"choices": [{"delta": {"content": "a"}}]}), ("a", "content"))

    def test_content_list_with_text(self):
        event = {"choices": [{"delta": {"content": [{"text": "p1"}, {"text": "p2"}]}}]}
        self.assertEqual(_extract_stream_delta(event), ("p1p2", "content"))

    def test_content_list_skips_non_dict(self):
        event = {"choices": [{"delta": {"content": [None, {"text": "x"}]}}]}
        self.assertEqual(_extract_stream_delta(event), ("x", "content"))

    def test_content_list_missing_text(self):
        event = {"choices": [{"delta": {"content": [{"x": 1}]}}]}
        self.assertEqual(_extract_stream_delta(event), ("", "content"))

    def test_reasoning_content(self):
        event = {"choices": [{"delta": {"reasoning_content": "thinking about it"}}]}
        self.assertEqual(_extract_stream_delta(event), ("thinking about it", "thinking"))

    def test_reasoning_content_priority_over_empty_content(self):
        event = {"choices": [{"delta": {"reasoning_content": "hmm", "content": ""}}]}
        self.assertEqual(_extract_stream_delta(event), ("hmm", "thinking"))


class StreamCompletionTestCase(TestCase):
    def _config(self):
        class C:
            api_url = "https://example.com/v1"
            api_key = "k"
            model_name = "m"
            max_tokens = 10
            temperature = 0.2
            timeout_ms = 1000

        return C()

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_chat_stream_yields_deltas_and_done(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        lines = [
            b"\n",
            b'data: {"choices":[{"delta":{"content":"H"}}]}\n',
            b"data: [DONE]\n",
        ]
        mock_urlopen.return_value = _StreamResponse(lines)

        chunks: list[AIProviderStreamChunk] = list(chat_completion_stream(system="s", user="u"))
        self.assertEqual([c.delta for c in chunks], ["H"])

        req: Request = mock_urlopen.call_args.args[0]
        body = json.loads(req.data.decode("utf-8"))
        self.assertTrue(body.get("stream"))
        self.assertNotIn("thinking", body)

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_reasoning_stream_includes_thinking_payload(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        mock_urlopen.return_value = _StreamResponse([b'data: {"choices":[{"delta":{"content":"x"}}]}\n'])

        list(reasoning_completion_stream(system="s", user="u", model="mm", reasoning_effort="high"))

        req: Request = mock_urlopen.call_args.args[0]
        body = json.loads(req.data.decode("utf-8"))
        self.assertEqual(body.get("thinking"), {"type": "enabled"})
        self.assertEqual(body.get("reasoning_effort"), "high")

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_stream_skips_bad_json_lines(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        mock_urlopen.return_value = _StreamResponse(
            [
                b"data: not-json\n",
                b'data: {"choices":[{"delta":{"content":"ok"}}]}\n',
            ]
        )
        chunks = list(chat_completion_stream(system="s", user="u"))
        self.assertEqual([c.delta for c in chunks], ["ok"])

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_stream_non_dict_event_yields_nothing(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        mock_urlopen.return_value = _StreamResponse([b"data: []\n"])
        self.assertEqual(list(chat_completion_stream(system="s", user="u")), [])

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_stream_http_error(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        mock_urlopen.side_effect = HTTPError("u", 500, "e", hdrs=None, fp=BytesIO())

        with self.assertRaises(AIProviderError):
            list(chat_completion_stream(system="s", user="u"))

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_stream_url_error(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        mock_urlopen.side_effect = URLError("x")

        with self.assertRaises(AIProviderError) as ctx:
            list(chat_completion_stream(system="s", user="u"))
        self.assertEqual(ctx.exception.code, "AI_PROVIDER_TIMEOUT")

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_stream_system_exit(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        mock_urlopen.side_effect = SystemExit(1)

        with self.assertRaises(AIProviderError) as ctx:
            list(chat_completion_stream(system="s", user="u"))
        self.assertEqual(ctx.exception.code, "AI_PROVIDER_TIMEOUT")

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_stream_event_not_dict_branch(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        mock_urlopen.return_value = _StreamResponse([b"data: null\n"])
        self.assertEqual(list(chat_completion_stream(system="s", user="u")), [])


class FimEndpointHelpersTestCase(TestCase):
    """`_endpoint_for_fim_completions` must route to `/beta/completions` for all reasonable
    `AI_API_URL` shapes. If this fails, FIM would fall back to the wrong URL and the
    provider would return 404 silently."""

    def test_v1_swap(self):
        self.assertEqual(
            _endpoint_for_fim_completions("https://api.deepseek.com/v1"),
            "https://api.deepseek.com/beta/completions",
        )

    def test_chat_completions_swap(self):
        self.assertEqual(
            _endpoint_for_fim_completions("https://api.deepseek.com/v1/chat/completions"),
            "https://api.deepseek.com/beta/completions",
        )

    def test_already_beta(self):
        self.assertEqual(
            _endpoint_for_fim_completions("https://api.deepseek.com/beta"),
            "https://api.deepseek.com/beta/completions",
        )

    def test_already_completions(self):
        self.assertEqual(
            _endpoint_for_fim_completions("https://api.deepseek.com/beta/completions"),
            "https://api.deepseek.com/beta/completions",
        )

    def test_plain_host(self):
        self.assertEqual(
            _endpoint_for_fim_completions("https://api.example.com"),
            "https://api.example.com/beta/completions",
        )


class FimStreamDeltaTestCase(TestCase):
    """The `/completions` endpoint uses `choices[0].text` (not `delta.content`)."""

    def test_text_field(self):
        self.assertEqual(_extract_fim_stream_delta({"choices": [{"text": "hola"}]}), "hola")

    def test_falls_back_to_delta_content(self):
        # Some providers return the delta with chat shape even on /completions.
        ev = {"choices": [{"delta": {"content": "x"}}]}
        self.assertEqual(_extract_fim_stream_delta(ev), "x")

    def test_no_choices(self):
        self.assertEqual(_extract_fim_stream_delta({}), "")

    def test_empty_choices(self):
        self.assertEqual(_extract_fim_stream_delta({"choices": []}), "")


class FimStreamTestCase(TestCase):
    def _config(self):
        class C:
            api_url = "https://example.com/v1"
            api_key = "k"
            model_name = "m"
            max_tokens = 100
            temperature = 0.2
            timeout_ms = 1000

        return C()

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_fim_stream_yields_deltas_and_uses_completions_endpoint(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        mock_urlopen.return_value = _StreamResponse(
            [
                b'data: {"choices":[{"text":"Hola"}]}\n',
                b'data: {"choices":[{"text":" mundo"}]}\n',
                b"data: [DONE]\n",
            ]
        )

        chunks = list(fim_completion_stream(prefix="pre", suffix="suf"))
        self.assertEqual([c.delta for c in chunks], ["Hola", " mundo"])

        req: Request = mock_urlopen.call_args.args[0]
        # Must hit the FIM endpoint, not chat.
        self.assertEqual(req.full_url, "https://example.com/beta/completions")
        body = json.loads(req.data.decode("utf-8"))
        # /completions payload: prompt + suffix, NOT `messages`.
        self.assertEqual(body.get("prompt"), "pre")
        self.assertEqual(body.get("suffix"), "suf")
        self.assertNotIn("messages", body)
        self.assertTrue(body.get("stream"))

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_fim_caps_max_tokens_at_4096(self, mock_urlopen, mock_cfg):
        cfg = self._config()
        cfg.max_tokens = 100_000  # Even if caller asks for a huge cap, FIM Beta caps at 4096.
        mock_cfg.return_value = cfg
        mock_urlopen.return_value = _StreamResponse([b"data: [DONE]\n"])

        list(fim_completion_stream(prefix="p", suffix="s"))
        req: Request = mock_urlopen.call_args.args[0]
        body = json.loads(req.data.decode("utf-8"))
        self.assertEqual(body.get("max_tokens"), 4096)

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_fim_404_raises_fim_unavailable(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        mock_urlopen.side_effect = HTTPError("u", 404, "Not Found", hdrs=None, fp=BytesIO())

        with self.assertRaises(AIProviderError) as ctx:
            list(fim_completion_stream(prefix="p", suffix="s"))
        # A code other than the generic one lets the caller fall back silently to chat.
        self.assertEqual(ctx.exception.code, "AI_FIM_UNAVAILABLE")

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_fim_500_raises_generic_provider_error(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        mock_urlopen.side_effect = HTTPError("u", 500, "Boom", hdrs=None, fp=BytesIO())

        with self.assertRaises(AIProviderError) as ctx:
            list(fim_completion_stream(prefix="p", suffix="s"))
        self.assertEqual(ctx.exception.code, "AI_PROVIDER_ERROR")

    @patch("projects.ai_provider.get_ai_config")
    @patch("projects.ai_provider.urlopen")
    def test_fim_timeout_branches(self, mock_urlopen, mock_cfg):
        mock_cfg.return_value = self._config()
        for exc in (URLError("x"), socket.timeout(), TimeoutError(), SystemExit(1)):
            mock_urlopen.side_effect = exc
            with self.assertRaises(AIProviderError) as ctx:
                list(fim_completion_stream(prefix="p", suffix="s"))
            self.assertEqual(ctx.exception.code, "AI_PROVIDER_TIMEOUT")
