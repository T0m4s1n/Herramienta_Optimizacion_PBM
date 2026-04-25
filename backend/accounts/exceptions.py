from rest_framework import status
from rest_framework.exceptions import AuthenticationFailed, NotAuthenticated, NotFound, ValidationError
from rest_framework.response import Response
from rest_framework.views import exception_handler


def api_exception_handler(exc, context):
    if isinstance(exc, (AuthenticationFailed, NotAuthenticated)):
        return Response(
            {"error": {"code": "UNAUTHORIZED", "message": "Unauthorized"}},
            status=status.HTTP_401_UNAUTHORIZED,
        )

    if isinstance(exc, ValidationError):
        return Response(
            {"error": {"code": "VALIDATION_ERROR", "message": "Validation error"}},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if isinstance(exc, NotFound):
        return Response(
            {"error": {"code": "NOT_FOUND", "message": "Not found"}},
            status=status.HTTP_404_NOT_FOUND,
        )

    return exception_handler(exc, context)

