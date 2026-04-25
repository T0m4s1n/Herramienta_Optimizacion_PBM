from rest_framework import serializers

from .models import Preferences, User


class UserPublicSerializer(serializers.ModelSerializer):
    avatarUrl = serializers.CharField(source="avatar_url", allow_null=True, required=False)

    class Meta:
        model = User
        fields = ("email", "name", "phone", "organization", "avatarUrl")


class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField()
    name = serializers.CharField(max_length=150)
    password = serializers.CharField(min_length=8, write_only=True)


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)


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

