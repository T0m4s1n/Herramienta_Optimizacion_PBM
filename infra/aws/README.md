# Wordy en AWS

Infraestructura como código (CloudFormation) y despliegue continuo (GitHub Actions)
para sacar Wordy de Railway y llevarlo a AWS.

```mermaid
flowchart LR
  user((Usuarios)) -->|wordy.lat / www| alb
  user -->|api.wordy.lat| alb
  subgraph VPC["VPC 10.40.0.0/16 (2 AZ)"]
    alb[ALB HTTPS<br/>idle 600 s para SSE]
    subgraph pub["Subredes públicas"]
      fe[ECS Fargate<br/>frontend Next.js]
      be[ECS Fargate<br/>backend Django/gunicorn]
      jobs[Tareas one-off<br/>migrate · db-import]
    end
    subgraph priv["Subredes privadas"]
      rds[(RDS PostgreSQL 18)]
    end
    alb -->|default| fe
    alb -->|host api.*| be
    be --> rds
    jobs --> rds
  end
  be -->|task role, VPC endpoint| s3[(S3 media)]
  sm[Secrets Manager] -.-> fe & be & jobs
  gh[GitHub Actions<br/>OIDC] -->|push imagen| ecr[ECR]
  gh -->|cloudformation deploy| alb
```

| Pieza | Railway hoy | AWS |
|---|---|---|
| Backend | servicio Railpack + `railway.json` | ECS Fargate, imagen `backend/Dockerfile` |
| Frontend | servicio Railpack (`next start`) | ECS Fargate, imagen `frontend/Dockerfile` (Next standalone) |
| Base de datos | Postgres de Railway | RDS PostgreSQL 18, subred privada, backups 1 día (Free Plan; 7 en Paid) |
| Uploads | filesystem efímero o R2 | S3 privado + URLs firmadas, credenciales vía IAM task role |
| Secretos | variables de Railway | Secrets Manager (`wordy/prod/app`, `wordy/prod/db`) |
| Migraciones | al arrancar el contenedor | tarea ECS separada en el pipeline, **antes** del rolling update |
| Deploy | push → Railway | push a `develop` → GitHub Actions → ECR + CloudFormation |

## Archivos

```
infra/aws/
├── cloudformation/
│   ├── bootstrap.yaml     # una vez, a mano: ECR, secretos, OIDC de GitHub, roles del pipeline
│   └── app.yaml           # lo despliega el pipeline: VPC, ALB, ECS, RDS, S3, logs
├── config/production.params   # parámetros no secretos (dominios, tamaños, modelo IA…)
└── scripts/
    ├── bootstrap.ps1          # despliega bootstrap.yaml e imprime las variables para GitHub
    ├── set-app-secrets.ps1    # copia secretos de un .env local a Secrets Manager
    ├── migrate.sh             # (pipeline) corre `manage.py migrate` como tarea ECS
    └── ecs-run-task.sh        # (pipeline) lanza una tarea, espera, muestra logs, propaga el exit code
.github/workflows/
├── deploy-aws.yml         # push a develop: tests → build → migraciones → deploy
└── db-import-aws.yml      # manual: copia la DB de Railway a RDS
```

## Pipeline (`deploy-aws.yml`)

En cada push a **`develop`** que toque `backend/`, `frontend/` o `infra/aws/`:

1. **Tests backend** (`python manage.py test`, SQLite). Si fallan, no se despliega nada.
2. **Build** de las dos imágenes en paralelo, etiquetadas con el SHA del commit, y push a ECR (caché de capas de GitHub).
3. **Migraciones**: clona la task definition del backend con la imagen nueva y la corre con `migrate`. Si una migración falla, el deploy se detiene y sigue sirviendo la versión anterior.
4. **`cloudformation deploy`** con `ImageTag=<sha>` y los valores de `config/production.params`. ECS hace rolling update (mínimo 100 % sano) con *circuit breaker*: si las tareas nuevas no pasan el health check, vuelve solo a la versión anterior.

También se puede lanzar a mano (Actions → *Deploy AWS* → *Run workflow*), con opción de saltar migraciones.
Para cambiar infraestructura (más CPU, otro modelo de IA, Multi-AZ…) edita `config/production.params` o `app.yaml` y haz push.

> Las migraciones corren mientras la versión vieja sigue sirviendo: deben ser compatibles hacia atrás
> (añadir columnas nullable o con default; borrar o renombrar en dos despliegues).

GitHub entra a AWS por **OIDC**: no hay access keys guardadas. El rol `wordy-prod-github-deploy`
solo acepta tokens del environment `production` del repo `T0m4s1n/Herramienta_Optimizacion_PBM`,
y solo puede subir imágenes a los dos repos ECR, correr tareas en el cluster y actualizar el stack
`wordy-prod-app` (a través del rol `wordy-prod-cfn-exec`).

## Costo estimado (us-east-1, 24/7)

| Recurso | USD/mes aprox. |
|---|---|
| ALB | 18–22 |
| Fargate backend (0.5 vCPU / 1 GB) | 18 |
| Fargate frontend (0.25 vCPU / 1 GB) | 11 |
| RDS db.t4g.micro + 20 GB gp3 + backups | 14 |
| IPv4 públicas (ALB + tareas) | 15 |
| Secrets Manager, CloudWatch Logs, ECR, S3 | 4–6 |
| **Total** | **~80–85** |

No hay NAT Gateway (ahorra ~33 USD/mes): las tareas viven en subredes públicas con IP pública,
pero sus security groups solo aceptan tráfico del ALB. RDS está en subredes privadas sin salida a internet.
Multi-AZ en RDS duplica su costo; actívalo con `DbMultiAz=true` cuando haga falta.

## Puesta en marcha (una vez)

### 0. Requisitos en tu máquina

```powershell
winget install Amazon.AWSCLI
```

```powershell
aws configure
```

Usa un usuario/rol con permisos de administrador solo para este bootstrap. Las credenciales que hay
hoy en `~/.aws/credentials` están **inválidas** (`InvalidClientTokenId`): genera unas nuevas.
Opcional: `gh` (GitHub CLI) autenticado contra el repo principal para que el script cree las variables.

### 1. Stack base

```powershell
.\infra\aws\scripts\bootstrap.ps1 -Region us-east-1 -ConfigureGitHub
```

Crea los repos ECR, los secretos, el proveedor OIDC y los roles. Con `-ConfigureGitHub` también crea las
variables en GitHub (necesita **admin** del repo); sin él, las imprime para que un admin las ponga en
*Settings → Secrets and variables → Actions → Variables* (variables de **repo**, no de environment:
el `if` de los jobs no ve las de environment):
`AWS_REGION`, `AWS_DEPLOY_ROLE_ARN`, `AWS_CFN_EXECUTION_ROLE_ARN`, `NEXT_PUBLIC_PBM_API_BASE`
(y opcionalmente `NEXT_PUBLIC_GOOGLE_OAUTH_CLIENT_ID`, `NEXT_PUBLIC_GITHUB_OAUTH_CLIENT_ID`,
`NEXT_PUBLIC_OAUTH_REDIRECT_URI`).

Mientras `AWS_DEPLOY_ROLE_ARN` no exista, los pushes a `develop` solo corren los tests; build y deploy
se saltan. El environment `production` lo crea GitHub solo en el primer run que lo use.

Recomendado: en el environment `production` limita los despliegues a la rama `develop`
(*Deployment branches*) y, si quieres aprobación manual, añade *Required reviewers*.

### 2. Secretos

Crea `backend\.env.production` (no se sube a git: `.env*` está ignorado) con lo que tengas en Railway:

```
AI_API_KEY=...
GOOGLE_OAUTH_CLIENT_SECRET=...
GITHUB_OAUTH_CLIENT_SECRET=...
SEMANTIC_SCHOLAR_API_KEY=...
SECRET_KEY=...                # opcional: reutiliza el de Railway; si no, queda uno generado
SOURCE_DATABASE_URL=postgresql://...   # DATABASE_PUBLIC_URL de Railway, para el paso 5
```

```powershell
.\infra\aws\scripts\set-app-secrets.ps1 -EnvFile backend\.env.production
```

Reutilizar el `SECRET_KEY` de Railway no es obligatorio (las sesiones son tokens en la DB, no firmas),
pero evita sorpresas con cualquier dato firmado.

### 3. Primer despliegue

Haz push a `develop` en el repo principal. El primer
run crea todo el stack `wordy-prod-app` (~15–20 min; RDS es lo más lento) y luego corre las migraciones.

Mientras no haya certificado, `CertificateArn` está vacío y el ALB sirve solo HTTP en su DNS
(output `LoadBalancerDnsName`). Para probar el backend antes de mover DNS:

```powershell
curl.exe -H "Host: api.wordy.lat" http://<LoadBalancerDnsName>/api/health
```

### 4. Certificado HTTPS

```powershell
aws acm request-certificate --region us-east-1 --domain-name wordy.lat --subject-alternative-names www.wordy.lat api.wordy.lat --validation-method DNS
```

Mira los registros CNAME de validación en la consola de ACM (o con `aws acm describe-certificate`),
créalos en tu proveedor de DNS y espera el estado `ISSUED`. Luego pon el ARN en
`config/production.params` (`CertificateArn=arn:aws:acm:...`) y haz push: el ALB pasa a HTTPS con
redirección 80 → 443.

### 5. Migrar los datos de Railway

1. Pon Railway en modo solo lectura o avisa una ventana de mantenimiento (lo que se escriba después no se copia).
2. Comprueba que `wordy/prod/db-import` tiene `SOURCE_DATABASE_URL` (paso 2).
3. Actions → **DB import Railway → AWS** → *Run workflow* → escribe `importar`.

Corre `pg_dump` desde Railway y `pg_restore --clean` en RDS dentro de una tarea Fargate (RDS no es
accesible desde fuera de la VPC), muestra el conteo de filas por tabla y aplica las migraciones que falten.
La imagen usa el cliente de Postgres 18 (igual que Railway): si el Postgres de Railway sube de versión mayor, cambia `DbImportImage` y `DbEngineVersion`.

**Media**: si Railway guardaba uploads en su filesystem, se perdían en cada redeploy y no hay nada que
copiar. Si usabas R2, cópialo a S3 (p. ej. `rclone sync r2:<bucket> s3:wordy-prod-media-<cuenta>`).

### 6. Cambiar el DNS

| Registro | Apunta a |
|---|---|
| `api.wordy.lat` CNAME | `LoadBalancerDnsName` |
| `www.wordy.lat` CNAME | `LoadBalancerDnsName` |
| `wordy.lat` (apex) | ALIAS/ANAME/CNAME-flattening al ALB (Cloudflare lo soporta; en Route 53, registro Alias) |

Después:
- Google y GitHub OAuth: añade `https://wordy.lat/auth/callback` (y `www`) como redirect URI.
- Verifica login, 2FA, chat IA (SSE), prepare, subida de imágenes y exportación DOCX.
- Deja Railway apagado unos días como respaldo antes de borrarlo.

## Operación

Logs en vivo:

```powershell
aws logs tail /ecs/wordy-prod/backend --follow
```

Shell en el contenedor (requiere el [Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html)):

```powershell
aws ecs execute-command --cluster wordy-prod --container backend --interactive --command "python manage.py createsuperuser" --task <task-id>
```

Forzar reinicio (p. ej. tras cambiar un secreto):

```powershell
aws ecs update-service --cluster wordy-prod --service backend --force-new-deployment
```

Rollback: `git revert` del commit y push (el pipeline redespliega la versión anterior). Si las tareas
nuevas no arrancan, ECS hace rollback solo y el run falla en el paso de CloudFormation.

## Cosas a tener en cuenta

- **Jobs en hilos**: prepare y los mensajes `?async=1` siguen corriendo en hilos dentro de gunicorn
  (igual que en Railway). Cada deploy reinicia las tareas y corta los jobs en curso. La salida limpia
  es moverlos a una cola (SQS + worker ECS) más adelante.
- **Health check**: `backend/backend/middleware.py` responde `/api/health` antes de validar el `Host`,
  porque el ALB lo llama con la IP de la tarea. El resto de rutas sigue exigiendo `DJANGO_ALLOWED_HOSTS`.
- **RDS** tiene *deletion protection* y snapshot al borrar. Si el **primer** despliegue falla, el stack
  queda en `ROLLBACK_COMPLETE` (o `ROLLBACK_FAILED` por la protección): bórralo desde la consola
  (desactivando la protección de la instancia) y vuelve a correr el workflow.
- La contraseña de RDS (`wordy/prod/db`) **no rota sola**: rotarla corta conexiones activas. Si la rotas,
  fuerza un nuevo deployment del backend.
- Las variables `NEXT_PUBLIC_*` se incrustan en el build: cambiarlas en GitHub requiere un nuevo deploy.
