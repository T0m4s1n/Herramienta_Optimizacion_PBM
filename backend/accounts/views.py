import secrets
import logging
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import AccountLinkToken, PasswordResetToken, Preferences, Session, TwoFactorPendingChallenge, User
from .serializers import (
    ChangePasswordSerializer,
    DeleteAccountRequestSerializer,
    DeleteAccountResponseSerializer,
    LoginRequires2FASerializer,
    LoginResponseSerializer,
    LoginSerializer,
    MeResponseSerializer,
    OkResponseSerializer,
    AccountLinkCompleteSerializer,
    OAuthExchangeSerializer,
    OAuthLinkInitiateSerializer,
    OAuthLinkProviderSerializer,
    PreferencesSerializer,
    ProfileUpdateSerializer,
    RegisterResponseSerializer,
    RegisterSerializer,
    ResetConsumeSerializer,
    ResetRequestResponseSerializer,
    ResetRequestSerializer,
    ResetValidateResponseSerializer,
    SocialLoginSerializer,
    TwoFactorConfirmResponseSerializer,
    TwoFactorConfirmSerializer,
    TwoFactorDisableSerializer,
    TwoFactorEnrollResponseSerializer,
    TwoFactorRecoverResponseSerializer,
    TwoFactorRecoverSerializer,
    TwoFactorVerifySerializer,
    UserPublicSerializer,
)
from .totp import (
    build_provisioning_uri,
    build_qr_data_url,
    consume_backup_code,
    count_remaining_backup_codes,
    generate_backup_codes,
    generate_totp_secret,
    sha256_hex,
    verify_totp,
)
from .social_auth import (
    SocialIdentity,
    exchange_github_access_token,
    exchange_google_authorization_code,
    fetch_github_identity,
    is_network_error,
    verify_google_id_token,
)

logger = logging.getLogger(__name__)


def error_response(code: str, message: str, http_status: int):
    return Response({"error": {"code": code, "message": message}}, status=http_status)


def error_response_detail(code: str, message: str, http_status: int, **details):
    payload: dict[str, object] = {"code": code, "message": message}
    for key, val in details.items():
        if val is not None:
            payload[key] = val
    return Response({"error": payload}, status=http_status)


def _oauth_identity_from_authorization_code(*, provider: str, code: str, redirect_uri: str) -> SocialIdentity:
    if provider == "google":
        client_id = (getattr(settings, "GOOGLE_OAUTH_CLIENT_ID", "") or "").strip()
        client_secret = (getattr(settings, "GOOGLE_OAUTH_CLIENT_SECRET", "") or "").strip()
        id_token = exchange_google_authorization_code(code, redirect_uri, client_id, client_secret)
        return verify_google_id_token(id_token, expected_client_id=client_id)
    client_id = (getattr(settings, "GITHUB_OAUTH_CLIENT_ID", "") or "").strip()
    client_secret = (getattr(settings, "GITHUB_OAUTH_CLIENT_SECRET", "") or "").strip()
    access_token = exchange_github_access_token(code, redirect_uri, client_id, client_secret)
    return fetch_github_identity(access_token)


def new_session(user: User, two_factor_verified: bool = False) -> str:
    token = secrets.token_urlsafe(32)
    expires_at = timezone.now() + timedelta(minutes=15)
    Session.objects.create(token=token, user=user, expires_at=expires_at, two_factor_verified=two_factor_verified)
    return token


def _create_pending_2fa(user: User) -> dict:
    pending_plain = secrets.token_urlsafe(32)
    expires_at = timezone.now() + timedelta(minutes=5)
    TwoFactorPendingChallenge.cleanup_expired(user)
    TwoFactorPendingChallenge.objects.create(
        user=user,
        token_hash=sha256_hex(pending_plain),
        expires_at=expires_at,
    )
    return {
        "requires_2fa": True,
        "pendingToken": pending_plain,
        "expiresAt": int(expires_at.timestamp() * 1000),
    }


def _finalize_login(user: User) -> Response:
    """Shared login finalizer used by password login, OAuth, and account-link flows."""
    if user.totp_enabled:
        return Response(_create_pending_2fa(user), status=status.HTTP_200_OK)
    token = new_session(user, two_factor_verified=True)
    return Response({"user": UserPublicSerializer(user).data, "token": token}, status=status.HTTP_200_OK)


def _apply_social_identity_to_user(user: User, identity: SocialIdentity, provider: str) -> bool:
    """Marca proveedor vinculado y rellena perfil sin pisar datos al fusionar el segundo OAuth."""
    updated = False
    if identity.avatar_url and not (user.avatar_url or "").strip():
        user.avatar_url = identity.avatar_url
        updated = True
    if identity.name and not (user.name or "").strip():
        user.name = identity.name
        updated = True
    if provider == "google" and not user.google_linked:
        user.google_linked = True
        updated = True
    if provider == "github" and not user.github_linked:
        user.github_linked = True
        updated = True
    if provider == "github" and identity.github_login and user.github_login != identity.github_login:
        user.github_login = identity.github_login
        updated = True
    if updated:
        user.save()
    return updated


def _social_login_from_identity(identity: SocialIdentity, provider: str):
    with transaction.atomic():
        user = User.objects.filter(email=identity.email).first()
        if user is None:
            user = User.objects.create_user(
                email=identity.email,
                password=None,
                name=identity.name,
                avatar_url=identity.avatar_url,
                auth_origin=provider,
                google_linked=provider == "google",
                github_linked=provider == "github",
                github_login=identity.github_login if provider == "github" else None,
            )
            Preferences.objects.get_or_create(user=user)
        else:
            _apply_social_identity_to_user(user, identity, provider)

    return _finalize_login(user)


class RegisterView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        operation_id="auth_register",
        request=RegisterSerializer,
        responses={201: RegisterResponseSerializer},
    )
    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        if not serializer.is_valid():
            return error_response("VALIDATION_ERROR", "Invalid payload", status.HTTP_400_BAD_REQUEST)

        email = serializer.validated_data["email"].lower()
        name = serializer.validated_data["name"]
        password = serializer.validated_data["password"]

        if User.objects.filter(email=email).exists():
            return error_response("EMAIL_TAKEN", "Email already registered", status.HTTP_409_CONFLICT)

        with transaction.atomic():
            user = User.objects.create_user(email=email, password=password, name=name)
            Preferences.objects.get_or_create(user=user)
            token = new_session(user=user, two_factor_verified=True)

        return Response({"user": UserPublicSerializer(user).data, "token": token}, status=status.HTTP_201_CREATED)


class LoginView(APIView):
    permission_classes = [AllowAny]
    throttle_scope = "auth_login"

    @extend_schema(
        operation_id="auth_login",
        request=LoginSerializer,
        responses={200: LoginResponseSerializer},
    )
    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        if not serializer.is_valid():
            return error_response("VALIDATION_ERROR", "Invalid payload", status.HTTP_400_BAD_REQUEST)

        email = serializer.validated_data["email"].lower()
        password = serializer.validated_data["password"]

        try:
            user = User.objects.get(email=email)
        except User.DoesNotExist:
            return error_response("INVALID_CREDENTIALS", "Invalid credentials", status.HTTP_401_UNAUTHORIZED)

        if not user.has_usable_password():
            providers: list[str] = []
            if user.google_linked:
                providers.append("google")
            if user.github_linked:
                providers.append("github")
            if providers:
                return error_response_detail(
                    "ACCOUNT_EXISTS_WITH_OAUTH",
                    "This email is registered with Google or GitHub. Verify with your provider to add a password.",
                    status.HTTP_409_CONFLICT,
                    providers=providers,
                )

        if not user.check_password(password):
            return error_response("INVALID_CREDENTIALS", "Invalid credentials", status.HTTP_401_UNAUTHORIZED)

        return _finalize_login(user)


class SocialLoginView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        operation_id="auth_social_login",
        request=SocialLoginSerializer,
        responses={200: LoginResponseSerializer},
    )
    def post(self, request):
        serializer = SocialLoginSerializer(data=request.data)
        if not serializer.is_valid():
            return error_response("VALIDATION_ERROR", "Invalid payload", status.HTTP_400_BAD_REQUEST)

        provider = serializer.validated_data["provider"]
        try:
            if provider == "google":
                expected_client_id = (getattr(settings, "GOOGLE_OAUTH_CLIENT_ID", "") or "").strip()
                if not expected_client_id:
                    return error_response(
                        "PROVIDER_NOT_ENABLED",
                        "Google login is not configured on the server",
                        status.HTTP_503_SERVICE_UNAVAILABLE,
                    )
                identity = verify_google_id_token(
                    serializer.validated_data["idToken"],
                    expected_client_id=expected_client_id,
                )
            else:
                identity = fetch_github_identity(serializer.validated_data["accessToken"])
        except ValueError:
            return error_response("SOCIAL_AUTH_FAILED", "Invalid social login token", status.HTTP_401_UNAUTHORIZED)
        except Exception as err:
            logger.exception("OAuth exchange failed for provider=%s", provider)
            if is_network_error(err):
                return error_response(
                    "SOCIAL_PROVIDER_UNAVAILABLE",
                    "Social provider is temporarily unavailable",
                    status.HTTP_503_SERVICE_UNAVAILABLE,
                )
            return error_response("SOCIAL_AUTH_FAILED", "Social login failed", status.HTTP_401_UNAUTHORIZED)

        return _social_login_from_identity(identity, provider=provider)


class OAuthExchangeView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        operation_id="auth_oauth_exchange",
        request=OAuthExchangeSerializer,
        responses={200: LoginResponseSerializer},
    )
    def post(self, request):
        serializer = OAuthExchangeSerializer(data=request.data)
        if not serializer.is_valid():
            return error_response("VALIDATION_ERROR", "Invalid payload", status.HTTP_400_BAD_REQUEST)

        redirect_uri = str(serializer.validated_data["redirectUri"]).strip()
        allowed = getattr(settings, "OAUTH_REDIRECT_URIS", []) or []
        if redirect_uri not in allowed:
            return error_response("INVALID_REDIRECT", "Redirect URI is not allowed", status.HTTP_400_BAD_REQUEST)

        provider = serializer.validated_data["provider"]
        code = serializer.validated_data["code"]

        try:
            if provider == "google":
                client_id = (getattr(settings, "GOOGLE_OAUTH_CLIENT_ID", "") or "").strip()
                client_secret = (getattr(settings, "GOOGLE_OAUTH_CLIENT_SECRET", "") or "").strip()
                if not client_id or not client_secret:
                    return error_response(
                        "PROVIDER_NOT_ENABLED",
                        "Google OAuth is not fully configured on the server",
                        status.HTTP_503_SERVICE_UNAVAILABLE,
                    )
            else:
                client_id = (getattr(settings, "GITHUB_OAUTH_CLIENT_ID", "") or "").strip()
                client_secret = (getattr(settings, "GITHUB_OAUTH_CLIENT_SECRET", "") or "").strip()
                if not client_id or not client_secret:
                    return error_response(
                        "PROVIDER_NOT_ENABLED",
                        "GitHub OAuth is not fully configured on the server",
                        status.HTTP_503_SERVICE_UNAVAILABLE,
                    )
            identity = _oauth_identity_from_authorization_code(provider=provider, code=code, redirect_uri=redirect_uri)
        except ValueError:
            return error_response("SOCIAL_AUTH_FAILED", "OAuth code exchange failed", status.HTTP_401_UNAUTHORIZED)
        except Exception as err:
            logger.exception("OAuth exchange failed for provider=%s", provider)
            if is_network_error(err):
                return error_response(
                    "SOCIAL_PROVIDER_UNAVAILABLE",
                    "Social provider is temporarily unavailable",
                    status.HTTP_503_SERVICE_UNAVAILABLE,
                )
            detail = f"OAuth login failed: {err}" if settings.DEBUG else "OAuth login failed"
            return error_response("SOCIAL_AUTH_FAILED", detail, status.HTTP_401_UNAUTHORIZED)

        return _social_login_from_identity(identity, provider=provider)


class OAuthLinkProviderView(APIView):
    """Vincula Google o GitHub a la sesión actual (mismo correo); no inicia sesión como otro usuario."""

    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="account_oauth_link_provider",
        request=OAuthLinkProviderSerializer,
        responses={200: MeResponseSerializer},
    )
    def post(self, request):
        serializer = OAuthLinkProviderSerializer(data=request.data)
        if not serializer.is_valid():
            return error_response("VALIDATION_ERROR", "Invalid payload", status.HTTP_400_BAD_REQUEST)

        redirect_uri = str(serializer.validated_data["redirectUri"]).strip()
        allowed = getattr(settings, "OAUTH_REDIRECT_URIS", []) or []
        if redirect_uri not in allowed:
            return error_response("INVALID_REDIRECT", "Redirect URI is not allowed", status.HTTP_400_BAD_REQUEST)

        provider = serializer.validated_data["provider"]
        code = serializer.validated_data["code"]
        user: User = request.user

        try:
            identity = _oauth_identity_from_authorization_code(
                provider=provider, code=code, redirect_uri=redirect_uri
            )
        except ValueError:
            return error_response("SOCIAL_AUTH_FAILED", "OAuth code exchange failed", status.HTTP_401_UNAUTHORIZED)
        except Exception as err:
            logger.exception("OAuth link provider failed for provider=%s", provider)
            if is_network_error(err):
                return error_response(
                    "SOCIAL_PROVIDER_UNAVAILABLE",
                    "Social provider is temporarily unavailable",
                    status.HTTP_503_SERVICE_UNAVAILABLE,
                )
            detail = f"OAuth link failed: {err}" if settings.DEBUG else "OAuth link failed"
            return error_response("SOCIAL_AUTH_FAILED", detail, status.HTTP_401_UNAUTHORIZED)

        identity_email = identity.email.lower().strip()
        if identity_email != user.email.lower():
            return error_response_detail(
                "OAUTH_EMAIL_MISMATCH",
                "OAuth account email does not match your Wordy account email.",
                status.HTTP_400_BAD_REQUEST,
                oauthEmail=identity_email,
                expectedEmail=user.email,
            )

        other = User.objects.filter(email=identity_email).exclude(pk=user.pk).first()
        if other is not None:
            return error_response(
                "EMAIL_TAKEN",
                "This OAuth email is already linked to another account",
                status.HTTP_409_CONFLICT,
            )

        with transaction.atomic():
            locked = User.objects.select_for_update().get(pk=user.pk)
            _apply_social_identity_to_user(locked, identity, provider)
            locked.refresh_from_db()

        return Response({"user": UserPublicSerializer(locked).data}, status=status.HTTP_200_OK)


class OAuthLinkInitiateView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        operation_id="auth_oauth_link_initiate",
        request=OAuthLinkInitiateSerializer,
    )
    def post(self, request):
        serializer = OAuthLinkInitiateSerializer(data=request.data)
        if not serializer.is_valid():
            return error_response("VALIDATION_ERROR", "Invalid payload", status.HTTP_400_BAD_REQUEST)

        redirect_uri = str(serializer.validated_data["redirectUri"]).strip()
        allowed = getattr(settings, "OAUTH_REDIRECT_URIS", []) or []
        if redirect_uri not in allowed:
            return error_response("INVALID_REDIRECT", "Redirect URI is not allowed", status.HTTP_400_BAD_REQUEST)

        email = serializer.validated_data["email"].lower().strip()
        provider = serializer.validated_data["provider"]
        code = serializer.validated_data["code"]

        try:
            if provider == "google":
                client_id_chk = (getattr(settings, "GOOGLE_OAUTH_CLIENT_ID", "") or "").strip()
                client_secret_chk = (getattr(settings, "GOOGLE_OAUTH_CLIENT_SECRET", "") or "").strip()
                if not client_id_chk or not client_secret_chk:
                    return error_response(
                        "PROVIDER_NOT_ENABLED",
                        "Google OAuth is not fully configured on the server",
                        status.HTTP_503_SERVICE_UNAVAILABLE,
                    )
            else:
                client_id_chk = (getattr(settings, "GITHUB_OAUTH_CLIENT_ID", "") or "").strip()
                client_secret_chk = (getattr(settings, "GITHUB_OAUTH_CLIENT_SECRET", "") or "").strip()
                if not client_id_chk or not client_secret_chk:
                    return error_response(
                        "PROVIDER_NOT_ENABLED",
                        "GitHub OAuth is not fully configured on the server",
                        status.HTTP_503_SERVICE_UNAVAILABLE,
                    )

            identity = _oauth_identity_from_authorization_code(
                provider=provider, code=code, redirect_uri=redirect_uri
            )
        except ValueError:
            return error_response("SOCIAL_AUTH_FAILED", "OAuth code exchange failed", status.HTTP_401_UNAUTHORIZED)
        except Exception as err:
            logger.exception("OAuth link initiate failed for provider=%s", provider)
            if is_network_error(err):
                return error_response(
                    "SOCIAL_PROVIDER_UNAVAILABLE",
                    "Social provider is temporarily unavailable",
                    status.HTTP_503_SERVICE_UNAVAILABLE,
                )
            detail = f"OAuth login failed: {err}" if settings.DEBUG else "OAuth login failed"
            return error_response("SOCIAL_AUTH_FAILED", detail, status.HTTP_401_UNAUTHORIZED)

        if identity.email != email:
            return error_response_detail(
                "OAUTH_EMAIL_MISMATCH",
                "OAuth account email does not match.",
                status.HTTP_400_BAD_REQUEST,
                oauthEmail=identity.email,
                expectedEmail=email,
            )

        user = User.objects.filter(email=email).first()
        if user is None:
            return error_response("USER_NOT_FOUND", "No account exists for this email", status.HTTP_404_NOT_FOUND)

        if provider == "google" and not user.google_linked:
            return error_response("OAUTH_PROVIDER_NOT_LINKED", "Google is not linked to this account", status.HTTP_400_BAD_REQUEST)
        if provider == "github" and not user.github_linked:
            return error_response("OAUTH_PROVIDER_NOT_LINKED", "GitHub is not linked to this account", status.HTTP_400_BAD_REQUEST)

        if user.has_usable_password():
            return error_response("METHOD_ALREADY_EXISTS", "A password is already set for this account", status.HTTP_409_CONFLICT)

        link_token_plain = secrets.token_urlsafe(32)
        expires_at = timezone.now() + timedelta(minutes=15)
        AccountLinkToken.objects.create(
            token=link_token_plain,
            user=user,
            email=user.email,
            expires_at=expires_at,
        )
        return Response({"linkToken": link_token_plain}, status=status.HTTP_200_OK)


class AccountLinkCompleteView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        operation_id="auth_account_link_complete",
        request=AccountLinkCompleteSerializer,
        responses={200: LoginResponseSerializer},
    )
    def post(self, request):
        serializer = AccountLinkCompleteSerializer(data=request.data)
        if not serializer.is_valid():
            return error_response("VALIDATION_ERROR", "Invalid payload", status.HTTP_400_BAD_REQUEST)

        link_token_plain = str(serializer.validated_data["linkToken"]).strip()
        new_password = serializer.validated_data["newPassword"]

        link_row = AccountLinkToken.objects.select_related("user").filter(token=link_token_plain).first()
        if link_row is None:
            return error_response(
                "INVALID_OR_EXPIRED_LINK_TOKEN",
                "This link is invalid or has already been used",
                status.HTTP_410_GONE,
            )

        if link_row.used_at is not None:
            return error_response(
                "INVALID_OR_EXPIRED_LINK_TOKEN",
                "This link has already been used",
                status.HTTP_410_GONE,
            )

        now = timezone.now()
        if link_row.expires_at <= now:
            return error_response(
                "INVALID_OR_EXPIRED_LINK_TOKEN",
                "This link has expired",
                status.HTTP_410_GONE,
            )

        with transaction.atomic():
            locked_link = (
                AccountLinkToken.objects.select_for_update()
                .select_related("user")
                .filter(pk=link_row.pk, token=link_token_plain, used_at__isnull=True)
                .first()
            )
            if locked_link is None or locked_link.expires_at <= now:
                return error_response(
                    "INVALID_OR_EXPIRED_LINK_TOKEN",
                    "This link is invalid or has expired",
                    status.HTTP_410_GONE,
                )

            locked_user = User.objects.select_for_update().get(pk=locked_link.user_id)
            if locked_user.email != locked_link.email.lower():
                locked_link.used_at = now
                locked_link.save(update_fields=["used_at"])
                return error_response(
                    "INVALID_OR_EXPIRED_LINK_TOKEN",
                    "This link no longer applies to your account",
                    status.HTTP_410_GONE,
                )

            if locked_user.has_usable_password():
                locked_link.used_at = now
                locked_link.save(update_fields=["used_at"])
                return error_response(
                    "METHOD_ALREADY_EXISTS",
                    "A password is already set for this account",
                    status.HTTP_409_CONFLICT,
                )

            locked_user.set_password(new_password)
            locked_user.save(update_fields=["password"])
            locked_link.used_at = now
            locked_link.save(update_fields=["used_at"])

        locked_user.refresh_from_db()
        return _finalize_login(locked_user)


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="auth_me",
        responses={200: MeResponseSerializer},
    )
    def get(self, request):
        return Response({"user": UserPublicSerializer(request.user).data}, status=status.HTTP_200_OK)


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="auth_logout",
        responses={200: OkResponseSerializer},
    )
    def post(self, request):
        if request.auth:
            request.auth.delete()
        return Response({"ok": True}, status=status.HTTP_200_OK)


class ProfileView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="account_profile_update",
        request=ProfileUpdateSerializer,
        responses={200: MeResponseSerializer},
    )
    def patch(self, request):
        user: User = request.user

        email = request.data.get("email", None)
        name = request.data.get("name", None)
        phone = request.data.get("phone", None)
        organization = request.data.get("organization", None)
        avatar_url = request.data.get("avatarUrl", None)

        new_email = None
        if email is not None:
            new_email = str(email).lower()
            if new_email != user.email and user.auth_origin != User.AuthOrigin.LOCAL:
                return error_response(
                    "EMAIL_LOCKED",
                    "Email cannot be changed for social-login accounts",
                    status.HTTP_403_FORBIDDEN,
                )
            if new_email != user.email and User.objects.filter(email=new_email).exists():
                return error_response("EMAIL_TAKEN", "Email already registered", status.HTTP_409_CONFLICT)

        with transaction.atomic():
            previous_email = user.email
            if new_email is not None:
                user.email = new_email
            if name is not None:
                user.name = name
            if phone is not None:
                user.phone = phone
            if organization is not None:
                user.organization = organization
            if avatar_url is not None:
                user.avatar_url = avatar_url
            user.save()

            if new_email is not None and new_email != previous_email:
                from projects.models import Project

                Project.objects.filter(owner=user).update(owner_email=new_email)

        return Response({"user": UserPublicSerializer(user).data}, status=status.HTTP_200_OK)


class ChangePasswordView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="account_password_change",
        request=ChangePasswordSerializer,
        responses={200: OkResponseSerializer},
    )
    def post(self, request):
        user: User = request.user
        current_password = request.data.get("currentPassword")
        new_password = request.data.get("newPassword")

        if not current_password or not new_password:
            return error_response("VALIDATION_ERROR", "Invalid payload", status.HTTP_400_BAD_REQUEST)

        if current_password == new_password:
            return error_response("SAME_PASSWORD", "New password must be different", status.HTTP_400_BAD_REQUEST)

        if not user.check_password(current_password):
            return error_response("BAD_CURRENT", "Current password is incorrect", status.HTTP_401_UNAUTHORIZED)

        user.set_password(new_password)
        user.save()
        return Response({"ok": True}, status=status.HTTP_200_OK)


class ResetRequestView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        operation_id="auth_password_reset_request",
        request=ResetRequestSerializer,
        responses={200: ResetRequestResponseSerializer},
    )
    def post(self, request):
        email = request.data.get("email")
        if not email:
            return error_response("VALIDATION_ERROR", "Invalid payload", status.HTTP_400_BAD_REQUEST)

        email = str(email).lower()

        try:
            user = User.objects.get(email=email)
        except User.DoesNotExist:
            return Response({"ok": True}, status=status.HTTP_200_OK)

        token = secrets.token_urlsafe(32)
        expires_at = timezone.now() + timedelta(minutes=60)
        PasswordResetToken.objects.create(
            token=token,
            user=user,
            email=email,
            expires_at=expires_at,
        )

        return Response(
            {"ok": True, "token": token, "expiresAt": int(expires_at.timestamp() * 1000)},
            status=status.HTTP_200_OK,
        )


class ResetValidateView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        operation_id="auth_password_reset_validate",
        parameters=[OpenApiParameter(name="token", required=True, type=str, location=OpenApiParameter.QUERY)],
        responses={200: ResetValidateResponseSerializer},
    )
    def get(self, request):
        token = request.query_params.get("token")
        if not token:
            return error_response("INVALID", "Missing token", status.HTTP_400_BAD_REQUEST)

        try:
            reset = PasswordResetToken.objects.select_related("user").get(token=token)
        except PasswordResetToken.DoesNotExist:
            return error_response("INVALID", "Invalid token", status.HTTP_400_BAD_REQUEST)

        if reset.expires_at <= timezone.now():
            return error_response("EXPIRED", "Token expired", status.HTTP_410_GONE)

        return Response({"ok": True, "email": reset.email}, status=status.HTTP_200_OK)


class ResetConsumeView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(
        operation_id="auth_password_reset_consume",
        request=ResetConsumeSerializer,
        responses={200: OkResponseSerializer},
    )
    def post(self, request):
        token = request.data.get("token")
        new_password = request.data.get("newPassword")
        if not token or not new_password:
            return error_response("VALIDATION_ERROR", "Invalid payload", status.HTTP_400_BAD_REQUEST)

        try:
            reset = PasswordResetToken.objects.select_related("user").get(token=token)
        except PasswordResetToken.DoesNotExist:
            return error_response("INVALID", "Invalid token", status.HTTP_400_BAD_REQUEST)

        if reset.expires_at <= timezone.now():
            return error_response("EXPIRED", "Token expired", status.HTTP_410_GONE)

        user = reset.user
        user.set_password(new_password)
        user.save()
        reset.delete()
        return Response({"ok": True}, status=status.HTTP_200_OK)


class PreferencesView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="account_preferences_get",
        responses={200: PreferencesSerializer},
    )
    def get(self, request):
        prefs, _ = Preferences.objects.get_or_create(user=request.user)
        return Response(PreferencesSerializer(prefs).data, status=status.HTTP_200_OK)

    @extend_schema(
        operation_id="account_preferences_update",
        request=PreferencesSerializer,
        responses={200: PreferencesSerializer},
    )
    def patch(self, request):
        prefs, _ = Preferences.objects.get_or_create(user=request.user)
        serializer = PreferencesSerializer(prefs, data=request.data, partial=True)
        if not serializer.is_valid():
            return error_response("VALIDATION_ERROR", "Invalid payload", status.HTTP_400_BAD_REQUEST)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_200_OK)


class DeleteAccountView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="account_delete",
        request=DeleteAccountRequestSerializer,
        responses={200: DeleteAccountResponseSerializer},
    )
    def delete(self, request):
        confirm_text = request.data.get("confirmText", None) if isinstance(request.data, dict) else None
        if confirm_text is not None and confirm_text != "ELIMINAR":
            return error_response("VALIDATION_ERROR", "Invalid confirmation", status.HTTP_400_BAD_REQUEST)

        user: User = request.user
        from projects.models import Project

        deleted_projects = Project.objects.filter(owner=user).count()
        user.delete()
        return Response({"ok": True, "deletedProjects": deleted_projects}, status=status.HTTP_200_OK)


# ── 2FA views ─────────────────────────────────────────────────────────────────


class TwoFactorVerifyView(APIView):
    permission_classes = [AllowAny]
    throttle_scope = "auth_2fa_verify"

    @extend_schema(
        operation_id="auth_2fa_verify",
        request=TwoFactorVerifySerializer,
        responses={200: LoginResponseSerializer},
    )
    def post(self, request):
        serializer = TwoFactorVerifySerializer(data=request.data)
        if not serializer.is_valid():
            return error_response("VALIDATION_ERROR", "Invalid payload", status.HTTP_400_BAD_REQUEST)

        pending_token = serializer.validated_data["pendingToken"]
        code = serializer.validated_data["code"]

        challenge = (
            TwoFactorPendingChallenge.objects.select_related("user")
            .filter(token_hash=sha256_hex(pending_token), expires_at__gt=timezone.now())
            .first()
        )
        if challenge is None:
            return error_response("PENDING_2FA_EXPIRED", "Pending challenge not found or expired", status.HTTP_410_GONE)

        user = challenge.user
        if not verify_totp(secret=user.totp_secret, code=code):
            return error_response("INVALID_2FA_CODE", "Invalid TOTP code", status.HTTP_401_UNAUTHORIZED)

        challenge.delete()
        token = new_session(user, two_factor_verified=True)
        return Response({"user": UserPublicSerializer(user).data, "token": token}, status=status.HTTP_200_OK)


class TwoFactorEnrollView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="auth_2fa_enroll",
        responses={200: TwoFactorEnrollResponseSerializer},
    )
    def post(self, request):
        user: User = request.user
        if user.totp_enabled:
            return error_response("2FA_ALREADY_ENABLED", "2FA is already enabled", status.HTTP_409_CONFLICT)

        secret = generate_totp_secret()
        uri = build_provisioning_uri(secret=secret, email=user.email)
        qr_data_url = build_qr_data_url(uri)

        user.totp_secret = secret
        user.save(update_fields=["totp_secret"])

        return Response({"secret": secret, "qrDataUrl": qr_data_url, "otpauthUri": uri}, status=status.HTTP_200_OK)


class TwoFactorConfirmView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="auth_2fa_confirm",
        request=TwoFactorConfirmSerializer,
        responses={200: TwoFactorConfirmResponseSerializer},
    )
    def post(self, request):
        user: User = request.user
        serializer = TwoFactorConfirmSerializer(data=request.data)
        if not serializer.is_valid():
            return error_response("VALIDATION_ERROR", "Invalid payload", status.HTTP_400_BAD_REQUEST)

        if not user.totp_secret:
            return error_response("2FA_NOT_ENROLLED", "Start enrollment first", status.HTTP_400_BAD_REQUEST)

        code = serializer.validated_data["code"]
        if not verify_totp(secret=user.totp_secret, code=code):
            return error_response("INVALID_2FA_CODE", "Invalid TOTP code", status.HTTP_401_UNAUTHORIZED)

        backup_codes = generate_backup_codes(user)
        user.totp_enabled = True
        user.save(update_fields=["totp_enabled"])

        # Mark current session as verified
        session = request.auth
        if session is not None:
            session.two_factor_verified = True
            session.save(update_fields=["two_factor_verified"])

        return Response({"ok": True, "backupCodes": backup_codes}, status=status.HTTP_200_OK)


class TwoFactorRecoverView(APIView):
    permission_classes = [AllowAny]
    throttle_scope = "auth_2fa_recover"

    @extend_schema(
        operation_id="auth_2fa_recover",
        request=TwoFactorRecoverSerializer,
        responses={200: TwoFactorRecoverResponseSerializer},
    )
    def post(self, request):
        serializer = TwoFactorRecoverSerializer(data=request.data)
        if not serializer.is_valid():
            return error_response("VALIDATION_ERROR", "Invalid payload", status.HTTP_400_BAD_REQUEST)

        email = serializer.validated_data["email"].lower()
        password = serializer.validated_data["password"]
        backup_code = serializer.validated_data["backupCode"]

        try:
            user = User.objects.get(email=email)
        except User.DoesNotExist:
            return error_response("INVALID_CREDENTIALS", "Invalid credentials", status.HTTP_401_UNAUTHORIZED)

        if not user.has_usable_password() or not user.check_password(password):
            return error_response("INVALID_CREDENTIALS", "Invalid credentials", status.HTTP_401_UNAUTHORIZED)

        if not user.totp_enabled:
            return error_response("2FA_NOT_ENABLED", "2FA is not enabled for this account", status.HTTP_400_BAD_REQUEST)

        if not consume_backup_code(user, backup_code):
            return error_response("INVALID_BACKUP_CODE", "Invalid or already used backup code", status.HTTP_401_UNAUTHORIZED)

        token = new_session(user, two_factor_verified=True)
        remaining = count_remaining_backup_codes(user)
        return Response(
            {"user": UserPublicSerializer(user).data, "token": token, "remainingBackupCodes": remaining},
            status=status.HTTP_200_OK,
        )


class TwoFactorDisableView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        operation_id="auth_2fa_disable",
        request=TwoFactorDisableSerializer,
        responses={200: OkResponseSerializer},
    )
    def post(self, request):
        user: User = request.user
        serializer = TwoFactorDisableSerializer(data=request.data)
        if not serializer.is_valid():
            return error_response("VALIDATION_ERROR", "Invalid payload", status.HTTP_400_BAD_REQUEST)

        if not user.totp_enabled:
            return error_response("2FA_NOT_ENABLED", "2FA is not enabled", status.HTTP_400_BAD_REQUEST)

        password = serializer.validated_data["password"]
        code = serializer.validated_data["code"]

        if not user.has_usable_password() or not user.check_password(password):
            return error_response("INVALID_CREDENTIALS", "Invalid password", status.HTTP_401_UNAUTHORIZED)

        if not verify_totp(secret=user.totp_secret, code=code):
            return error_response("INVALID_2FA_CODE", "Invalid TOTP code", status.HTTP_401_UNAUTHORIZED)

        user.backup_codes.all().delete()
        user.totp_secret = None
        user.totp_enabled = False
        user.save(update_fields=["totp_secret", "totp_enabled"])

        # Revoke all other sessions; keep current one alive and mark verified
        current_session = request.auth
        user.sessions.exclude(pk=current_session.pk).delete()

        return Response({"ok": True}, status=status.HTTP_200_OK)

