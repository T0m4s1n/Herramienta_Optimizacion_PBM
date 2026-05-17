from django.db import transaction
from drf_spectacular.utils import extend_schema
from rest_framework import status
from accounts.permissions import Session2FAVerified
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .api_utils import error_response
from .models import UserDocumentTemplate
from .serializers import (
    OkResponseSerializer,
    UserTemplateCreateSerializer,
    UserTemplateItemResponseSerializer,
    UserTemplatesListResponseSerializer,
    UserTemplatePatchSerializer,
)


def _serialize_user_template(t: UserDocumentTemplate) -> dict:
    return {
        "id": str(t.id),
        "name": t.name,
        "description": t.description or "",
        "structureHint": t.structure_hint or "",
        "sections": t.sections or [],
        "createdAt": t.created_at,
        "updatedAt": t.updated_at,
    }


class UserTemplatesListCreateView(APIView):
    permission_classes = [IsAuthenticated, Session2FAVerified]

    @extend_schema(
        operation_id="user_templates_list",
        responses={200: UserTemplatesListResponseSerializer},
    )
    def get(self, request):
        qs = UserDocumentTemplate.objects.filter(owner=request.user).order_by("-updated_at")
        return Response({"items": [_serialize_user_template(t) for t in qs]}, status=status.HTTP_200_OK)

    @extend_schema(
        operation_id="user_templates_create",
        request=UserTemplateCreateSerializer,
        responses={201: UserTemplateItemResponseSerializer},
    )
    def post(self, request):
        ser = UserTemplateCreateSerializer(data=request.data)
        if not ser.is_valid():
            return error_response("VALIDATION_ERROR", "Invalid payload", status.HTTP_400_BAD_REQUEST)
        data = ser.validated_data
        with transaction.atomic():
            t = UserDocumentTemplate.objects.create(
                owner=request.user,
                name=data["name"].strip(),
                description=(data.get("description") or "").strip(),
                structure_hint=(data.get("structureHint") or "").strip(),
                sections=data["sections"],
            )
        return Response({"item": _serialize_user_template(t)}, status=status.HTTP_201_CREATED)


class UserTemplateDetailView(APIView):
    permission_classes = [IsAuthenticated, Session2FAVerified]

    def get_object(self, request, id):
        try:
            return UserDocumentTemplate.objects.get(id=id, owner=request.user)
        except UserDocumentTemplate.DoesNotExist:
            return None

    @extend_schema(
        operation_id="user_templates_get",
        responses={200: UserTemplateItemResponseSerializer},
    )
    def get(self, request, id):
        t = self.get_object(request, id)
        if not t:
            return error_response("NOT_FOUND", "Template not found", status.HTTP_404_NOT_FOUND)
        return Response({"item": _serialize_user_template(t)}, status=status.HTTP_200_OK)

    @extend_schema(
        operation_id="user_templates_patch",
        request=UserTemplatePatchSerializer,
        responses={200: UserTemplateItemResponseSerializer},
    )
    def patch(self, request, id):
        t = self.get_object(request, id)
        if not t:
            return error_response("NOT_FOUND", "Template not found", status.HTTP_404_NOT_FOUND)
        ser = UserTemplatePatchSerializer(data=request.data, partial=True)
        if not ser.is_valid():
            return error_response("VALIDATION_ERROR", "Invalid payload", status.HTTP_400_BAD_REQUEST)
        data = ser.validated_data
        if "name" in data and data["name"] is not None:
            t.name = data["name"].strip()
        if "description" in data:
            t.description = (data["description"] or "").strip()
        if "structureHint" in data:
            t.structure_hint = (data["structureHint"] or "").strip()
        if "sections" in data and data["sections"] is not None:
            t.sections = data["sections"]
        t.save()
        return Response({"item": _serialize_user_template(t)}, status=status.HTTP_200_OK)

    @extend_schema(
        operation_id="user_templates_delete",
        responses={200: OkResponseSerializer},
    )
    def delete(self, request, id):
        t = self.get_object(request, id)
        if not t:
            return error_response("NOT_FOUND", "Template not found", status.HTTP_404_NOT_FOUND)
        in_use = _template_in_use(request.user, str(t.id))
        if in_use:
            return error_response(
                "CONFLICT",
                "Cannot delete a template that is still referenced by a project",
                status.HTTP_409_CONFLICT,
            )
        t.delete()
        return Response({"ok": True}, status=status.HTTP_200_OK)


def _template_in_use(user, template_uuid: str) -> bool:
    from .models import Project

    ref = f"user:{template_uuid}"
    return Project.objects.filter(owner=user, template=ref).exists()
