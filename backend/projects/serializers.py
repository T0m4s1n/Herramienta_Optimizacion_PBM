from rest_framework import serializers

from .models import Project, ProjectSection


class ProjectSectionSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProjectSection
        fields = ("id", "title", "body")


class ProjectSerializer(serializers.ModelSerializer):
    ownerEmail = serializers.EmailField(source="owner_email")
    createdAt = serializers.DateTimeField(source="created_at")
    updatedAt = serializers.DateTimeField(source="updated_at")
    sections = ProjectSectionSerializer(many=True)

    class Meta:
        model = Project
        fields = (
            "id",
            "ownerEmail",
            "name",
            "template",
            "status",
            "content",
            "sections",
            "createdAt",
            "updatedAt",
        )

