import base64
import hashlib
import io
import secrets

import pyotp
import qrcode
from django.contrib.auth.hashers import check_password, make_password
from django.utils import timezone


def generate_totp_secret() -> str:
    return pyotp.random_base32()


def build_provisioning_uri(*, secret: str, email: str, issuer: str = "Wordy") -> str:
    return pyotp.TOTP(secret).provisioning_uri(name=email, issuer_name=issuer)


def verify_totp(*, secret: str, code: str, valid_window: int = 1) -> bool:
    code = code.replace(" ", "").replace("-", "").strip()
    return pyotp.TOTP(secret).verify(code, valid_window=valid_window)


def build_qr_data_url(uri: str) -> str:
    img = qrcode.make(uri)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    encoded = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{encoded}"


def sha256_hex(plain: str) -> str:
    return hashlib.sha256(plain.encode()).hexdigest()


def generate_backup_codes(user, count: int = 8) -> list[str]:
    from .models import UserBackupCode

    user.backup_codes.all().delete()
    plain_codes: list[str] = []
    for _ in range(count):
        raw = secrets.token_hex(4)
        plain = f"{raw[:4]}-{raw[4:]}"
        plain_codes.append(plain)
        UserBackupCode.objects.create(user=user, code_hash=make_password(plain))
    return plain_codes


def consume_backup_code(user, plain: str) -> bool:
    """
    Accepts code with or without dash (e.g. 'ab12-cd34' or 'ab12cd34').
    Codes are stored hashed as 'xxxx-xxxx'. We try both forms.
    """
    stripped = plain.strip().lower()
    # Reconstruct dashed form if user omitted it
    no_dash = stripped.replace("-", "").replace(" ", "")
    candidates = {stripped}
    if len(no_dash) == 8:
        candidates.add(f"{no_dash[:4]}-{no_dash[4:]}")

    for row in user.backup_codes.filter(used_at__isnull=True):
        for candidate in candidates:
            if check_password(candidate, row.code_hash):
                row.used_at = timezone.now()
                row.save(update_fields=["used_at"])
                return True
    return False


def count_remaining_backup_codes(user) -> int:
    return user.backup_codes.filter(used_at__isnull=True).count()
