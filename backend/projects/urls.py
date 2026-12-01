from django.urls import path

from .ai_views import (
    FormatsView,
    ProjectAIDocumentSelectionView,
    ProjectAIInlineEditView,
    ProjectAIMessageEventsView,
    ProjectAIMessageListCreateView,
    ProjectPrepareCancelView,
    ProjectPrepareEventsView,
    ProjectPrepareStatusView,
    ProjectPrepareView,
    ProjectRequirementsAttachmentContentView,
    ProjectRequirementsAttachmentDeleteView,
    ProjectRequirementsAttachmentsView,
    ProjectCoverSuggestView,
    ProjectRequirementsAutofillView,
    ProjectRequirementsAISuggestView,
    ProjectAIContextView,
    ProjectRequirementsStatusView,
    ProjectRequirementsView,
)
from .asset_views import (
    ProjectAssetDeleteView,
    ProjectAssetRawView,
    ProjectAssetsListCreateView,
)
from .project_export_views import ProjectDocxExportCreateView, ProjectDocxExportDownloadView
from .user_template_views import UserTemplateDetailView, UserTemplatesListCreateView
from .views import HealthView, ProjectDetailView, ProjectsListCreateView, TemplatesView

urlpatterns = [
    path("projects", ProjectsListCreateView.as_view()),
    path("projects/<uuid:id>", ProjectDetailView.as_view()),
    path("projects/<uuid:id>/assets", ProjectAssetsListCreateView.as_view()),
    path("projects/<uuid:id>/exports/docx", ProjectDocxExportCreateView.as_view()),
    path("projects/<uuid:id>/exports/docx/<uuid:exportId>/download", ProjectDocxExportDownloadView.as_view()),
    path("projects/<uuid:id>/assets/<uuid:assetId>", ProjectAssetDeleteView.as_view()),
    path("projects/<uuid:id>/assets/<uuid:assetId>/raw", ProjectAssetRawView.as_view()),
    path("projects/<uuid:id>/requirements", ProjectRequirementsView.as_view()),
    path("projects/<uuid:id>/requirements/status", ProjectRequirementsStatusView.as_view()),
    path("projects/<uuid:id>/requirements/attachments", ProjectRequirementsAttachmentsView.as_view()),
    path(
        "projects/<uuid:id>/requirements/attachments/<uuid:attachmentId>",
        ProjectRequirementsAttachmentDeleteView.as_view(),
    ),
    path(
        "projects/<uuid:id>/requirements/attachments/<uuid:attachmentId>/content",
        ProjectRequirementsAttachmentContentView.as_view(),
    ),
    path("projects/<uuid:id>/requirements/autofill", ProjectRequirementsAutofillView.as_view()),
    path("projects/<uuid:id>/requirements/ai-suggest", ProjectRequirementsAISuggestView.as_view()),
    path("projects/<uuid:id>/ai-context", ProjectAIContextView.as_view()),
    path("projects/<uuid:id>/cover/suggest", ProjectCoverSuggestView.as_view()),
    path("projects/<uuid:id>/prepare", ProjectPrepareView.as_view()),
    path("projects/<uuid:id>/prepare/cancel", ProjectPrepareCancelView.as_view()),
    path("projects/<uuid:id>/prepare/status", ProjectPrepareStatusView.as_view()),
    path("projects/<uuid:id>/prepare/events", ProjectPrepareEventsView.as_view()),
    path("projects/<uuid:id>/ai/messages", ProjectAIMessageListCreateView.as_view()),
    path("projects/<uuid:id>/ai/document-selection", ProjectAIDocumentSelectionView.as_view()),
    path("projects/<uuid:id>/ai/inline-edit", ProjectAIInlineEditView.as_view()),
    path("projects/<uuid:id>/ai/messages/events", ProjectAIMessageEventsView.as_view()),
    path("templates", TemplatesView.as_view()),
    path("formats", FormatsView.as_view()),
    path("user-templates", UserTemplatesListCreateView.as_view()),
    path("user-templates/<uuid:id>", UserTemplateDetailView.as_view()),
    path("health", HealthView.as_view()),
]

