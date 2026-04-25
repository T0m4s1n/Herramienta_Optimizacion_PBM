import uuid

from django.conf import settings
from django.db import models


class Project(models.Model):
    TEMPLATE_BLANK = "blank"
    TEMPLATE_REPORT = "report"
    TEMPLATE_PROPOSAL = "proposal"
    TEMPLATE_WIKI = "wiki"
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
    template = models.CharField(max_length=20, choices=TEMPLATE_CHOICES)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_DRAFT)
    content = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def save(self, *args, **kwargs):
        self.owner_email = (self.owner.email or "").lower()
        super().save(*args, **kwargs)


class ProjectSection(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="sections")
    title = models.CharField(max_length=200)
    body = models.TextField(blank=True)

