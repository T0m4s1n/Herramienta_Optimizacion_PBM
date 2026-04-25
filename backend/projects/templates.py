TEMPLATES = {
    "blank": [],
    "report": ["Resumen", "Objetivo", "Metodología", "Resultados", "Conclusiones"],
    "proposal": ["Resumen", "Problema", "Propuesta", "Alcance", "Costes", "Cronograma"],
    "wiki": ["Resumen", "Guía", "FAQ", "Referencias"],
    "memo": ["Resumen", "Contexto", "Decisiones", "Acciones"],
    "carta": ["Asunto", "Introducción", "Cuerpo", "Cierre"],
}


def get_section_titles(template_id: str):
    return list(TEMPLATES.get(template_id, []))

