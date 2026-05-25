from rest_framework import serializers

from .models import Project, ProjectSection


class ProjectSectionSerializer(serializers.ModelSerializer):
    bodyPm = serializers.JSONField(source="body_pm", read_only=True)

    class Meta:
        model = ProjectSection
        fields = ("id", "title", "body", "bodyPm")


class ProjectSerializer(serializers.ModelSerializer):
    ownerEmail = serializers.EmailField(source="owner_email")
    createdAt = serializers.DateTimeField(source="created_at")
    updatedAt = serializers.DateTimeField(source="updated_at")
    editorDocumentPm = serializers.JSONField(source="editor_document_pm", read_only=True)
    editorSchemaVersion = serializers.IntegerField(source="editor_schema_version", read_only=True)
    savedCitations = serializers.JSONField(source="saved_citations", read_only=True)
    editorStyleProfile = serializers.JSONField(source="editor_style_profile", read_only=True)
    thesisCover = serializers.JSONField(source="thesis_cover", read_only=True)
    documentFormat = serializers.CharField(source="document_format", read_only=True)
    documentFormatOverrides = serializers.JSONField(source="document_format_overrides", read_only=True)
    editorChangeHistory = serializers.JSONField(source="editor_change_history", read_only=True)
    editorDocumentSnapshots = serializers.JSONField(source="editor_document_snapshots", read_only=True)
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
            "editorDocumentPm",
            "editorSchemaVersion",
            "savedCitations",
            "editorStyleProfile",
            "thesisCover",
            "documentFormat",
            "documentFormatOverrides",
            "editorChangeHistory",
            "editorDocumentSnapshots",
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
    styleProfile = serializers.JSONField(required=False, allow_null=True)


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
    bodyPm = serializers.JSONField(required=False, default=dict)


class ProjectPatchSerializer(serializers.Serializer):
    name = serializers.CharField(required=False)
    template = serializers.CharField(required=False)
    status = serializers.CharField(required=False)
    content = serializers.CharField(required=False, allow_blank=True)
    editorDocumentPm = serializers.JSONField(required=False, allow_null=True)
    editorSchemaVersion = serializers.IntegerField(required=False, allow_null=True, min_value=1, max_value=32767)
    sections = ProjectSectionUpsertSerializer(many=True, required=False)
    savedCitations = serializers.JSONField(required=False, allow_null=True)
    thesisCover = serializers.JSONField(required=False, allow_null=True)
    documentFormat = serializers.CharField(required=False)
    documentFormatOverrides = serializers.JSONField(required=False, allow_null=True)
    editorChangeHistory = serializers.JSONField(required=False, allow_null=True)
    editorDocumentSnapshots = serializers.JSONField(required=False, allow_null=True)


class OkResponseSerializer(serializers.Serializer):
    ok = serializers.BooleanField()


class UserDocumentTemplateSerializer(serializers.Serializer):
    id = serializers.UUIDField(read_only=True)
    name = serializers.CharField(max_length=200)
    description = serializers.CharField(required=False, allow_blank=True)
    structureHint = serializers.CharField(required=False, allow_blank=True, allow_null=True)
    sections = serializers.ListField(child=serializers.DictField())
    createdAt = serializers.DateTimeField(read_only=True)
    updatedAt = serializers.DateTimeField(read_only=True)

    def validate_sections(self, value):
        return _validate_user_template_sections(value)


def _validate_user_template_sections(value):
    if not isinstance(value, list) or len(value) == 0:
        raise serializers.ValidationError("At least one section is required")
    out = []
    for row in value:
        if not isinstance(row, dict):
            raise serializers.ValidationError("Invalid section row")
        title = (row.get("title") or "").strip()
        if not title:
            raise serializers.ValidationError("Each section needs a title")
        raw_min = row.get("minParagraphs", 3)
        try:
            m = int(raw_min)
        except (TypeError, ValueError):
            m = 3
        m = max(1, min(12, m))
        out.append({"title": title, "minParagraphs": m})
    return out


class UserTemplatesListResponseSerializer(serializers.Serializer):
    items = UserDocumentTemplateSerializer(many=True)


class UserTemplateItemResponseSerializer(serializers.Serializer):
    item = UserDocumentTemplateSerializer()


class UserTemplateCreateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=200)
    description = serializers.CharField(required=False, allow_blank=True)
    structureHint = serializers.CharField(required=False, allow_blank=True)
    sections = serializers.ListField(child=serializers.DictField(), min_length=1)

    def validate_sections(self, value):
        return _validate_user_template_sections(value)


class UserTemplatePatchSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=200, required=False)
    description = serializers.CharField(required=False, allow_blank=True)
    structureHint = serializers.CharField(required=False, allow_blank=True)
    sections = serializers.ListField(child=serializers.DictField(), required=False)

    def validate_sections(self, value):
        if value is None:
            return value
        return _validate_user_template_sections(value)

