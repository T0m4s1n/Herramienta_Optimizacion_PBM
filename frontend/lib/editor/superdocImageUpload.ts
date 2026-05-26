/**
 * Handler factory for pasted, dragged, or ribbon-inserted images.
 * Uploads the binary to `POST /api/projects/<id>/assets` and returns the
 * `/raw` proxy URL (HTTP, never expires). The workspace wrapper in
 * `ProjectEditorWorkspaceV2` converts it to a `word/media/...` key, seeds
 * `editor.storage.image.media`, then returns the key to SuperDoc so the node
 * stores `src="word/media/..."` and resolves via the media map.
 */

import { ApiError } from '@/lib/pbmApi'
import { uploadProjectAsset } from '@/lib/projectApi'

/** Matches `_ALLOWED_IMAGE_MIME` in `backend/projects/asset_views.py`. */
const ALLOWED_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
])

/** Matches `_MAX_ASSET_BYTES` (10 MB) in `backend/projects/asset_views.py`. */
const MAX_SIZE_BYTES = 10 * 1024 * 1024

export type SuperdocImageUploadError = {
  code: string
  message: string
}

export type SuperdocImageUploadHandler = (file: File) => Promise<string>

/**
 * Builds the handler passed to `<SuperDocEditor handleImageUpload>`.
 *
 * If client validation or upload fails, `onError` is notified (so the workspace
 * can show a toast/banner) and an Error is thrown: SuperDoc's image plugin
 * removes the placeholder on reject, leaving the rest of the document intact.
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
        message: `Unsupported format (${file.type || 'unknown'}). Use PNG, JPG, WEBP, or GIF.`,
      }
      onError?.(err)
      throw new Error(err.message)
    }
    if (file.size > MAX_SIZE_BYTES) {
      const mb = Math.round(MAX_SIZE_BYTES / (1024 * 1024))
      const err: SuperdocImageUploadError = {
        code: 'FILE_TOO_LARGE',
        message: `Image is larger than ${mb} MB.`,
      }
      onError?.(err)
      throw new Error(err.message)
    }

    try {
      const asset = await uploadProjectAsset(projectId, file)
      // Return the raw proxy URL; the workspace wrapper converts it to a
      // word/media/... key and seeds storage.image.media before returning the key to SuperDoc.
      return asset.url
    } catch (e) {
      const apiErr = e instanceof ApiError ? e : null
      const code = apiErr?.code ?? 'UNKNOWN'
      const message =
        apiErr?.message ||
        'Could not upload the image. Check your connection and try again.'
      onError?.({ code: String(code), message })
      throw e instanceof Error ? e : new Error(message)
    }
  }
}
