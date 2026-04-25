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

