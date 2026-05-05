import os
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from dotenv import dotenv_values

from .ai_config import get_ai_config

# Build paths inside the project like this: BASE_DIR / 'subdir'.
BASE_DIR = Path(__file__).resolve().parent.parent


def _load_env_files() -> None:
    """
    Load .env files without overriding already exported system variables.
    Priority:
    1) Existing OS environment
    2) .env.local
    3) .env
    """
    env_path = BASE_DIR / ".env"
    env_local_path = BASE_DIR / ".env.local"

    merged: dict[str, str] = {}
    if env_path.exists():
        merged.update({k: v for k, v in dotenv_values(env_path).items() if isinstance(k, str) and isinstance(v, str)})
    if env_local_path.exists():
        merged.update({k: v for k, v in dotenv_values(env_local_path).items() if isinstance(k, str) and isinstance(v, str)})

    for key, value in merged.items():
        os.environ.setdefault(key, value)


_load_env_files()


# Quick-start development settings - unsuitable for production
# See https://docs.djangoproject.com/en/5.1/howto/deployment/checklist/

SECRET_KEY = os.getenv("SECRET_KEY", "django-insecure-dev-key")

DJANGO_ENV = os.getenv("DJANGO_ENV", "development").lower()
DEBUG = os.getenv("DJANGO_DEBUG", "1" if DJANGO_ENV != "production" else "0").lower() in ("1", "true", "yes")

os.environ.setdefault("ENVIRONMENT", DJANGO_ENV)
if "test" in sys.argv:
    os.environ["AI_API_KEY"] = "test_dummy_key"
    os.environ["AI_API_URL"] = "https://example.com/v1"
    os.environ["AI_MODEL_NAME"] = "test-model"
    os.environ["AI_TIMEOUT"] = "1000"
    os.environ["AI_RATE_LIMIT"] = "60000"
    os.environ["AI_MAX_TOKENS"] = "128"
    os.environ["AI_TEMPERATURE"] = "0.2"

ALLOWED_HOSTS = [h.strip() for h in os.getenv("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1,.railway.app").split(",") if h.strip()]

_default_cors = "http://localhost:3000,https://herramientaoptimizacionpbm-production.up.railway.app"
CORS_ALLOWED_ORIGINS = [o.strip() for o in os.getenv("CORS_ALLOWED_ORIGINS", _default_cors).split(",") if o.strip()]
GOOGLE_OAUTH_CLIENT_ID = os.getenv("GOOGLE_OAUTH_CLIENT_ID", "").strip()
GOOGLE_OAUTH_CLIENT_SECRET = os.getenv("GOOGLE_OAUTH_CLIENT_SECRET", "").strip()
GITHUB_OAUTH_CLIENT_ID = os.getenv("GITHUB_OAUTH_CLIENT_ID", "").strip()
GITHUB_OAUTH_CLIENT_SECRET = os.getenv("GITHUB_OAUTH_CLIENT_SECRET", "").strip()
_default_oauth_redirects = (
    "http://localhost:3000/auth/callback,"
    "https://herramientaoptimizacionpbm-production.up.railway.app/auth/callback"
)
OAUTH_REDIRECT_URIS = [
    u.strip() for u in os.getenv("OAUTH_REDIRECT_URIS", _default_oauth_redirects).split(",") if u.strip()
]

# Application definition

INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'rest_framework',
    'drf_spectacular',
    'corsheaders',
    'accounts',
    'projects',
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    'django.middleware.security.SecurityMiddleware',
    "whitenoise.middleware.WhiteNoiseMiddleware",
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = "backend.urls"

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.debug',
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = "backend.wsgi.application"


def _database_from_url(database_url: str):
    parsed = urlparse(database_url)
    if parsed.scheme not in ("postgres", "postgresql"):
        raise ValueError("Unsupported DATABASE_URL scheme")

    query = parse_qs(parsed.query)
    options = {}
    sslmode = (query.get("sslmode", [None])[0] or os.getenv("DB_SSLMODE", "")).strip()
    if sslmode:
        options["sslmode"] = sslmode

    return {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": (parsed.path or "").lstrip("/"),
        "USER": parsed.username or "",
        "PASSWORD": parsed.password or "",
        "HOST": parsed.hostname or "",
        "PORT": str(parsed.port or "5432"),
        "OPTIONS": options,
        "CONN_MAX_AGE": int(os.getenv("DB_CONN_MAX_AGE", "60")),
    }


DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
if DATABASE_URL:
    DATABASES = {"default": _database_from_url(DATABASE_URL)}
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": os.getenv("DB_NAME", "pbm"),
            "USER": os.getenv("DB_USER", "pbm_user"),
            "PASSWORD": os.getenv("DB_PASSWORD", "pbm_password"),
            "HOST": os.getenv("DB_HOST", "localhost"),
            "PORT": os.getenv("DB_PORT", "5432"),
            "CONN_MAX_AGE": int(os.getenv("DB_CONN_MAX_AGE", "60")),
        }
    }

if os.getenv("USE_SQLITE_FOR_TESTS", "").lower() in ("1", "true", "yes") or "test" in sys.argv:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
        }
    }

AUTH_PASSWORD_VALIDATORS = [
    {
        'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator',
    },
]


# Internationalization
# https://docs.djangoproject.com/en/5.1/topics/i18n/

LANGUAGE_CODE = 'en-us'

TIME_ZONE = 'UTC'

USE_I18N = True

USE_TZ = True


# Static files (CSS, JavaScript, Images)
# https://docs.djangoproject.com/en/5.1/howto/static-files/

STATIC_URL = 'static/'
STATIC_ROOT = BASE_DIR / "staticfiles"
STATICFILES_STORAGE = "whitenoise.storage.CompressedManifestStaticFilesStorage"

MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"

# Default primary key field type
# https://docs.djangoproject.com/en/5.1/ref/settings/#default-auto-field

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

CORS_ALLOW_ALL_ORIGINS = os.getenv("CORS_ALLOW_ALL_ORIGINS", "1" if DJANGO_ENV != "production" else "0").lower() in (
    "1",
    "true",
    "yes",
)

AUTH_USER_MODEL = "accounts.User"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "accounts.authentication.BearerSessionAuthentication",
    ],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "EXCEPTION_HANDLER": "accounts.exceptions.api_exception_handler",
}

SPECTACULAR_SETTINGS = {
    "TITLE": "PBM Backend API",
    "DESCRIPTION": "Documentación OpenAPI para endpoints /api/*.",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
}

AI_CONFIG = get_ai_config(auto_reload=False)
