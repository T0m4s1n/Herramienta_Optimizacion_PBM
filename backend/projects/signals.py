"""
Signals de `projects`.

El único caso por ahora: cuando se borra una fila de `ProjectAsset`, también
queremos borrar el archivo físico en el object storage (R2 / filesystem). Sin
este signal, los archivos quedarían huérfanos: la DB ya no tiene rastro, pero
el archivo sigue cobrando espacio en R2.

Usamos `post_delete` (no `pre_delete`) para que la fila se borre primero — si
el borrado del archivo falla por red transitoria, la integridad referencial
sigue siendo correcta (no queda fila con file inexistente).
"""

from django.db.models.signals import post_delete
from django.dispatch import receiver

from .models import ProjectAsset


@receiver(post_delete, sender=ProjectAsset)
def _delete_project_asset_file(sender, instance: ProjectAsset, **kwargs) -> None:
    if instance.file:
        try:
            instance.file.delete(save=False)
        except Exception:
            # No re-elevamos: el signal se ejecuta en una transacción post-delete,
            # un fallo aquí no debe revertir el delete de la fila. El operador
            # puede correr un GC manual periódico para archivos huérfanos.
            pass
