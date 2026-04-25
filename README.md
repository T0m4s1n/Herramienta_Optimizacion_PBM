# Herramienta de Optimización PBM

Repositorio con:
- Frontend: Next.js (carpeta `frontend/`)
- Backend: Django REST Framework (carpeta `backend/`)

## Frontend (Next.js)

```bash
cd frontend
npm install
npm run dev
```

Abrir: http://localhost:3000

## Backend (Django)

### 1) Instalar dependencias

```bash
cd backend
python -m venv .venv
```

Activar el entorno virtual:

```bash
# PowerShell
.\.venv\Scripts\Activate.ps1
```

```bash
# macOS/Linux
source .venv/bin/activate
```

Instalar dependencias:

```bash
pip install -r requirements.txt
```

### 2) Variables de entorno (DB)

Por defecto el backend usa PostgreSQL. Opciones:
- `DATABASE_URL` (recomendado), por ejemplo: `postgresql://user:pass@localhost:5432/pbm`
- o variables sueltas: `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`

### 3) Migraciones y servidor

```bash
python manage.py migrate
python manage.py runserver
```

Backend: http://localhost:8000

Documentación OpenAPI:
- Swagger UI: http://localhost:8000/api/docs/
- ReDoc: http://localhost:8000/api/redoc/
- Schema: http://localhost:8000/api/schema/

## Tests unitarios (backend)

Ejecutar tests:

```bash
cd backend
python manage.py test
```

### Coverage (carpeta `coverage/`)

El reporte se genera dentro de `coverage/backend/` (config en `coverage/backend/.coveragerc`).

Desde la raíz del repo (con el entorno virtual activo):

```bash
python -m coverage run --rcfile=coverage/backend/.coveragerc --data-file=coverage/backend/.coverage backend/manage.py test
python -m coverage report --rcfile=coverage/backend/.coveragerc --data-file=coverage/backend/.coverage
python -m coverage html --rcfile=coverage/backend/.coveragerc --data-file=coverage/backend/.coverage -d coverage/backend/html
```

Reporte HTML: `coverage/backend/html/index.html`
