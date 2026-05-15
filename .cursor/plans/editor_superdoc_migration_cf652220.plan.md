---
name: Editor SuperDoc Migration
overview: Reemplazar el editor actual (contentEditable + markdown + paginacion manual) por un motor basado en ProseMirror DOCX-native (SuperDoc), persistir documento como JSON en DB, conservar el pipeline de generacion IA actual (markdown en prepare/compose) y anadir export Word que sube snapshot a R2. PDF queda fuera de alcance inicial.
todos:
  - id: f0-license-poc
    content: "F0: Verificar licencia SuperDoc AGPL y POC en ruta sandbox con export blob docx"
    status: completed
  - id: f1-models-export
    content: "F1: Migracion Django body_pm (+ schema version opcional); serializer PATCH; POST export docx a R2 con URL firmada; tests"
    status: completed
  - id: f2-types-api-client
    content: "F2: Tipos ProjectSection.body_pm en projectTypes + clientes patch/export en projectsStorage/projectApi"
    status: completed
  - id: f3-engine-v2-workspace
    content: "F3: EditorEngine + markdownToPmDoc inicial + SuperDoc workspace V2 + autosave body_pm"
    status: completed
  - id: f4-toolbar-features
    content: "F4: Portar toolbar esencial tablas/imagenes/TOC antes de cortar viejo"
    status: completed
  - id: f5-ai-integration
    content: "F5: Refactor useEditorAIChat y diffs a rangos PM; objetivo smoke E2E IA"
    status: completed
  - id: f6-export-ui
    content: "F6: UI Exportar Word + multipart + descarga desde URL firmada"
    status: completed
  - id: f7-remove-legacy
    content: "F7: Quitar workspace legacy y ajustar rebuild_content/views segun modelo body_vs_pm"
    status: completed
isProject: false
---

# Plan ejecutable: nuevo editor DOCX-native + JSON ProseMirror

## Alcance y restricciones acordadas

- **No migrar documentos antiguos** (proyecto en desarrollo): se puede borrar/ignorar formato legacy.
- **Pipeline de generacion de IA** ([`backend/projects/prepare_jobs.py`](backend/projects/prepare_jobs.py), [`backend/projects/ai_views.py`](backend/projects/ai_views.py), flujo `preparando`): **no cambiar la logica de generacion** salvo, si hace falta, **ajustar el texto del prompt** para que el modelo siga produciendo contenido compatible con el nuevo editor (mismo contrato de texto/markdown por seccion donde aplique).
- **Cambiar solo el editor**: reemplazar [`frontend/editor/workspace/ProjectEditorWorkspaceCore.tsx`](frontend/editor/workspace/ProjectEditorWorkspaceCore.tsx) (y utilidades en [`frontend/lib/editor/`](frontend/lib/editor/)) por un workspace V2.
- **Persistencia**: fuente de verdad en **JSON ProseMirror/TipTap en DB**; autosave similar al actual (~900ms) via API existente [`updateProject`](frontend/lib/projectsStorage.ts) extendida.
- **Export Word**: al pulsar exportar, **generar `.docx` en cliente** con el motor nuevo, **POST multipart** al backend, guardar en **R2** (mismo storage que assets), devolver **URL firmada** para descarga.
- **PDF**: explicitamente **posterior** (no implementar en esta fase).

## Estado actual (resumen tecnico)

- Editor: `contentEditable` + `execCommand` + conversion manual [`htmlNormalizer.ts`](frontend/lib/editor/htmlNormalizer.ts); secciones [`ProjectSection.body`](backend/projects/models.py) como texto; UI orquestada desde [`ProjectEditorWorkspace.tsx`](frontend/components/ProjectEditorWorkspace.tsx) -> [`ProjectEditorWorkspaceCore.tsx`](frontend/editor/workspace/ProjectEditorWorkspaceCore.tsx).
- IA en editor: [`useEditorAIChat`](frontend/hooks/ai/useEditorAIChat.ts) acoplada a **`sectionBlockDrafts` + `blockIndex`** y diffs (`applyInlineDiffPreview` / `acceptInlineDiff`): **zona de alto riesgo** a refactorizar sobre rangos ProseMirror, manteniendo mismos endpoints de chat/stream.

```mermaid
flowchart LR
  subgraph generate [IA generacion intacta]
    Prepare[Prepare job]
    Stream[AIMessage stream]
    SectionsDB[(ProjectSection.body markdown)]
    Prepare --> Stream --> SectionsDB
  end
  subgraph editor [Editor nuevo]
    Bridge[markdownToDocJSON una vez]
    PM[(body_pm JSON en DB)]
    SuperDoc[SuperDoc editor]
    SectionsDB --> Bridge --> PM --> SuperDoc
    SuperDoc -->|"autosave"| PM
    SuperDoc -->|"export blob"| Upload[POST docx]
    Upload --> R2[(R2 snapshot)]
    R2 --> Signed[URL firmada]
  end
```

## Decision previa recomendada (F0)

- **Motor principal**: SuperDoc sobre TipTap (paginacion y DOCX nativos).
- **Validar licencia AGPLv3** vs modelo de negocio antes de producir fork interno del motor.

## Fase 0 - POC en rama aparte

- Rama `feat/editor-superdoc`.
- Ruta sandbox (ej. `frontend/app/(workspace)/sandbox-editor/page.tsx`): montaje minimo SuperDoc + documento dummy; smoke test Next 16 / React actual.
- Criterio de salida: edicion estable, cambio JSON serializable, `export` a Blob docx reproducible.

## Fase 1 - Backend: modelo y API

- **Modelo**: anadir [`ProjectSection.body_pm`](backend/projects/models.py) como `JSONField` default `{}`; opcional `Project.editor_schema_version` (SmallIntegerField).
- **Migracion Django** nueva.
- **Serializers / PATCH proyecto**: extender payloads de `sections` para incluir `body_pm` (y opcionalmente `editor_schema_version` en proyecto).
- **Export endpoint**: `POST /api/projects/<uuid>/exports/docx` (nombre final alineado con [`backend/projects/urls.py`](backend/projects/urls.py)):
  - `multipart/form-data`, campo archivo `file`, validacion `mime` + tamano max (ej. 10MB).
  - Guardar en storage S3-compat via settings existentes (ya usados por media/assets).
  - Key sugerida: `projects/<project_id>/exports/<timestamp>-<uuid>.docx`.
  - Respuesta: URL firmada (mismo patron que otros adjuntos privados si aplica [`AWS_QUERYSTRING_AUTH`](AGENTS.md)).
- **Tests**: mock storage en tests SQLite (ya forzado a filesystem segun AGENTS), coverage de serializer y vista.

## Fase 2 - Frontend: cliente API y tipos

- Actualizar [`frontend/lib/projectTypes.ts`](frontend/lib/projectTypes.ts): `ProjectSection` con `body_pm?: Record<string, unknown>` (o tipo TipTap JSON estricto si se introduce).
- Extender [`projectsStorage`](frontend/lib/projectsStorage.ts) / cliente en [`projectApi.ts`](frontend/lib/projectApi.ts) para PATCH con `body_pm` y nueva funcion `postProjectDocxExport`.

## Fase 3 - Capa `EditorEngine` + workspace V2

- Nuevo modulo `frontend/lib/editor-v2/`:
  - `markdownToPmDoc.ts`: conversion **solo al primer load** cuando `body_pm` esta vacio y existe `body` markdown de la IA ([`frontend/lib/editor/htmlNormalizer`](frontend/lib/editor/htmlNormalizer.ts) puede servir solo como fuente temporal de ideas; idealmente usar stack `prosemirror-markdown`/parser estable).
  - `pmDocToPlainText.ts` para contextos de prompts IA.
  - `EditorEngine.ts` interfaz estable (load/save/subscribe/commands/export blob).
  - Implementacion `SuperDocEditorEngine` (adaptador fino sobre SuperDoc).
- Nuevo `ProjectEditorWorkspaceV2.tsx`: reemplaza el uso del core viejo desde [`ProjectEditorWorkspace.tsx`](frontend/components/ProjectEditorWorkspace.tsx) tras feature flag corto durante desarrollo.
- **Autosave**: debounce igual que [`AUTO_SAVE_DEBOUNCE_MS`](frontend/editor/constants.ts) guardando solo `body_pm` una vez inicializado.

## Fase 4 - Portar herramientas de edicion prioritarias

- Toolbar: negritas, cursiva, headings, listas, alineacion, tablas basicas, imagenes (mantener [`ProjectAsset`](backend/projects/models.py) / flujo upload actual donde exista).
- Portar features de alto uso desde el workspace viejo antes de cortar:
  - buscar/reemplazar (nativo TipTap/extension, sin regex sobre `innerHTML`);
  - saltos de pagina/separadores donde el modelo lo soporte;
  - tabla de contenidos y bloques especiales minimos necesarios para el flujo academic.

## Fase 5 - IA en editor sin romper endpoints

**Contratos de red**: mantener llamadas SSE/REST existentes de chat/stream; cambiar unicamente como se construye el **contexto** y como se **aplica** la propuesta:

- Actualizar [`useEditorAIChat`](frontend/hooks/ai/useEditorAIChat.ts), [`composeUserFacingPrompt`](frontend/lib/ai/buildAiEditorPrompt.ts), [`useAIChatContext`](frontend/hooks/ai/useAIChatContext.ts): leer texto/estructura desde JSON PM en lugar de `sectionBlockDrafts`/`blockIndex`.
- Reemplazar `applyInlineDiffPreview` basado en indice de bloque por modelo basado en **Selection + Range PM** + marcas/decoration (aceptar/rechazar ejecuta transaccion).
- Streams inline tipo Ctrl+K: insertar deltas con comandos tipo `insertContentAt` estable.
- Smoke manual + objetivo de E2E (Playwright) para: chat aplicado, diff accept/reject, stream inline pequeno.

## Fase 6 - Export Word + R2

- Boton/menu "Exportar Word": `blob = engine.exportDocx()`, `FormData`, POST al nuevo endpoint, abrir URL firmada.
- Manejar estados loading/error UX.

## Fase 7 - Limpieza y desmantelamiento editor viejo

- Eliminar o archivar [`ProjectEditorWorkspaceCore.tsx`](frontend/editor/workspace/ProjectEditorWorkspaceCore.tsx) y deps directas solo usadas por el viejo paginador: [`paperSizes`](frontend/lib/editor/paperSizes.ts), [`blockSplitter`](frontend/lib/editor/blockSplitter.ts), [`htmlNormalizer`](frontend/lib/editor/htmlNormalizer.ts) si ya no aplican.
- Decidir sobre campo `ProjectSection.body`:
  - o bien **derivarlo** desde texto plano del PM para compatibilidad con backend `rebuild_content_from_sections`;
  - o bien **marcar deprecado** y ajustar `rebuild_content` en [`backend/projects/views.py`](backend/projects/views.py) para usar texto extraido desde `body_pm` cuando este presente.
- Actualizar documentacion corta para agentes/editores en AGENTS sobre el nuevo modelo de contenido del editor **solo si el proceso del repo lo requiere** (evitar churn salvo necesidad).

## Fuera de alcance (explicito)

- Export PDF (nota futura): LibreOffice headless en backend vs `window.print` mejorado con `@page`.

## Riesgos y mitigacion

| Riesgo | Mitigacion |
|--------|------------|
| SuperDoc incompatible con stack | F0 POC; fallback planificado TipTap+paging CSS |
| Diffs IA regresiones | Interfaces estables Engine + mini E2E en F5 |
| Tamano payloads JSON grandes | Postgres JSON acceptable; opcional gzip en wire si se necesita |
| AGPL | confirmar uso sin fork o licencia comercial |
