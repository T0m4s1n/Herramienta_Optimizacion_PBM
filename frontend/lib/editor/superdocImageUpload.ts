/**
 * Handler SuperDoc calls for pasted, dragged, or ribbon-inserted images
 * (all go through `uploadAndInsertImage` internally). Uploads the binary to
 * `POST /api/projects/<id>/assets` (R2 via backend `MEDIA_STORAGE`) and
 * returns the `/raw` proxy URL, which does not expire: the document `<img src>`
 * points at the backend and each load gets a fresh 302 to a signed URL.
 *
 * SuperDoc stores that URL in `editor.storage.image.media` and leaves the node
 * with `src="word/media/<file>"`. Rehydration on doc reload is handled in
 * `ProjectEditorWorkspaceV2` (persist + restore the media store with
 * `editorDocumentPm`).
 */

import { ApiError } from '@/lib/pbmApi'
import { mediaKeyForAssetUrl } from '@/lib/editor/mediaFromMarkdown'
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
      // SuperDoc stores `word/media/...` on the node; R2 proxy URL lives in storage.image.media.
      return mediaKeyForAssetUrl(asset.url)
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
