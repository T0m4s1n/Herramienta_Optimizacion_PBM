"""Server-side drafting of every document section (runs inside the prepare worker).

This used to run in the browser on /preparing: leaving that page stopped the generation
while the backend job had already reported "done" with empty sections. Now the worker
drafts each section itself, saves it as soon as it is ready and only then marks the job
done, so the user can navigate anywhere while the document is written.

Threads only call the AI provider; every DB read/write happens on the job thread.
Rules (which sections to skip, TOC, body cleanup, bibliography) mirror the former
frontend helpers in ``frontend/lib/prepareComposeSections.ts``.
"""

from __future__ import annotations

import re
import threading
import time
import unicodedata
import uuid
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from datetime import timedelta

from django.utils import timezone

from .ai_context import get_project_ai_context
from .ai_provider import AIProviderError, chat_completion_stream
from .document_citations import build_bibliography
from .document_plan import build_document_plan, gather_sources, section_brief_from_plan
from .document_structure import base_title, expand_writer_markers, structure_document
from .models import PrepareJob, Project, ProjectSection
from .reference_material import build_reference_block, get_attachment_text, project_attachments

BRIEF_SENTINEL = "[WORDY_BRIEF_OK]"
SECTION_REFERENCE_BUDGET = 5000
BIBLIOGRAPHY_REFERENCE_BUDGET = 3000
HEARTBEAT_SECONDS = 15
# A running job whose state hasn't moved for this long lost its worker (server restart, crash).
STALE_JOB_AFTER = timedelta(minutes=6)

SYSTEM_RULES = (
    "Eres un redactor experto que escribe documentos profesionales en español.\n"
    "Responde ÚNICAMENTE con el cuerpo del apartado pedido, en markdown, sin su título.\n"
    "ESTRUCTURA\n"
    "- Organiza con sub-apartados ### (y #### si hace falta). NUNCA uses ## ni numeres títulos: la numeración "
    "se agrega después.\n"
    "- Cada párrafo desarrolla una idea con evidencia o argumento y cierra conectando con el objetivo; "
    "nada de frases genéricas ni relleno.\n"
    "ELEMENTOS (úsalos solo donde aporten; el plan editorial indica cuáles)\n"
    "- Tabla: una línea «[TABLA: título]» y justo debajo la tabla GFM (| col | col | / | --- | --- |).\n"
    "- Figura con imagen real: una línea «[FIGURA: título en español | search terms in English]».\n"
    "- Diagrama: una línea «[DIAGRAMA: título]» y justo debajo un bloque ```mermaid con código válido.\n"
    "- Espacio del autor: «[[APORTE: rótulo | qué debe aportar y cómo]]» donde haga falta información que solo "
    "el autor tiene (datos de campo, población real, resultados medidos, decisiones propias). No inventes esos datos.\n"
    "FUENTES\n"
    "- Respeta el brief y el material del usuario: reutiliza sus datos con exactitud y no los contradigas.\n"
    "- Cita en el texto (Autor, año) solo obras del material del usuario o reales y verificables. "
    "Nunca menciones nombres de archivo. No inventes cifras, nombres ni fechas.\n"
    "- No repitas lo que corresponde a otros apartados.\n"
    "Prohibido: meta-texto, narración del proceso, razonamiento en inglés y placeholders como [Nombre del autor].\n\n"
)


# --------------------------------------------------------------------------- #
# Section rules (ported from the frontend)                                     #
# --------------------------------------------------------------------------- #


def _key(title: str) -> str:
    text = unicodedata.normalize("NFD", (title or "").strip().upper())
    return "".join(c for c in text if not unicodedata.combining(c))


def is_brief_section(section: ProjectSection) -> bool:
    return (section.title or "").strip().lower() == "brief inicial" or BRIEF_SENTINEL in (section.body or "")


def is_cover_section(title: str) -> bool:
    return _key(title) in ("PORTADA", "RESUMEN")


def is_bibliography_section(title: str) -> bool:
    key = _key(title)
    return "BIBLIOGRAF" in key or key in ("REFERENCIAS", "REFERENCES")


def is_toc_section(title: str) -> bool:
    key = _key(title)
    return "TABLA DE CONTENIDO" in key or key == "INDICE"


def should_skip(section: ProjectSection) -> bool:
    return (
        is_brief_section(section)
        or is_cover_section(section.title)
        or is_toc_section(section.title)
        or is_bibliography_section(section.title)
    )


def count_words(body: str) -> int:
    return len(re.sub(r"[#>*`_-]", " ", body or "").split())


def toc_body(sections: list[ProjectSection]) -> str:
    rows = [s for s in sections if not is_toc_section(s.title) and _key(s.title) != "PORTADA" and not is_brief_section(s)]
    return "\n".join(f"{i}. {s.title.strip()}" for i, s in enumerate(rows, 1))


_PLACEHOLDER_RE = re.compile(
    r"\[(?:nombre(?:\s+del)?\s+(?:autor|estudiante|director)|título|titulo|universidad|año|fecha|logo)[^\]]*\]",
    re.IGNORECASE,
)


def looks_like_placeholder(text: str) -> bool:
    t = (text or "").strip()
    if not t or _PLACEHOLDER_RE.search(t):
        return True
    return bool(re.search(r"NOMBRE DEL ESTUDIANTE|TU NOMBRE|INSERTAR|PLACEHOLDER|Lorem ipsum", t, re.IGNORECASE))


def clean_section_body(raw: str, title: str) -> str:
    text = (raw or "").strip()
    # Unwrap only when the whole answer is one ```markdown fence (never touch ```mermaid blocks).
    fenced = re.fullmatch(r"```(?:markdown|md)?[ \t]*\n([\s\S]*?)\n?```", text, re.IGNORECASE)
    if fenced:
        text = fenced.group(1).strip()
    text = re.sub(r"<think>[\s\S]*?</think>", "", text, flags=re.IGNORECASE)
    text = re.sub(r"</?think>", "", text, flags=re.IGNORECASE).strip()
    content = re.search(r"(?:^|\n)Contenido\s*:\s*([\s\S]*)$", text, re.IGNORECASE)
    if content:
        text = content.group(1).strip()
    # Drop only a leading heading that is exactly the section title: «### Objetivos específicos»
    # inside the OBJETIVOS section must survive (it used to be cut to «específicos»).
    text = re.sub(
        rf"\A\s*#{{1,3}}[ \t]*{re.escape(title.strip())}[ \t]*:?[ \t]*(?:\n|\Z)",
        "",
        text,
        count=1,
        flags=re.IGNORECASE,
    )
    text = text.strip()
    return "" if looks_like_placeholder(text) else text


def parse_bibliography(body: str) -> list[dict]:
    now = timezone.now().isoformat().replace("+00:00", "Z")
    out = []
    for block in re.split(r"\n{2,}", body or ""):
        apa = re.sub(r"^[-*]\s+", "", block.strip(), flags=re.MULTILINE).strip()
        if len(apa) > 20 and not looks_like_placeholder(apa):
            out.append({"id": str(uuid.uuid4()), "apa": apa, "authors": "", "title": "", "year": "", "source": "ai", "savedAt": now})
    return out


def merge_citations(existing: list, incoming: list[dict]) -> list:
    out = [c for c in (existing or []) if isinstance(c, dict)]
    seen = {str(c.get("apa", "")).strip().lower() for c in out}
    for c in incoming:
        k = c["apa"].strip().lower()
        if k and k not in seen:
            out.append(c)
            seen.add(k)
    return out[:160]


# --------------------------------------------------------------------------- #
# Prompts                                                                      #
# --------------------------------------------------------------------------- #


def _min_paragraphs(title: str, planned: list[dict], extensive: bool) -> int:
    for row in planned or []:
        if isinstance(row, dict) and _key(base_title(str(row.get("title") or ""))) == _key(base_title(title)):
            try:
                return max(1, min(12, int(row.get("minParagraphs") or 0))) or (6 if extensive else 3)
            except (TypeError, ValueError):
                break
    return 6 if extensive else 3


def section_user_prompt(
    *, title: str, min_paragraphs: int, extensive: bool, existing: str, reference: str, plan_block: str = ""
) -> str:
    depth = (
        "Desarrolla con detalle académico: al menos 3 sub-apartados ### y citas en texto (Autor, año) cuando apliquen."
        if extensive
        else "Sé claro y directo; usa sub-apartados ### solo si el contenido lo requiere."
    )
    parts = [
        f"Redacta ahora el apartado «{title}».",
        f"Longitud: al menos {min_paragraphs} párrafos sustantivos.",
        depth,
    ]
    if plan_block:
        parts += ["", plan_block]
    if existing:
        parts += ["", "Borrador previo de este apartado (mejóralo y complétalo):", existing]
    if reference:
        parts += ["", reference]
    return "\n".join(parts)


# --------------------------------------------------------------------------- #
# Worker                                                                       #
# --------------------------------------------------------------------------- #


class JobCancelled(Exception):
    pass


def _stream_text(system: str, user: str) -> str:
    return "".join(chunk.delta for chunk in chat_completion_stream(system=system, user=user) if chunk.kind == "content")


def _is_cancelled(job_id) -> bool:
    return PrepareJob.objects.filter(id=job_id, status=PrepareJob.STATUS_CANCELLED).exists()


def _update_job(job_id, **fields):
    fields["updated_at"] = timezone.now()
    PrepareJob.objects.filter(id=job_id).exclude(status=PrepareJob.STATUS_CANCELLED).update(**fields)


def compose_sections(
    *,
    job_id,
    project: Project,
    planned: list[dict],
    extensive: bool,
    progress_range: tuple[int, int] = (15, 97),
    max_workers: int | None = None,
    verify_citations: bool = True,
) -> None:
    """
    Document pipeline: plan → writers (parallel) → Word structure → bibliography.
    Raises AIProviderError if any section fails (finished sections are kept for the retry).
    """
    from .ai_chat_agent import (
        _IMAGE_PLACEHOLDER_RE,
        _MERMAID_BARE_RE,
        _MERMAID_FENCED_RE,
        _substitute_media_placeholders,
    )

    def finalize(raw: str, title: str) -> str:
        """Same post-processing as the compose stream: real image/diagram assets, then cleanup."""
        raw = expand_writer_markers(raw)
        if _IMAGE_PLACEHOLDER_RE.search(raw) or _MERMAID_FENCED_RE.search(raw) or _MERMAID_BARE_RE.search(raw):
            try:
                raw = _substitute_media_placeholders(raw, project)
            except Exception:
                pass  # media is a nice-to-have; keep the text
        return clean_section_body(raw, title)

    sections = list(ProjectSection.objects.filter(project=project).order_by("position", "id"))
    min_words = 22 if extensive else 16

    pending = [s for s in sections if not should_skip(s) and count_words(s.body) < min_words]
    bibliography = next(
        (s for s in sections if is_bibliography_section(s.title) and count_words(s.body) < min_words), None
    )
    targets = [*pending, *([bibliography] if bibliography else [])]
    progress_rows = [{"title": base_title(s.title), "status": "pending", "words": 0} for s in targets]
    lo, hi = progress_range
    # Stages share the range: plan 8%, writers 72%, structure 4%, bibliography 16%.
    w_lo, w_hi = lo + (hi - lo) * 0.08, lo + (hi - lo) * 0.80

    context_md = get_project_ai_context(project, planned)
    system = SYSTEM_RULES + context_md
    brief_query = " ".join(ln for ln in context_md.splitlines()[:60])

    # 1) Architect: a shared plan so sections don't repeat each other.
    plan = project.document_plan if isinstance(project.document_plan, dict) else {}
    planned_titles = {_key(base_title(x.get("title", ""))) for x in plan.get("sections", [])}
    if pending and not all(_key(base_title(s.title)) in planned_titles for s in pending):
        _update_job(job_id, phase=PrepareJob.PHASE_DOCS, progress=int(lo), message="Diseñando el plan del documento…")
        body_titles = [base_title(s.title) for s in sections if not should_skip(s)]
        plan = build_document_plan(project=project, context_md=context_md, body_titles=body_titles, extensive=extensive) or {}
        if _is_cancelled(job_id):
            raise JobCancelled()
        # 2) Research: real, verifiable literature for the writers to cite.
        if plan.get("research_queries"):
            _update_job(job_id, progress=int(lo + (hi - lo) * 0.05), message="Buscando fuentes académicas verificadas…")
            gather_sources(project, plan)

    prompts: dict[int, str] = {}
    for i, s in enumerate(pending):
        title = base_title(s.title)
        reference = build_reference_block(project, f"{title} {title} {brief_query}", SECTION_REFERENCE_BUDGET)
        prompts[i] = section_user_prompt(
            title=title,
            min_paragraphs=_min_paragraphs(title, planned, extensive),
            extensive=extensive,
            existing=(s.body or "").strip(),
            reference=reference,
            plan_block=section_brief_from_plan(plan, title),
        )

    def report(message: str, current: int | None = None, progress: float | None = None):
        rows = progress_rows[: len(pending)] or progress_rows
        done = sum(1 for r in rows if r["status"] in ("done", "failed"))
        running = sum(1 for r in rows if r["status"] == "running")
        frac = (done + running * 0.3) / max(1, len(rows))
        _update_job(
            job_id,
            phase=PrepareJob.PHASE_SECTIONS,
            progress=int(progress if progress is not None else w_lo + (w_hi - w_lo) * frac),
            message=message[:200],
            section_progress=progress_rows,
            current_section_index=current,
        )

    report(f"Redactando {len(pending)} secciones…" if pending else "Revisando secciones…")
    started: set[int] = set()
    lock = threading.Lock()
    attempts = 2 if extensive else 1

    def work(i: int) -> str:
        with lock:
            started.add(i)
        last: Exception | None = None
        for attempt in range(attempts + 1):  # +1: one extra try after a rate limit / transient error
            try:
                return _stream_text(system, prompts[i])
            except AIProviderError as exc:
                last = exc
                time.sleep(1.5 * (attempt + 1))
        raise last or AIProviderError("AI_PROVIDER_ERROR", "Empty section")

    failed: list[str] = []
    if pending:
        # Every section in parallel (capped): the wall-clock time is the slowest section, not the sum.
        workers = max_workers or min(len(pending), 4 if extensive else 8)
        executor = ThreadPoolExecutor(max_workers=workers, thread_name_prefix="compose")
        futures = {executor.submit(work, i): i for i in range(len(pending))}
        last_beat = time.monotonic()
        try:
            while futures:
                done, _ = wait(list(futures), timeout=2, return_when=FIRST_COMPLETED)
                if _is_cancelled(job_id):
                    raise JobCancelled()
                with lock:
                    newly = [i for i in started if progress_rows[i]["status"] == "pending"]
                for i in newly:
                    progress_rows[i]["status"] = "running"
                for fut in done:
                    i = futures.pop(fut)
                    section = pending[i]
                    try:
                        body = finalize(fut.result(), section.title)
                    except Exception:
                        body = ""
                    if body:
                        ProjectSection.objects.filter(id=section.id).update(body=body)
                        section.body = body
                        progress_rows[i].update(status="done", words=count_words(body))
                    else:
                        progress_rows[i]["status"] = "failed"
                        failed.append(section.title)
                if done or newly:
                    finished = sum(1 for r in progress_rows if r["status"] == "done")
                    running = [pending[j].title for j, r in enumerate(progress_rows[: len(pending)]) if r["status"] == "running"]
                    report(
                        f"Redactando «{running[0]}»… ({finished}/{len(pending)} listas)"
                        if running
                        else f"{finished}/{len(pending)} secciones listas"
                    )
                    last_beat = time.monotonic()
                elif time.monotonic() - last_beat > HEARTBEAT_SECONDS:
                    _update_job(job_id)  # heartbeat: proves the worker is alive
                    last_beat = time.monotonic()
        finally:
            executor.shutdown(wait=False, cancel_futures=True)

    if failed:
        report(f"No se pudieron redactar: {', '.join(failed)}")
        raise AIProviderError("SECTIONS_FAILED", f"{len(failed)} section(s) failed")

    # 3) Word structure: numbering, captions, author-input blocks, TOC (deterministic).
    if _is_cancelled(job_id):
        raise JobCancelled()
    report("Dando estructura de documento: numeración, figuras, tablas e índice…", progress=w_hi)
    structure_document(project)

    # 4) Bibliography: only cited works, verified against academic databases.
    if bibliography is not None:
        bi = len(progress_rows) - 1
        progress_rows[bi]["status"] = "running"
        report("Verificando citas y armando la bibliografía…", progress=w_hi + (hi - w_hi) * 0.2)
        if _is_cancelled(job_id):
            raise JobCancelled()
        user_material = " ".join(get_attachment_text(a)[:4000] for a in project_attachments(project))
        try:
            summary = build_bibliography(
                project=project,
                write=_stream_text,
                system=system,
                reference=build_reference_block(project, brief_query, BIBLIOGRAPHY_REFERENCE_BUDGET),
                user_material=user_material + " " + context_md,
                verify=verify_citations,
                verified_sources=(plan or {}).get("sources"),
            )
        except AIProviderError:
            summary = {"entries": 0}
        ok = summary.get("entries", 0) > 0
        progress_rows[bi].update(status="done" if ok else "failed", words=summary.get("entries", 0))
        report(
            "Bibliografía lista" if ok else "Bibliografía pendiente: puedes completarla en el editor",
            progress=hi,
        )


def mark_stale_job_if_needed(job: PrepareJob) -> PrepareJob:
    """A queued/running job with no heartbeat for STALE_JOB_AFTER lost its worker: mark it failed."""
    if job.status not in (PrepareJob.STATUS_QUEUED, PrepareJob.STATUS_RUNNING):
        return job
    if job.updated_at and timezone.now() - job.updated_at < STALE_JOB_AFTER:
        return job
    now = timezone.now()
    PrepareJob.objects.filter(id=job.id, status=job.status).update(
        status=PrepareJob.STATUS_FAILED,
        error_code="WORKER_LOST",
        message="La preparación se interrumpió (el servidor se reinició). Reinténtala para continuar.",
        finished_at=now,
        updated_at=now,
    )
    job.refresh_from_db()
    return job
