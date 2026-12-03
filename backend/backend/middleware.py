from django.http import JsonResponse

HEALTH_PATHS = frozenset({"/api/health", "/api/health/"})


class HealthCheckMiddleware:
    """Responde /api/health antes de que Django valide el Host.

    Los health checks del ALB (AWS) llegan con `Host: <ip-privada-de-la-tarea>`,
    que no está en ALLOWED_HOSTS; sin este atajo Django respondería 400 y el
    target group marcaría la tarea como unhealthy. Debe ir primero en MIDDLEWARE.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.method in ("GET", "HEAD") and request.path in HEALTH_PATHS:
            return JsonResponse({"ok": True})
        return self.get_response(request)
