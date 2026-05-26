from rest_framework import serializers

from .models import Preferences, User


class UserPublicSerializer(serializers.ModelSerializer):
    avatarUrl = serializers.CharField(source="avatar_url", allow_null=True, required=False)
    socialProviders = serializers.SerializerMethodField()
    emailEditable = serializers.SerializerMethodField()

    githubLogin = serializers.CharField(source="github_login", allow_null=True, required=False)

    totpEnabled = serializers.BooleanField(source="totp_enabled", read_only=True)

    class Meta:
        model = User
        fields = (
            "email",
            "name",
            "phone",
            "organization",
            "avatarUrl",
            "socialProviders",
            "emailEditable",
            "githubLogin",
            "totpEnabled",
        )

    def get_socialProviders(self, obj: User):
        providers: list[str] = []
        if obj.google_linked:
            providers.append("google")
        if obj.github_linked:
            providers.append("github")
        return providers

    def get_emailEditable(self, obj: User):
        return obj.auth_origin == User.AuthOrigin.LOCAL


class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField()
    name = serializers.CharField(max_length=150)
    password = serializers.CharField(min_length=8, write_only=True)


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)


class SocialLoginSerializer(serializers.Serializer):
    provider = serializers.ChoiceField(choices=("google", "github"))
    idToken = serializers.CharField(required=False, allow_blank=False)
    accessToken = serializers.CharField(required=False, allow_blank=False)

    def validate(self, attrs):
        provider = attrs.get("provider")
        if provider == "google" and not attrs.get("idToken"):
            raise serializers.ValidationError({"idToken": "This field is required for Google login."})
        if provider == "github" and not attrs.get("accessToken"):
            raise serializers.ValidationError({"accessToken": "This field is required for GitHub login."})
        return attrs


class OAuthExchangeSerializer(serializers.Serializer):
    provider = serializers.ChoiceField(choices=("google", "github"))
    code = serializers.CharField()
    redirectUri = serializers.URLField()


class OAuthLinkProviderSerializer(serializers.Serializer):
    """Link Google/GitHub to the authenticated account (settings), without switching users."""

    provider = serializers.ChoiceField(choices=("google", "github"))
    code = serializers.CharField()
    redirectUri = serializers.URLField()


class OAuthLinkInitiateSerializer(serializers.Serializer):
    email = serializers.EmailField()
    provider = serializers.ChoiceField(choices=("google", "github"))
    code = serializers.CharField()
    redirectUri = serializers.URLField()


class AccountLinkCompleteSerializer(serializers.Serializer):
    linkToken = serializers.CharField()
    newPassword = serializers.CharField(min_length=8, write_only=True)

    def validate_newPassword(self, value: str):
        if not any(ch.isupper() for ch in value):
            raise serializers.ValidationError("Password must contain at least one uppercase letter.")
        if not any(ch.isdigit() for ch in value):
            raise serializers.ValidationError("Password must contain at least one digit.")
        return value


class PreferencesSerializer(serializers.ModelSerializer):
    weeklyDigest = serializers.BooleanField(source="weekly_digest")

    class Meta:
        model = Preferences
        fields = ("weeklyDigest",)


class RegisterResponseSerializer(serializers.Serializer):
    user = UserPublicSerializer()
    token = serializers.CharField()


class LoginResponseSerializer(serializers.Serializer):
    user = UserPublicSerializer()
    token = serializers.CharField()


class MeResponseSerializer(serializers.Serializer):
    user = UserPublicSerializer()


class OkResponseSerializer(serializers.Serializer):
    ok = serializers.BooleanField()


class ProfileUpdateSerializer(serializers.Serializer):
    email = serializers.EmailField(required=False)
    name = serializers.CharField(max_length=150, required=False)
    phone = serializers.CharField(max_length=30, required=False, allow_null=True, allow_blank=True)
    organization = serializers.CharField(max_length=150, required=False, allow_null=True, allow_blank=True)
    avatarUrl = serializers.CharField(required=False, allow_null=True, allow_blank=True)


class ChangePasswordSerializer(serializers.Serializer):
    currentPassword = serializers.CharField()
    newPassword = serializers.CharField()


class ResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()


class ResetRequestResponseSerializer(serializers.Serializer):
    ok = serializers.BooleanField()
    token = serializers.CharField(required=False)
    expiresAt = serializers.IntegerField(required=False)


class ResetValidateResponseSerializer(serializers.Serializer):
    ok = serializers.BooleanField()
    email = serializers.EmailField()


class ResetConsumeSerializer(serializers.Serializer):
    token = serializers.CharField()
    newPassword = serializers.CharField()


class DeleteAccountRequestSerializer(serializers.Serializer):
    confirmText = serializers.CharField(required=False, allow_null=True, allow_blank=True)


class DeleteAccountResponseSerializer(serializers.Serializer):
    ok = serializers.BooleanField()
    deletedProjects = serializers.IntegerField()


# ── 2FA serializers ──────────────────────────────────────────────────────────

class LoginRequires2FASerializer(serializers.Serializer):
    requires_2fa = serializers.BooleanField()
    pendingToken = serializers.CharField()
    expiresAt = serializers.IntegerField()


class TwoFactorVerifySerializer(serializers.Serializer):
    pendingToken = serializers.CharField()
    code = serializers.CharField(max_length=6, min_length=6)


class TwoFactorEnrollResponseSerializer(serializers.Serializer):
    secret = serializers.CharField()
    qrDataUrl = serializers.CharField()
    otpauthUri = serializers.CharField()


class TwoFactorConfirmSerializer(serializers.Serializer):
    code = serializers.CharField(max_length=6, min_length=6)


class TwoFactorConfirmResponseSerializer(serializers.Serializer):
    ok = serializers.BooleanField()
    backupCodes = serializers.ListField(child=serializers.CharField())


class TwoFactorRecoverSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField()
    backupCode = serializers.CharField()


class TwoFactorRecoverResponseSerializer(serializers.Serializer):
    user = UserPublicSerializer()
    token = serializers.CharField()
    remainingBackupCodes = serializers.IntegerField()


class TwoFactorDisableSerializer(serializers.Serializer):
    password = serializers.CharField()
    code = serializers.CharField(max_length=6, min_length=6)

