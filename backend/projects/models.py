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
    # Documento SuperDoc (ProseMirror JSON) para el editor v2. Vacío = usar solo secciones markdown.
    editor_document_pm = models.JSONField(default=dict, blank=True)
    editor_schema_version = models.PositiveSmallIntegerField(default=1)
    # Biblioteca citasAPA u otros guardadas por usuario o IA (lista de dicts serializados en JSON).
    saved_citations = models.JSONField(default=list, blank=True)
    # Perfil tipográfico global elegido por la IA durante PrepareJob.
    # Vacío = usar el bundle fijo de la plantilla (comportamiento legacy sin regresión).
    editor_style_profile = models.JSONField(default=dict, blank=True)
    # Campos estructurados de portada (solo tesis). Incluye dict `confidence` (0-1) por campo.
    # confidence=1.0 → confirmado por usuario, la IA no lo sobreescribe.
    thesis_cover = models.JSONField(default=dict, blank=True)
    # Formato académico que rige el documento (tipografía, headings, citas).
    # Opciones: apa7 | ieee | mla9 | chicago_author_date | vancouver
    document_format = models.CharField(max_length=32, default="apa7")
    # Overrides opcionales sobre la spec del formato (deep-merged en tiempo de uso).
    document_format_overrides = models.JSONField(default=dict, blank=True)
    # Historial de acciones en el editor (lista de {id, text, createdAt}).
    editor_change_history = models.JSONField(default=list, blank=True)
    # Versiones restaurables del documento (snapshots con secciones + PM).
    editor_document_snapshots = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def save(self, *args, **kwargs):
        self.owner_email = (self.owner.email or "").lower()
        super().save(*args, **kwargs)


class UserDocumentTemplate(models.Model):
    """Plantilla guardada por el usuario (secciones + metadatos para la IA)."""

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
    # JSON ProseMirror por sección (reservado / futuro). El editor v2 usa `Project.editor_document_pm` unificado.
    body_pm = models.JSONField(default=dict, blank=True)
    # Posición 0-indexed dentro del proyecto. Sin este campo, las secciones quedaban
    # ordenadas por UUID (aleatorio), rompiendo el orden de la plantilla (p. ej.
    # PORTADA debe ir primero en tesis). Toda la API ordena por (position, id).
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
    tono = models.CharField(max_length=40, blank=True)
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


def _project_asset_upload_to(instance: "ProjectAsset", filename: str) -> str:
    """
    Path en el bucket: `projects/<project_id>/assets/<asset_id>/<safe_filename>`.

    Mantenemos `safe_filename` (sanitizado) para que la URL pública conserve
    el nombre original visible en el navegador (UX) — el `<asset_id>` en el
    path garantiza unicidad aunque dos archivos compartan nombre.
    """
    project_id = str(instance.project_id)
    asset_id = str(instance.id)
    safe_name = PurePosixPath((filename or "file").replace("\\", "/")).name or "file"
    return f"projects/{project_id}/assets/{asset_id}/{safe_name}"


class ProjectAsset(models.Model):
    """
    Archivo binario (típicamente una imagen) embebido en un documento.

    A diferencia de `RequirementAttachment` (que vive ligado a `ProjectRequirements`
    y se usa para alimentar a la IA), `ProjectAsset` representa media que aparece
    visualmente en el cuerpo de un `ProjectSection`. La referencia desde el HTML
    del editor es vía `data-asset-id` en el `<img>`, y la URL pública la genera
    el backend (`asset.proxy_url`) para que no expire aunque el bucket use URLs
    firmadas con TTL corto.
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
    # Dimensiones solo aplican a imágenes; el frontend las envía opcionalmente
    # via FormData (detectadas con `new Image()` antes del upload).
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
    """Snapshot .docx generado en cliente y guardado en object storage."""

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
    # Índice 0-based de la sección que se está escribiendo actualmente (actualizado por el loop de tools).
    current_section_index = models.PositiveSmallIntegerField(null=True, blank=True)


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

