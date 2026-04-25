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


class HealthResponseSerializer(serializers.Serializer):
    ok = serializers.BooleanField()


class TemplateItemSerializer(serializers.Serializer):
    id = serializers.CharField()
    name = serializers.CharField()
    structureTitles = serializers.ListField(child=serializers.CharField())


class TemplatesResponseSerializer(serializers.Serializer):
    items = TemplateItemSerializer(many=True)


class ProjectsListResponseSerializer(serializers.Serializer):
    items = ProjectSerializer(many=True)


class ProjectResponseSerializer(serializers.Serializer):
    project = ProjectSerializer()


class ProjectCreateSerializer(serializers.Serializer):
    name = serializers.CharField()
    template = serializers.CharField()


class ProjectSectionUpsertSerializer(serializers.Serializer):
    id = serializers.UUIDField(required=False)
    title = serializers.CharField(required=False, allow_blank=True)
    body = serializers.CharField(required=False, allow_blank=True)


class ProjectPatchSerializer(serializers.Serializer):
    name = serializers.CharField(required=False)
    template = serializers.CharField(required=False)
    status = serializers.CharField(required=False)
    content = serializers.CharField(required=False, allow_blank=True)
    sections = ProjectSectionUpsertSerializer(many=True, required=False)


class OkResponseSerializer(serializers.Serializer):
    ok = serializers.BooleanField()

