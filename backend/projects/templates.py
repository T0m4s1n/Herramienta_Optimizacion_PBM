TEMPLATES = {
    "blank": [],
    "report": ["Resumen", "Objetivo", "Metodología", "Resultados", "Conclusiones"],
    "proposal": ["Resumen", "Problema", "Propuesta", "Alcance", "Costes", "Cronograma"],
    "wiki": ["Resumen", "Guía", "FAQ", "Referencias"],
    "thesis": [
        # Keep in sync with frontend/lib/documentStructure.ts. Table of contents right after the cover.
        "PORTADA",
        "TABLA DE CONTENIDO",
        "INTRODUCCIÓN",
        "PLANTEAMIENTO DEL PROBLEMA",
        "JUSTIFICACIÓN",
        "OBJETIVOS",
        "METODOLOGÍA",
        "CONCLUSIONES",
        "BIBLIOGRAFÍA",
    ],
    "memo": ["Resumen", "Contexto", "Decisiones", "Acciones"],
    "carta": ["Asunto", "Introducción", "Cuerpo", "Cierre"],
}


def get_section_titles(template_id: str):
    return list(TEMPLATES.get(template_id, []))

