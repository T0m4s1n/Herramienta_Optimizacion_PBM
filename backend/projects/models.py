import uuid
from pathlib import PurePosixPath

from django.conf import settings
from django.db import models


class Project(models.Model):
    TEMPLATE_BLANK = "blank"
    TEMPLATE_REPORT = "report"
    TEMPLATE_PROPOSAL = "proposal"
    TEMPLATE_WIKI = "wiki"
    TEMPLATE_THESIS = "thesis"
    TEMPLATE_MEMO = "memo"
    TEMPLATE_CARTA = "carta"

    STATUS_DRAFT = "draft"
    STATUS_REVIEW = "review"
    STATUS_READY = "ready"

    TEMPLATE_CHOICES = [
        (TEMPLATE_BLANK, "blank"),
        (TEMPLATE_REPORT, "report"),
        (TEMPLATE_PROPOSAL, "proposal"),
        (TEMPLATE_WIKI, "wiki"),
        (TEMPLATE_THESIS, "thesis"),
        (TEMPLATE_MEMO, "memo"),
        (TEMPLATE_CARTA, "carta"),
    ]

    STATUS_CHOICES = [
        (STATUS_DRAFT, "draft"),
        (STATUS_REVIEW, "review"),
        (STATUS_READY, "ready"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="projects",
    )
    owner_email = models.EmailField(db_index=True)
    name = models.CharField(max_length=200)
    template = models.CharField(max_length=48)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_DRAFT)
    content = models.TextField(blank=True)
    # SuperDoc document (ProseMirror JSON) for editor v2. Empty = markdown sections only.
    editor_document_pm = models.JSONField(default=dict, blank=True)
    editor_schema_version = models.PositiveSmallIntegerField(default=1)
    # Citation library (APA etc.) saved by user or AI (list of dicts in JSON).
    saved_citations = models.JSONField(default=list, blank=True)
    # Global typography profile chosen by AI during PrepareJob.
    # Empty = use template fixed bundle (legacy behavior, no regression).
    editor_style_profile = models.JSONField(default=dict, blank=True)
    # Structured cover fields (thesis only). Includes per-field `confidence` (0-1).
    # confidence=1.0 → user-confirmed; AI must not overwrite.
    thesis_cover = models.JSONField(default=dict, blank=True)
    # Academic format governing the document (typography, headings, citations).
    # Values: apa7 | ieee | mla9 | chicago_author_date | vancouver
    document_format = models.CharField(max_length=32, default="apa7")
    # Optional overrides on the format spec (deep-merged at read time).
    document_format_overrides = models.JSONField(default=dict, blank=True)
    # Editor action history (list of {id, text, createdAt}).
    editor_change_history = models.JSONField(default=list, blank=True)
    # Restorable document versions (snapshots with sections + PM).
    editor_document_snapshots = models.JSONField(default=list, blank=True)
    # AI context markdown (template guide + brief + structure + attachments overview), rebuilt only when
    # its inputs change (see ai_context.get_project_ai_context). Sent as a stable prompt prefix.
    ai_context_md = models.TextField(blank=True, default="")
    ai_context_hash = models.CharField(max_length=64, blank=True, default="")
    # Document plan produced by the planner stage (document_plan.py): per-section purpose, key
    # points, sub-sections, visuals and author inputs. Guides the writers and avoids repetition.
    document_plan = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def save(self, *args, **kwargs):
        self.owner_email = (self.owner.email or "").lower()
        super().save(*args, **kwargs)


class UserDocumentTemplate(models.Model):
    """User-saved template (sections + metadata for AI)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="document_templates",
    )
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    structure_hint = models.TextField(blank=True)
    sections = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)


class ProjectSection(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="sections")
    title = models.CharField(max_length=200)
    body = models.TextField(blank=True)
    # Per-section ProseMirror JSON (reserved / future). Editor v2 uses unified `Project.editor_document_pm`.
    body_pm = models.JSONField(default=dict, blank=True)
    # 0-indexed position within the project. Without this field, sections were
    # ordered by UUID (random), breaking template order (e.g.
    # PORTADA must be first in thesis). All API ordering uses (position, id).
    position = models.PositiveIntegerField(default=0, db_index=True)

    class Meta:
        ordering = ["position", "id"]


class ProjectRequirements(models.Model):
    TONE_FORMAL = "formal"
    TONE_NEUTRAL = "neutral"
    TONE_CASUAL = "casual"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.OneToOneField(Project, on_delete=models.CASCADE, related_name="requirements")
    contexto = models.TextField(blank=True)
    historias = models.TextField(blank=True)
    documentos = models.TextField(blank=True)
    ideas = models.TextField(blank=True)
    objetivo = models.TextField(blank=True)
    audiencia = models.TextField(blank=True)
    # TextField like the rest of the brief: chips are joined («Formal, Académico, Técnico») and the AI
    # fills a free-text tone; on PostgreSQL a varchar(40) overflow made PUT /requirements return 500.
    tono = models.TextField(blank=True)
    updated_at = models.DateTimeField(auto_now=True)


def _requirements_attachment_upload_to(instance: "RequirementAttachment", filename: str) -> str:
    project_id = str(instance.requirements.project_id)
    attachment_id = str(instance.id)
    # Normalize user-provided filenames to avoid Windows separators breaking storage paths.
    safe_name = PurePosixPath((filename or "file").replace("\\", "/")).name or "file"
    return f"projects/{project_id}/requirements/{attachment_id}/{safe_name}"


class RequirementAttachment(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    requirements = models.ForeignKey(
        ProjectRequirements,
        on_delete=models.CASCADE,
        related_name="attachments",
    )
    file = models.FileField(upload_to=_requirements_attachment_upload_to, max_length=255)
    filename = models.CharField(max_length=255)
    mime_type = models.CharField(max_length=120)
    size_bytes = models.BigIntegerField()
    uploaded_at = models.DateTimeField(auto_now_add=True)
    # Plain text extracted once (see reference_material.get_attachment_text) and reused in every prompt.
    extracted_text = models.TextField(blank=True, default="")
    text_extracted = models.BooleanField(default=False)


def _project_asset_upload_to(instance: "ProjectAsset", filename: str) -> str:
    """
    Bucket path: `projects/<project_id>/assets/<asset_id>/<safe_filename>`.

    We keep `safe_filename` (sanitized) so the public URL preserves the
    original name visible in the browser (UX) — `<asset_id>` in the
    path guarantees uniqueness even when two files share a name.
    """
    project_id = str(instance.project_id)
    asset_id = str(instance.id)
    safe_name = PurePosixPath((filename or "file").replace("\\", "/")).name or "file"
    return f"projects/{project_id}/assets/{asset_id}/{safe_name}"


class ProjectAsset(models.Model):
    """
    Binary file (typically an image) embedded in a document.

    Unlike `RequirementAttachment` (tied to `ProjectRequirements` and used to
    feed the AI), `ProjectAsset` is media shown in a `ProjectSection` body.
    The editor HTML references it via `data-asset-id` on `<img>`; the backend
    generates the public URL (`asset.proxy_url`) so it does not expire when the
    bucket uses short-TTL signed URLs.
    """

    KIND_IMAGE = "image"
    KIND_FILE = "file"
    KIND_CHOICES = [
        (KIND_IMAGE, "image"),
        (KIND_FILE, "file"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="assets")
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="uploaded_assets",
    )
    kind = models.CharField(max_length=20, choices=KIND_CHOICES, default=KIND_IMAGE)
    file = models.FileField(upload_to=_project_asset_upload_to, max_length=255)
    original_filename = models.CharField(max_length=255)
    mime_type = models.CharField(max_length=120)
    size_bytes = models.BigIntegerField()
    # Dimensions apply to images only; frontend may send them optionally
    # via FormData (detected with `new Image()` before upload).
    width = models.PositiveIntegerField(null=True, blank=True)
    height = models.PositiveIntegerField(null=True, blank=True)
    alt_text = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=["project", "kind"]),
            models.Index(fields=["project", "created_at"]),
        ]
        ordering = ["-created_at"]


def _project_docx_export_upload_to(instance: "ProjectDocxExport", filename: str) -> str:
    project_id = str(instance.project_id)
    export_id = str(instance.id)
    safe_name = PurePosixPath((filename or "export.docx").replace("\\", "/")).name or "export.docx"
    if not safe_name.lower().endswith(".docx"):
        safe_name = f"{safe_name}.docx"
    return f"projects/{project_id}/exports/{export_id}/{safe_name}"


class ProjectDocxExport(models.Model):
    """Client-generated .docx snapshot stored in object storage."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="docx_exports")
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="docx_exports",
    )
    file = models.FileField(upload_to=_project_docx_export_upload_to, max_length=255)
    original_filename = models.CharField(max_length=255)
    mime_type = models.CharField(max_length=120)
    size_bytes = models.BigIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class PrepareJob(models.Model):
    STATUS_QUEUED = "queued"
    STATUS_RUNNING = "running"
    STATUS_DONE = "done"
    STATUS_FAILED = "failed"
    STATUS_CANCELLED = "cancelled"

    PHASE_RECEIVE = "receive"
    PHASE_DOCS = "docs"
    PHASE_SECTIONS = "sections"
    PHASE_THINKING = "thinking"
    PHASE_DRAFT = "draft"

    STATUS_CHOICES = [
        (STATUS_QUEUED, "queued"),
        (STATUS_RUNNING, "running"),
        (STATUS_DONE, "done"),
        (STATUS_FAILED, "failed"),
        (STATUS_CANCELLED, "cancelled"),
    ]

    PHASE_CHOICES = [
        (PHASE_RECEIVE, "receive"),
        (PHASE_DOCS, "docs"),
        (PHASE_SECTIONS, "sections"),
        (PHASE_THINKING, "thinking"),
        (PHASE_DRAFT, "draft"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="prepare_jobs")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_QUEUED)
    phase = models.CharField(max_length=20, choices=PHASE_CHOICES, default=PHASE_RECEIVE)
    progress = models.PositiveIntegerField(default=0)
    message = models.CharField(max_length=200, blank=True)
    started_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)
    finished_at = models.DateTimeField(null=True, blank=True)
    error_code = models.CharField(max_length=80, null=True, blank=True)
    reasoning_effort = models.CharField(max_length=20, blank=True)
    reasoning_text = models.TextField(blank=True, default="")
    # 0-based index of the section currently being written (updated by the tool loop).
    current_section_index = models.PositiveSmallIntegerField(null=True, blank=True)
    # Generation options sent by the client (planned sections with min paragraphs).
    options = models.JSONField(default=dict, blank=True)
    # Per-section drafting status: [{"title", "status": pending|running|done|failed, "words"}].
    section_progress = models.JSONField(default=list, blank=True)


class AIMessage(models.Model):
    ROLE_USER = "user"
    ROLE_ASSISTANT = "assistant"
    ROLE_SYSTEM = "system"

    STATUS_QUEUED = "queued"
    STATUS_RUNNING = "running"
    STATUS_DONE = "done"
    STATUS_FAILED = "failed"

    SCOPE_DOCUMENT = "document"
    SCOPE_SELECTION = "selection"

    ROLE_CHOICES = [
        (ROLE_USER, "user"),
        (ROLE_ASSISTANT, "assistant"),
        (ROLE_SYSTEM, "system"),
    ]

    STATUS_CHOICES = [
        (STATUS_QUEUED, "queued"),
        (STATUS_RUNNING, "running"),
        (STATUS_DONE, "done"),
        (STATUS_FAILED, "failed"),
    ]

    SCOPE_CHOICES = [
        (SCOPE_DOCUMENT, "document"),
        (SCOPE_SELECTION, "selection"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="ai_messages")
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default=ROLE_USER)
    prompt = models.TextField(blank=True)
    response = models.TextField(blank=True)
    scope_mode = models.CharField(max_length=20, choices=SCOPE_CHOICES, default=SCOPE_DOCUMENT)
    selected_text = models.TextField(blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_QUEUED)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    error_code = models.CharField(max_length=80, null=True, blank=True)
    reasoning_effort = models.CharField(max_length=20, blank=True)

