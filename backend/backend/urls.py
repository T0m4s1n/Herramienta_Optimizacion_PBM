from django.contrib import admin
from django.urls import path, include

urlpatterns = [
    path("admin/", admin.site.urls),
    path("person/", include("core.urls")),  # Asegúrate de que esta línea esté correctamente configurada
    path("api/", include("accounts.urls")),
    path("api/", include("projects.urls")),
]
