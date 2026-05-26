/**
 * Handler que SuperDoc invoca para subir imágenes pegadas, arrastradas o
 * insertadas vía botón del ribbon (todas pasan por `uploadAndInsertImage`
 * internamente). Sube el binario al endpoint `POST /api/projects/<id>/assets`
 * (R2 vía `MEDIA_STORAGE` del backend) y devuelve la URL del proxy `/raw`,
 * que no expira: el `<img src>` del documento queda apuntando al backend y
 * cada carga genera un redirect 302 a una signed URL fresca.
 *
 * SuperDoc guarda esa URL en `editor.storage.image.media` y deja el nodo
 * con `src="word/media/<archivo>"`. La rehidratación al recargar el doc se
 * resuelve en `ProjectEditorWorkspaceV2` (persistir + restaurar el media
 * store junto al `editorDocumentPm`).
 */

import { ApiError } from '@/lib/pbmApi'
import { mediaKeyForAssetUrl } from '@/lib/editor/mediaFromMarkdown'
import { uploadProjectAsset } from '@/lib/projectApi'

/** Alineado con `_ALLOWED_IMAGE_MIME` en `backend/projects/asset_views.py`. */
const ALLOWED_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
])

/** Alineado con `_MAX_ASSET_BYTES` (10 MB) en `backend/projects/asset_views.py`. */
const MAX_SIZE_BYTES = 10 * 1024 * 1024

export type SuperdocImageUploadError = {
  code: string
  message: string
}

export type SuperdocImageUploadHandler = (file: File) => Promise<string>

/**
 * Construye el handler que pasamos a `<SuperDocEditor handleImageUpload>`.
 *
 * Si la validación cliente o la subida fallan, se notifica vía `onError`
 * (para que el workspace muestre un toast/banner) y se lanza un Error: el
 * plugin de imágenes de SuperDoc elimina el placeholder al recibir reject,
 * dejando el resto del documento intacto.
 */
export function createSuperdocImageUploadHandler(
  projectId: string,
  onError?: (err: SuperdocImageUploadError) => void
): SuperdocImageUploadHandler {
  return async (file: File): Promise<string> => {
    const mime = (file.type || '').toLowerCase()
    if (!ALLOWED_MIME.has(mime)) {
      const err: SuperdocImageUploadError = {
        code: 'UNSUPPORTED_MEDIA',
        message: `Formato no soportado (${file.type || 'desconocido'}). Usa PNG, JPG, WEBP o GIF.`,
      }
      onError?.(err)
      throw new Error(err.message)
    }
    if (file.size > MAX_SIZE_BYTES) {
      const mb = Math.round(MAX_SIZE_BYTES / (1024 * 1024))
      const err: SuperdocImageUploadError = {
        code: 'FILE_TOO_LARGE',
        message: `La imagen pesa más de ${mb} MB.`,
      }
      onError?.(err)
      throw new Error(err.message)
    }

    try {
      const asset = await uploadProjectAsset(projectId, file)
      // SuperDoc guarda `word/media/...` en el nodo; la URL del proxy R2 va en storage.image.media.
      return mediaKeyForAssetUrl(asset.url)
    } catch (e) {
      const apiErr = e instanceof ApiError ? e : null
      const code = apiErr?.code ?? 'UNKNOWN'
      const message =
        apiErr?.message ||
        'No se pudo subir la imagen. Revisa tu conexión e inténtalo de nuevo.'
      onError?.({ code: String(code), message })
      throw e instanceof Error ? e : new Error(message)
    }
  }
}
