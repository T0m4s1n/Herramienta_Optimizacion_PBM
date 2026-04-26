from rest_framework.response import Response

from .models import Project


def error_response(code: str, message: str, http_status: int, details: dict | None = None):
    payload: dict = {"error": {"code": code, "message": message}}
    if details is not None:
        payload["error"]["details"] = details
    return Response(payload, status=http_status)


def get_project_for_user(*, user, project_id):
    try:
        return Project.objects.get(id=project_id, owner=user)
    except Project.DoesNotExist:
        return None
