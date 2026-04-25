from django.urls import path

from .views import HealthView, ProjectDetailView, ProjectsListCreateView, TemplatesView

urlpatterns = [
    path("projects", ProjectsListCreateView.as_view()),
    path("projects/<uuid:id>", ProjectDetailView.as_view()),
    path("templates", TemplatesView.as_view()),
    path("health", HealthView.as_view()),
]

