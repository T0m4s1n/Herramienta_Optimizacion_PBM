import json
from dataclasses import dataclass
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


@dataclass
class SocialIdentity:
    email: str
    name: str
    avatar_url: str | None = None
    """Login de GitHub (@usuario); solo aplica cuando el proveedor es GitHub."""
    github_login: str | None = None


def _fetch_json(url: str, *, headers: dict[str, str] | None = None, timeout: int = 10):
    request = Request(url, headers=headers or {})
    with urlopen(request, timeout=timeout) as response:
        body = response.read().decode("utf-8")
    return json.loads(body)


def _post_form(url: str, form: dict[str, str], *, extra_headers: dict[str, str] | None = None, timeout: int = 15) -> dict:
    body = urlencode(form).encode("utf-8")
    headers = {"Content-Type": "application/x-www-form-urlencoded"}
    if extra_headers:
        headers.update(extra_headers)
    request = Request(url, data=body, headers=headers, method="POST")
    try:
        with urlopen(request, timeout=timeout) as response:
            raw = response.read().decode("utf-8")
    except HTTPError as err:
        try:
            raw = err.read().decode("utf-8")
        except Exception:
            raw = ""
        if not raw.strip():
            raise ValueError(f"HTTP {err.code} from provider") from err
    if not raw.strip():
        return {}
    try:
        return json.loads(raw)
    except json.JSONDecodeError as exc:
        raise ValueError("Invalid JSON from provider") from exc


def exchange_google_authorization_code(
    code: str,
    redirect_uri: str,
    client_id: str,
    client_secret: str,
) -> str:
    data = _post_form(
        "https://oauth2.googleapis.com/token",
        {
            "code": code,
            "client_id": client_id,
            "client_secret": client_secret,
            "redirect_uri": redirect_uri,
            "grant_type": "authorization_code",
        },
    )
    if data.get("error"):
        raise ValueError(str(data.get("error_description") or data.get("error")))
    id_token = data.get("id_token")
    if not id_token:
        raise ValueError("Google token response missing id_token")
    return str(id_token)


def exchange_github_access_token(
    code: str,
    redirect_uri: str,
    client_id: str,
    client_secret: str,
) -> str:
    data = _post_form(
        "https://github.com/login/oauth/access_token",
        {
            "client_id": client_id,
            "client_secret": client_secret,
            "code": code,
            "redirect_uri": redirect_uri,
        },
        extra_headers={"Accept": "application/json"},
    )
    if data.get("error"):
        raise ValueError(str(data.get("error_description") or data.get("error")))
    token = data.get("access_token")
    if not token:
        raise ValueError("GitHub token response missing access_token")
    return str(token)


def verify_google_id_token(id_token: str, expected_client_id: str) -> SocialIdentity:
    query = urlencode({"id_token": id_token})
    data = _fetch_json(f"https://oauth2.googleapis.com/tokeninfo?{query}")

    aud = str(data.get("aud", ""))
    if not aud or aud != expected_client_id:
        raise ValueError("Google token audience mismatch")

    email = str(data.get("email", "")).strip().lower()
    email_verified = str(data.get("email_verified", "")).lower() in ("true", "1")
    if not email or not email_verified:
        raise ValueError("Google account email is missing or unverified")

    name = str(data.get("name", "")).strip() or email.split("@")[0]
    picture = str(data.get("picture", "")).strip() or None
    return SocialIdentity(email=email, name=name, avatar_url=picture)


def fetch_github_identity(access_token: str) -> SocialIdentity:
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Accept": "application/vnd.github+json",
        "User-Agent": "word2-backend",
    }

    profile = _fetch_json("https://api.github.com/user", headers=headers)
    emails = _fetch_json("https://api.github.com/user/emails", headers=headers)

    verified_primary = None
    for item in emails if isinstance(emails, list) else []:
        if isinstance(item, dict) and item.get("verified") and item.get("primary"):
            verified_primary = item
            break

    if verified_primary is None:
        for item in emails if isinstance(emails, list) else []:
            if isinstance(item, dict) and item.get("verified"):
                verified_primary = item
                break

    email = str((verified_primary or {}).get("email", "")).strip().lower()
    if not email:
        raise ValueError("GitHub account has no verified email")

    name = str(profile.get("name", "")).strip() or str(profile.get("login", "")).strip() or email.split("@")[0]
    avatar_url = str(profile.get("avatar_url", "")).strip() or None
    gh_login = str(profile.get("login", "")).strip() or None
    return SocialIdentity(email=email, name=name, avatar_url=avatar_url, github_login=gh_login)


def is_network_error(err: Exception) -> bool:
    # HTTPError is a URLError subclass but means the server responded (4xx/5xx);
    # map those to auth/app errors, not "provider unavailable".
    if isinstance(err, HTTPError):
        return False
    return isinstance(err, (URLError, TimeoutError))
