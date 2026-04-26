import os
import sys
from pathlib import Path

import django
from django.utils.crypto import get_random_string


try:
    BASE_DIR = Path(__file__).resolve().parent.parent
except NameError:
    BASE_DIR = Path.cwd().resolve()

sys.path.insert(0, str(BASE_DIR))


def main():
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "backend.settings")
    django.setup()

    from accounts.models import User
    from projects.models import Project, ProjectRequirements, PrepareJob

    pwd = "TestUser123!"
    email1 = f"seed+{get_random_string(6).lower()}@example.com"
    email2 = f"seed+{get_random_string(6).lower()}@example.com"

    u1 = User.objects.create_user(email=email1, password=pwd, name="SeedUser1")
    u2 = User.objects.create_user(email=email2, password=pwd, name="SeedUser2")

    p1 = Project.objects.create(owner=u1, name="Seed Project 1", template=Project.TEMPLATE_BLANK, status=Project.STATUS_DRAFT)
    p2 = Project.objects.create(owner=u2, name="Seed Project 2", template=Project.TEMPLATE_REPORT, status=Project.STATUS_DRAFT)

    ProjectRequirements.objects.update_or_create(
        project=p1,
        defaults={
            "objetivo": "Objetivo seed",
            "contexto": "Contexto seed",
            "ideas": "Ideas seed",
            "audiencia": "Audiencia seed",
            "tono": "formal",
        },
    )

    PrepareJob.objects.create(project=p1, status=PrepareJob.STATUS_QUEUED, phase=PrepareJob.PHASE_RECEIVE, progress=0, message="En cola")

    print({"users": [email1, email2], "password": pwd, "projects": [str(p1.id), str(p2.id)]})


if __name__ == "__main__":
    main()

