from django.urls import path

from .ai_views import (
    ProjectAIMessageEventsView,
    ProjectAIMessageListCreateView,
    ProjectPrepareEventsView,
    ProjectPrepareStatusView,
    ProjectPrepareView,
    ProjectRequirementsAttachmentDeleteView,
    ProjectRequirementsAttachmentsView,
    ProjectRequirementsStatusView,
    ProjectRequirementsView,
)
from .views import HealthView, ProjectDetailView, ProjectsListCreateView, TemplatesView

urlpatterns = [
    path("projects", ProjectsListCreateView.as_view()),
    path("projects/<uuid:id>", ProjectDetailView.as_view()),
    path("projects/<uuid:id>/requirements", ProjectRequirementsView.as_view()),
    path("projects/<uuid:id>/requirements/status", ProjectRequirementsStatusView.as_view()),
    path("projects/<uuid:id>/requirements/attachments", ProjectRequirementsAttachmentsView.as_view()),
    path(
        "projects/<uuid:id>/requirements/attachments/<uuid:attachmentId>",
        ProjectRequirementsAttachmentDeleteView.as_view(),
    ),
    path("projects/<uuid:id>/prepare", ProjectPrepareView.as_view()),
    path("projects/<uuid:id>/prepare/status", ProjectPrepareStatusView.as_view()),
    path("projects/<uuid:id>/prepare/events", ProjectPrepareEventsView.as_view()),
    path("projects/<uuid:id>/ai/messages", ProjectAIMessageListCreateView.as_view()),
    path("projects/<uuid:id>/ai/messages/events", ProjectAIMessageEventsView.as_view()),
    path("templates", TemplatesView.as_view()),
    path("health", HealthView.as_view()),
]

