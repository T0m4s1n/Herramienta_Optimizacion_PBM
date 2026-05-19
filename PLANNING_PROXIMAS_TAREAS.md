# Planning — Próximas tareas Wordy

Las tareas se dividen en dos categorías: **independientes** (pueden empezar en cualquier orden, sin bloqueos entre sí) y **dependientes** (secuencia fija, cada una habilita la siguiente).

---

## TAREAS INDEPENDIENTES

Pueden atacarse en paralelo o en cualquier orden. No desbloquean ni bloquean a las dependientes.

---

### Estilos del flujo 2FA

**Problema:** las pantallas `/login/verify`, `/login/recover` y `/cuenta/seguridad` quedaron con estilos provisionales que no coinciden con el design system de las demás vistas de auth.

**Archivos:**
- `frontend/app/login/verify/page.tsx`
- `frontend/app/login/recover/page.tsx`
- `frontend/app/(workspace)/cuenta/seguridad/page.tsx`
- `frontend/components/auth/OtpInput.tsx`
- `frontend/components/auth/TwoFactorEnrollWizard.tsx`
- `frontend/components/auth/BackupCodesPanel.tsx`

**Plan:**
1. Auditar `/login/page.tsx` para extraer el patrón visual canónico (layout dos columnas, tipografía Poppins, paleta `#185ABD`, ilustración derecha).
2. Aplicar el mismo wrapper a `/login/verify` y `/login/recover` (panel derecho con mensaje contextual: "Seguridad", "Recuperar acceso").
3. `OtpInput`: 6 cajas separadas con `border-[#D1D1D1]`, focus ring `primary`, estado de error rojo, animación al completar.
4. `TwoFactorEnrollWizard`: pasos con stepper visual (1→2→3→4→5), QR centrado en marco de `rounded-2xl`, secret manual en `font-mono` con botón copiar.
5. `BackupCodesPanel`: grid 2x4, fuente monoespaciada, botones "Copiar todos" y "Descargar .txt" con iconos `Copy`/`Download`.
6. `/cuenta/seguridad`: cardClass igual al resto de `cuenta/ajustes/*`, estados activo/inactivo con badges de color.

**Criterio:** las 3 vistas se ven y respiran igual que `/login` y `/cuenta/ajustes`.

---

### Header del editor (z-index)

**Problema:** la barra superior con opciones del documento queda debajo del editor; no se puede interactuar con ella.

**Archivos:**
- `frontend/editor/workspace/ProjectEditorWorkspaceV2.tsx` (sticky/z-index actuales en líneas 581, 639, 642 usan `z-40`)
- Buscar el componente del header (`EditorHeader` o equivalente)

**Plan:**
1. Identificar el wrapper del header de opciones (probablemente en `frontend/editor/nav/` o como subcomponente del workspace).
2. Establecer jerarquía de z-index documentada:
   - `z-50`: modales y dropdowns globales
   - `z-45`: header del documento (toolbar de opciones) ← **subir aquí**
   - `z-40`: chat dock y sidebar derecha
   - `z-30`: overlay móvil
   - `z-20`: editor canvas
3. El header debe ser `sticky top-0` con `backdrop-blur` y `bg-white/95` para que el contenido del editor scrollee debajo sin tapar.
4. Verificar que el dropdown de "exportar"/"compartir" abra hacia abajo con `z-50`.

**Criterio:** abrir el editor en una ventana de 1280×720; el header siempre visible, dropdowns por encima del canvas.

---

### IA sin `thinking` en chat y selección (latencia)

**Problema:** `chat_completion_reasoning_with_tools` y `reasoning_completion` envían `"thinking": {"type": "enabled"}` + `reasoning_effort` siempre. Para chat y operaciones de selección (cortar/expandir) eso añade 5-15s de latencia innecesaria.

**Archivos:**
- `backend/projects/ai_provider.py` (líneas 125, 134-135, 251-253, 333-335)
- `backend/projects/ai_views.py` — endpoints chat, selección, autofill
- `backend/projects/ai_messages.py`

**Plan:**
1. En `ai_provider.py`, ya existe el path `chat_completion_stream` sin reasoning (línea 292). Confirmar que es lo que usa chat.
2. Auditar los endpoints en `ai_views.py` y mapear cada uno:
   | Endpoint | ¿Usar thinking? |
   |---|---|
   | Chat con asistente | **No** (latencia) |
   | Inline edit (cortar, expandir, reescribir, traducir) | **No** |
   | Autofill / FIM | **No** |
   | Generación inicial de documento (prepare jobs) | **Sí** (calidad > latencia) |
   | Análisis estructural / sugerencias | **Sí** |
3. Cambiar la llamada de chat/selección a `chat_completion_stream` (sin `reasoning_effort`) o pasar `reasoning_effort=None` explícitamente.
4. Para `chat_completion_reasoning_with_tools`: añadir parámetro `use_thinking: bool = True` que cuando es False omite `payload["thinking"]` y `payload["reasoning_effort"]` pero mantiene el `tools` schema.
5. Actualizar tests en `test_ai_provider.py` para cubrir ambos modos.

**Criterio:** mensaje en chat responde con primer token en <2s; reescribir un párrafo seleccionado <3s.

---

### Imágenes pegadas en el editor → R2 persistente ✅ **(hecha)**

**Estado:** Implementado. Paste/upload vía `handleImageUpload` → `POST /api/projects/<id>/assets`; mapa `_wordyMedia` en `editorDocumentPm`; rehidratación en `frontend/lib/editor/superdocImageMedia.ts`; export DOCX con `/raw?inline=1` + `superdocExportMedia.ts`. Pendiente opcional del plan original: migración legacy `data:image/...` y dedup SHA-256.

**Problema (resuelto):** SuperDoc permite pegar imágenes en el editor; la imagen aparece, se puede mover, redimensionar y ajustar dentro del documento gracias al propio editor. **Pero al recargar la página, el placeholder de la imagen sigue ahí (el nodo en el doc), mientras que el binario en sí se pierde** — la imagen aparece rota porque el `src` apunta a un blob URL local o a un base64 inline que no persistió.

**Archivos:**
- `frontend/editor/workspace/ProjectEditorWorkspaceV2.tsx` (handler de paste/drop + interceptor de inserción de imagen del propio SuperDoc)
- Plugin/extension de SuperDoc para imágenes (ver si expone hooks `onImageInsert` o similar; si no, interceptar antes de que SuperDoc cree el nodo)
- Backend ya tiene `POST /api/projects/<id>/assets` listo (es exactamente el endpoint que se necesita).
- `frontend/lib/projects.ts` o equivalente (cliente del endpoint assets)

**Plan:**
1. Aprovechar `POST /api/projects/<id>/assets` que ya sube a R2 (backend listo, 0 cambios).
2. **El editor SuperDoc maneja el paste / drop / resize de la imagen** — eso se respeta. Lo único que se intercepta es el momento entre "el usuario pegó la imagen" y "SuperDoc inserta el nodo en el doc": en lugar de dejar que el nodo quede con `src=blob:...` o base64, hay que:
   - Subir el blob al backend.
   - Reemplazar el `src` del nodo por la URL del endpoint proxy del backend antes (o inmediatamente después) de que SuperDoc lo persista.
3. Hooks de SuperDoc a investigar (uno de estos suele existir en editores basados en ProseMirror):
   - `transformPasted` / `handlePaste` para interceptar el clipboard.
   - `nodeViews.image` para reemplazar la representación.
   - Plugin de "upload images" oficial de SuperDoc/Tiptap si está disponible.
4. Flujo concreto:
   - Cuando SuperDoc detecta un blob de imagen entrante:
     - **Optimista:** insertar nodo con `src=blob:...` (lo que ya hace) para que el usuario vea la imagen al instante y pueda moverla/redimensionarla.
     - En paralelo, `await uploadAsset(projectId, blob)` → recibe `{id, url}` donde `url = /api/projects/.../assets/<id>/raw`.
     - Una vez recibido, mutar el nodo del editor: cambiar el `src` del nodo de imagen del blob URL al `url` del proxy (esa mutación se persiste con el resto del doc).
     - Si la subida falla: marcar el nodo en rojo + toast de error + botón "reintentar subida". No eliminar el nodo (el usuario podría haber escrito alrededor).
5. Confirmar que el `<img src="/api/.../raw">` no caduca porque el endpoint `/raw` redirige cada vez a una signed URL nueva (ya está implementado).
6. Validaciones cliente: tamaño máximo 10MB, mime types `image/png|jpeg|webp|gif` (alinea con el backend).
7. Migración de imágenes legacy: documentos creados antes de este fix tienen `src=data:image/...` inline. Script de migración opcional que recorre documentos viejos, sube los inline a R2 y reemplaza los `src`.
8. Bonus: deduplicación opcional con hash SHA-256 del blob para no subir la misma imagen 2 veces.

**Criterio:** copiar imagen de Chrome → pegar en editor → moverla, redimensionarla, alinearla → guardar (autosave) → recargar página → la imagen sigue visible exactamente como quedó, con el mismo tamaño y posición.

---

## TAREAS DEPENDIENTES

Secuencia fija. Cada tarea desbloquea a la siguiente; no se puede saltar pasos.

---

### 1 — Plantilla de tesis con contexto enriquecido por sección

**Problema:** la plantilla `thesis` en `templates.py` solo guarda títulos. La IA solo tiene como contexto el título de la sección, no qué se debe poner ahí.

**Archivos:**
- `backend/projects/templates.py`
- `backend/projects/template_refs.py`
- `backend/projects/models.py` (modelo `ProjectSection` ya existe; verificar si tiene campo `description`/`guidelines`)
- Nueva migración si hay que añadir campos

**Plan:**
1. Migrar `TEMPLATES` de `list[str]` a `list[dict]`:
   ```python
   "thesis": [
       {
           "title": "PLANTEAMIENTO DEL PROBLEMA",
           "description": "Define el problema central que aborda la tesis.",
           "guidelines": "Estructura: (1) contexto general, (2) síntomas observables, (3) pregunta de investigación. Extensión: 2-3 páginas. Tono académico, evita primera persona.",
           "min_words": 600,
           "required": True
       },
       ...
   ]
   ```
2. Las secciones de tesis a redefinir con guías:
   - PORTADA — datos institucionales, formato APA
   - INTRODUCCIÓN — contextualización, propósito, organización del documento
   - PLANTEAMIENTO DEL PROBLEMA — contexto + síntomas + pregunta
   - JUSTIFICACIÓN — relevancia académica, práctica y social
   - OBJETIVOS — uno general + 3-5 específicos en verbo infinitivo (taxonomía de Bloom)
   - MARCO TEÓRICO — antecedentes + bases teóricas + marco conceptual
   - METODOLOGÍA — enfoque, tipo, diseño, población, instrumentos, procedimiento
   - RESULTADOS — presentación neutral con tablas/figuras
   - CONCLUSIONES — respuesta a la pregunta + limitaciones + futuras líneas
   - REFERENCIAS — formato APA 7
3. `ProjectSection` debe persistir el `description` y `guidelines` heredados de la plantilla.
4. La función que arma el system prompt para `prepare_job` debe inyectar `description + guidelines` por cada sección, no solo el título.
5. Frontend: mostrar las `guidelines` como tooltip o panel lateral cuando el usuario está en una sección.

**Criterio:** crear un proyecto thesis, abrir sección "JUSTIFICACIÓN", pedirle a la IA "genera el contenido" → genera 3 párrafos cubriendo relevancia académica, práctica y social.

---

### 2 — Referencias funcionales (APA 7)

> **Depende de:** ninguna anterior, pero debe estar lista antes de la Tarea 3 (el tool `add_reference` la consume).

**Problema:** la sección Referencias hoy es texto plano sin estructura ni validación.

**Archivos:**
- Nuevo: `backend/projects/references.py` (modelo + validación)
- `backend/projects/models.py` (nuevo modelo `Reference`)
- Nueva migración
- `frontend/editor/workspace/ProjectEditorWorkspaceV2.tsx` (UI de gestión de referencias)
- Nuevo: `frontend/components/editor/ReferencesPanel.tsx`

**Plan:**
1. Modelo `Reference`:
   ```python
   class Reference(models.Model):
       project = FK(Project)
       ref_type = Choice(BOOK|ARTICLE|WEB|THESIS|CONFERENCE)
       authors = JSONField  # [{first, last, initials}]
       year = IntField
       title = CharField
       container = CharField  # journal | book | website
       publisher = CharField
       volume / issue / pages / url / doi (opcionales según ref_type)
       created_at, updated_at
   ```
2. Endpoint CRUD: `POST/GET/PATCH/DELETE /api/projects/<id>/references`.
3. Formato APA generado dinámicamente desde los campos:
   - Libro: `Apellido, N. (Año). Título en cursiva. Editorial.`
   - Artículo: `Apellido, N. (Año). Título. Revista, V(N), pp-pp. https://doi.org/...`
   - Web: `Apellido, N. (Año, Mes Día). Título. Sitio. URL`
4. En el editor: cuando el usuario inserta una cita inline `(Autor, Año)`, autocompletar desde las referencias existentes.
5. Sección "REFERENCIAS" en el documento se renderiza desde `Reference` (no se edita texto plano).
6. Tool `add_reference` de la Tarea 3 crea filas en este modelo, no inserta texto.

**Criterio:** crear una referencia tipo "artículo"; aparece formateada en APA en la sección Referencias; usarla inline en otra sección como `(García, 2023)` y la cita queda enlazada.

---

### 3 — Generación nativa en normas APA + tools para reformatear

> **Depende de:** Tarea 1 (plantilla enriquecida) y Tarea 2 (modelo Reference y tool `add_reference`).

**Problema:** la IA genera texto pero no estructura nada según APA 7. Hay que cubrir **dos caminos**:
- **(a) Generación nativa APA:** desde el primer prompt (prepare_job, autofill por sección, generación inicial de tesis), el output ya cumple normas APA (niveles de heading, citas en texto, formato de tablas/figuras, sangría, estilo académico). No es un post-proceso, es la salida por defecto.
- **(b) Reformateo posterior:** el usuario selecciona texto plano ya escrito (suyo o pegado de otra fuente) y la IA tiene tools que reformatean a APA sin tocar el contenido.

**Archivos:**
- `backend/projects/ai_provider.py` (definiciones de tools)
- `backend/projects/ai_views.py` (parsear tool_calls y aplicar al documento)
- `backend/projects/ai_messages.py` (system prompts con reglas APA inyectadas)
- `backend/projects/prepare_jobs.py` (la generación inicial usa el mismo system prompt APA)
- Nuevo: `backend/projects/apa_rules.py` (constantes APA: márgenes 2.54cm, fuente Times New Roman 12 o Arial 11, interlineado 2.0, sangría 1.27cm primera línea, niveles de heading)
- Exportador DOCX (`backend/projects/project_export_views.py`) — aplicar las mismas reglas al export

**Plan — Camino (a): generación nativa APA:**
1. `apa_rules.py` centraliza las reglas en un dict consumido por: (i) el system prompt de toda generación, (ii) el exportador DOCX, (iii) el frontend para renderizar correctamente.
2. El system prompt base de **toda** llamada de generación (no solo "formatear") incluye un bloque "REGLAS APA 7 OBLIGATORIAS":
   - Encabezados de nivel 1: centrado, negrita, mayúsculas estilo título.
   - Encabezados de nivel 2: alineado izq., negrita, mayúsculas estilo título.
   - Encabezados de nivel 3: alineado izq., negrita cursiva.
   - Encabezados de nivel 4 y 5: sangría + negrita / negrita cursiva, termina en punto.
   - Citas <40 palabras: en línea con comillas + `(Autor, año, p. XX)`.
   - Citas ≥40 palabras: bloque sangrado 1.27cm sin comillas, punto antes de la cita.
   - Tablas y figuras: numeradas, título en cursiva, nota debajo.
   - Tono académico: tercera persona impersonal, conectores formales, evitar coloquialismos.
3. La IA emite tool_calls (en vez de Markdown libre) durante la generación. El handler aplica los nodos al ProseMirror doc directamente — el resultado nace ya estructurado.
4. Frase de cierre del system prompt: "No devuelvas texto sin estructurar. Cuando insertes un heading, cita, tabla o figura, **siempre** usa la tool correspondiente".

**Plan — Camino (b): tools de reformateo on-demand:**
5. Definir el set de tools compartido entre (a) y (b):
   - `apply_heading_level(section_id, level: 1|2|3|4|5, text)` — niveles APA.
   - `insert_citation(author, year, page?)` — formato `(Autor, año, p. XX)`.
   - `add_reference(type, authors, year, title, ...)` — añade a la sección Referencias (consume modelo de Tarea 2).
   - `format_block_quote(text)` — citas >40 palabras, sangría especial.
   - `insert_table(caption, headers, rows)` — Tabla N. + título cursiva.
   - `insert_figure(caption, asset_id)` — Figura N. + nota.
   - `reformat_paragraph_to_apa(section_id, paragraph_id)` — toma un párrafo existente y le aplica estilo APA (sangría, conectores, tercera persona si es posible).
6. El handler en `ai_views.py` recibe los tool_calls del stream y los aplica al ProseMirror doc del proyecto. Mutaciones idempotentes para tolerar reintentos.
7. Acción de UI "Reformatear según APA" en el menú de selección del editor → dispara un prompt específico que llama solo a las tools de reformateo sin re-generar contenido.

**Criterio (a):** crear un proyecto thesis y generar la sección "Marco Teórico" → el output ya viene con heading nivel 1 centrado en negrita, párrafos con sangría primera línea, 2-3 citas en texto `(Autor, año)` enlazadas a Referencias, sin necesidad de pulsar nada.

**Criterio (b):** pegar un párrafo de Wikipedia en una sección, seleccionarlo, ejecutar "Reformatear según APA" → la IA emite 3-5 tool_calls que aplican sangría, convierten primera persona a tercera y añaden citas placeholder si detecta afirmaciones que requieren fuente.

---

### 4 — Mejorar generación tipo tesis (prompts + estructura)

> **Depende de:** Tarea 1 (plantilla enriquecida), Tarea 2 (referencias), Tarea 3 (tools APA y `apa_rules.py`).

**Problema:** el documento generado no parece una tesis real (falta cohesión entre secciones, tono académico, referencias cruzadas).

**Archivos:**
- `backend/projects/prepare_jobs.py` (orquestador de generación)
- `backend/projects/ai_messages.py` (prompts)
- `backend/projects/apa_rules.py` (compartido con Tarea 3)

**Plan:**
1. Reescribir el system prompt de `prepare_job` para tesis:
   - Identidad: "Eres un asistente de redacción académica nivel maestría en investigación cualitativa/cuantitativa".
   - Estilo: tercera persona impersonal, conectores académicos ("se observa que", "de acuerdo con", "en consecuencia"), evitar coloquialismos.
   - Coherencia: cada sección debe referenciar conceptos definidos en secciones previas.
2. Estrategia multi-paso (en vez de generar todo en un solo prompt):
   - **Paso 1:** generar el "esqueleto narrativo" (1 párrafo por sección con los puntos clave).
   - **Paso 2:** para cada sección, expandir el esqueleto a contenido completo usando las `guidelines` de Tarea 1.
   - **Paso 3:** pase final de "coherencia": detectar términos definidos en secciones tempranas y reforzar uso en posteriores.
3. Citas: la IA debe invocar `insert_citation` cuando emite afirmaciones que requerirían fuente; al final agrega referencias placeholder reales que el usuario complete.
4. Tablas y figuras se numeran globalmente con `insert_table`/`insert_figure`.

**Criterio:** generar una tesis de prueba sobre un tema cualquiera; un evaluador externo no debe poder distinguirla de un borrador humano en el primer vistazo.

---

### 5 — Anexos: subida durante creación del proyecto + scrape + persistencia en R2

> **Depende de:** Tarea 3 (APA context injection en prepare_job) y Tarea 4 (integración con generación multi-paso).

**Problema:** no hay forma de adjuntar PDFs/DOCX/TXT como contexto al momento de generar el documento, ni de visualizarlos como anexos del documento final. El flujo correcto es:
1. El usuario está en el formulario de "nuevo proyecto" (donde pide tema, audiencia, contexto general).
2. Ahí mismo puede arrastrar/subir archivos (PDF, DOCX, TXT) que la IA debe leer como referencia base.
3. Los archivos se scrapean en el backend; el texto extraído viaja al frontend.
4. Al crear el `prepare_job`, el frontend adjunta los textos extraídos al payload como contexto adicional de anexos.
5. **Solo si el scrapeo fue exitoso**, el archivo se sube al R2 del usuario y se persiste como `ProjectAnnex` del proyecto.
6. Hay que pensar bien los casos donde la generación se cancela, falla o queda colgada — los archivos guardados no deben quedar huérfanos.

**Archivos:**
- `backend/projects/models.py` (nuevo modelo `ProjectAnnex` — separado de `ProjectAsset` que es solo imágenes)
- Nuevo: `backend/projects/annex_views.py`
- Nuevo: `backend/projects/scraper.py` (extracción de texto de PDF/DOCX/TXT)
- `backend/projects/prepare_jobs.py` (consumir el texto extraído como contexto)
- `backend/projects/urls.py`
- `backend/requirements.txt` (`pypdf` + `python-docx` — el repo ya usa `python-docx` para export)
- `frontend/lib/annexes.ts` (cliente API nuevo)
- `frontend/components/projects/AnnexUploadStep.tsx` (UI en el formulario de creación)
- `frontend/components/editor/AnnexesPanel.tsx` (UI en el editor para listar/gestionar)

**Plan:**

#### Diseño de dos endpoints (scrape + persist)

**Endpoint 1 — Scrape efímero (sin guardar):** `POST /api/projects/scrape-annex`
- Multipart, recibe el archivo.
- Lo guarda en un buffer temporal (NO en R2 todavía).
- Lo scrapea (PDF/DOCX/TXT/MD).
- Devuelve `{ ok: true, extracted_text, original_name, mime_type, size_bytes, page_count, temp_id }` donde `temp_id` es un identificador del blob temporal.
- Si el scrape falla: `{ ok: false, reason }` y descarta el blob.
- El blob temporal tiene TTL de **30 minutos** (limpieza por cron o expiración explícita).

**Endpoint 2 — Confirm + persist:** se llama implícitamente cuando el frontend crea el `prepare_job`. El payload del job incluye `annex_temp_ids: [...]`. El backend:
- Valida que los `temp_id` existan y no hayan expirado.
- Por cada uno, sube el blob al R2 del usuario y crea el `ProjectAnnex` asociado al proyecto recién creado.
- Si la subida a R2 falla para alguno: el job se aborta, los que sí subieron se borran (transaccional).

#### Modelo `ProjectAnnex`

```python
class ProjectAnnex(models.Model):
    id = UUIDField(pk)
    project = FK(Project, on_delete=CASCADE, related_name='annexes')
    file = FileField  # va a R2 vía MEDIA_STORAGE
    original_name = CharField
    mime_type = CharField
    size_bytes = IntField
    extracted_text = TextField  # contenido scrapeado para la IA
    page_count = IntField(null=True)
    include_in_context = BooleanField(default=True)  # toggle "usar como contexto IA"
    uploaded_by = FK(User)
    created_at
```

#### Scraper (`scraper.py`)

- PDF → `pypdf.PdfReader`, concatenar `page.extract_text()`.
- DOCX → `docx.Document(...)`, recorrer `paragraphs` + `tables`.
- TXT/MD → leer directo con detección de encoding (utf-8 con fallback latin-1).
- Limit: 200k chars máximo (truncar con aviso). Guardar el texto en `extracted_text`.
- Validaciones: max 20 MB por archivo, mime types whitelist.

#### Almacenamiento temporal

Dos opciones, elegir según infraestructura:
- **Opción A (recomendada):** carpeta `MEDIA_ROOT/tmp/annexes/<temp_id>/` con archivo + metadata JSON. Cron limpia los >30min.
- **Opción B:** Redis con TTL 30min y blob en base64 (más rápido pero gasta RAM).

#### Casos borde

| Caso | Comportamiento |
|---|---|
| Scrape OK pero usuario nunca crea el job | TTL expira a los 30 min → blob temporal se borra del filesystem, nunca toca R2. Sin huérfanos. |
| Scrape OK, usuario crea el job, job se cancela antes de terminar | Los `ProjectAnnex` ya fueron creados y subidos a R2 — quedan asociados al proyecto (que también existe, en estado `cancelled`). El usuario decide si conservar el proyecto o eliminarlo (signal de delete borra los annexes en R2). |
| Scrape OK, usuario crea el job, job falla por error de IA | Igual al anterior: el proyecto existe en estado `failed`, los annexes quedan asociados. El usuario puede reintentar la generación sin re-subir archivos. |
| Scrape OK, frontend crashea antes de mandar el `prepare_job` | TTL del temp_id expira → cleanup automático. |
| Scrape falla (PDF corrupto, encoding raro) | Endpoint 1 devuelve `{ ok: false, reason }`. Frontend muestra error inline y permite quitar el archivo. Nunca llega a R2. |
| Usuario sube 5 archivos, el 3º falla scrape | Los 4 OK quedan en buffer temporal; el frontend marca el 3º con error y deja al usuario decidir si lo quita y continúa con los 4 restantes. |
| Usuario crea el job pero el upload a R2 falla a mitad (1 de 5 subió OK, los demás fallan) | Transaccional: rollback de los annexes creados, abortar el job con error `ANNEX_UPLOAD_FAILED`. Los blobs temporales siguen en buffer hasta que expire TTL. El usuario puede reintentar. |
| Cron de limpieza encuentra un blob temporal cuyo metadata dice "uploaded=true" pero el `ProjectAnnex` no existe en DB | Limpieza segura: borrar blob temporal (significa que la transacción falló y se revirtió correctamente). |
| Usuario sube el mismo archivo dos veces en la misma sesión | Detección por hash SHA-256: el segundo upload devuelve el `temp_id` existente sin re-scrapear. |
| Proyecto se elimina (DELETE /api/projects/<id>) | Signal post_delete borra todos los `ProjectAnnex` y sus blobs en R2. |

#### Endpoints adicionales (CRUD post-creación)

- `GET /api/projects/<id>/annexes` — lista para el panel del editor.
- `GET /api/projects/<id>/annexes/<aid>/raw` — redirige a URL firmada (mismo patrón que `/assets/raw`).
- `DELETE /api/projects/<id>/annexes/<aid>` — borra en R2 y DB.
- `PATCH /api/projects/<id>/annexes/<aid>` — toggle `include_in_context`.
- `POST /api/projects/<id>/annexes` — subir un anexo adicional **después** de creado el proyecto (mismo flujo: scrape → confirm → R2).

#### Integración con la IA

Cuando el `prepare_job` arranca, el contexto base incluye:
```
## Anexos adjuntos por el usuario como referencia
### [nombre del anexo 1]
<extracted_text truncado a 8000 tokens por anexo>

### [nombre del anexo 2]
...
```
Si `include_in_context=false`, no se inyecta.

#### UI

**Formulario de nuevo proyecto** (`AnnexUploadStep.tsx`):
- Drag-and-drop o botón "Subir archivos de referencia".
- Accept: `.pdf,.docx,.txt,.md`. Max 20 MB cada uno, max 10 archivos.
- Por cada archivo: spinner mientras hace el scrape → cuando termina, muestra nombre, tamaño, páginas extraídas, preview de las primeras 200 chars del texto.
- Si falla scrape: card en rojo con razón + botón quitar.
- Antes de mandar el `prepare_job`, el frontend valida que todos los archivos hayan completado el scrape (o estén removidos).

**Panel "Anexos" en el editor** (`AnnexesPanel.tsx`):
- Lista con: nombre, tamaño, fecha, botón eliminar, botón ver (abre signed URL en pestaña).
- Toggle por anexo "incluir como contexto IA".
- Botón "subir anexo adicional" para añadir más después.

#### Documento final

Sección "ANEXOS" en el export DOCX: se renderiza listando los anexos (no incrusta el PDF, solo cita): `Anexo A. nombre_del_archivo.pdf — N páginas. [Adjunto al proyecto]`.

**Criterio:** crear un proyecto thesis subiendo 3 PDFs como contexto; la IA en su generación referencia conceptos sacados de esos PDFs (`"de acuerdo con el documento adjunto X..."`); los 3 PDFs quedan en R2 asociados al proyecto y aparecen listados en el panel "Anexos" del editor.

---

## Estimación gruesa

| Categoría | Tareas | Esfuerzo |
|---|---|---|
| Independientes | Estilos 2FA, Header z-index | ~0.5 día cada una |
| Independientes (hechas) | Imágenes R2 | — |
| Independientes | IA sin thinking | ~1 día |
| Dependientes | Tarea 1 (plantilla), Tarea 2 (referencias) | ~1 día cada una |
| Dependientes | Tarea 3 (APA + tools), Tarea 4 (generación tesis) | ~2-3 días cada una |
| Dependientes | Tarea 5 (anexos) | ~2-3 días |
