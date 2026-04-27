TEMPLATES = {
    "blank": [],
    "report": ["Resumen", "Objetivo", "Metodología", "Resultados", "Conclusiones"],
    "proposal": ["Resumen", "Problema", "Propuesta", "Alcance", "Costes", "Cronograma"],
    "wiki": ["Resumen", "Guía", "FAQ", "Referencias"],
    "thesis": [
        "PORTADA",
        "INTRODUCCION",
        "TABLA DE CONTENIDO",
        "PLANTEAMIENTO DE PROBLEMA",
        "JUSTIFICACION",
        "OBJETIVOS",
        "METODOLOGIA",
        "CONCLUSIONES",
        "BIBLIOGRAFIA",
    ],
    "memo": ["Resumen", "Contexto", "Decisiones", "Acciones"],
    "carta": ["Asunto", "Introducción", "Cuerpo", "Cierre"],
}


def get_section_titles(template_id: str):
    return list(TEMPLATES.get(template_id, []))

