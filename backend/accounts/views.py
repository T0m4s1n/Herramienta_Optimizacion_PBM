import secrets
from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import PasswordResetToken, Preferences, Session, User
from .serializers import (
    ChangePasswordSerializer,
    DeleteAccountRequestSerializer,
    DeleteAccountResponseSerializer,
    LoginResponseSerializer,
    LoginSerializer,
    MeResponseSerializer,
    OkResponseSerializer,
    PreferencesSerializer,
    ProfileUpdateSerializer,
    RegisterResponseSerializer,
    RegisterSerializer,
    ResetConsumeSerializer,
    ResetRequestResponseSerializer,
    ResetRequestSerializer,
    ResetValidateResponseSerializer,
    UserPublicSerializer,
)


def error_response(code: str, message: str, http_status: int):
    return Response({"error": {"code": code, "message": message}}, status=http_status)


def new_session(user: User):
    token = secrets.token_urlsafe(32)
    expires_at = timezone.now() + timedelta(days=7)
    Session.objects.create(token=token, user=user, expires_at=expires_at)
    return token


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
            token = new_session(user=user)

        return Response({"user": UserPublicSerializer(user).data, "token": token}, status=status.HTTP_201_CREATED)


class LoginView(APIView):
    permission_classes = [AllowAny]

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
            return error_response("INVALID_CREDENTIALsS", "Invalid credentials", status.HTTP_401_UNAUTHORIZED)

        if not user.check_password(password):
            return error_response("INVALID_CREDENTIALS", "Invalid credentials", status.HTTP_401_UNAUTHORIZED)

        token = new_session(user=user)
        return Response({"user": UserPublicSerializer(user).data, "token": token}, status=status.HTTP_200_OK)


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

