"""
`projects` signals.

Only case for now: when a `ProjectAsset` row is deleted, we also delete the
physical file in object storage (R2 / filesystem). Without this signal, files
would be orphaned: the DB has no record, but the file still uses R2 space.

We use `post_delete` (not `pre_delete`) so the row is removed first — if file
delete fails on a transient network error, referential integrity stays correct
(no row pointing at a missing file).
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
            # Do not re-raise: signal runs in post-delete transaction;
            # failure here must not roll back the row delete. Operator
            # can run periodic manual GC for orphan files.
            pass
