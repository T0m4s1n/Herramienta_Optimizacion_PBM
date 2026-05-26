/**
 * Catch-all for browser-resolved `word/media/...` paths.
 *
 * When SuperDoc renders an image with src="word/media/asset_<32hex>.png" and
 * the media map hasn't been seeded yet, the browser resolves the relative URL
 * to /projects/<id>/word/media/... and hits this route.
 *
 * For our asset_ keys we can reconstruct the backend URL from the UUID encoded
 * in the filename. Other key formats (DOCX imports, old random keys) return 404.
 */
import { type NextRequest, NextResponse } from 'next/server'

const ASSET_KEY_RE = /^asset_([0-9a-f]{32})\.png$/i
const API_BASE = process.env.NEXT_PUBLIC_PBM_API_BASE ?? 'http://127.0.0.1:8000'

function hexToUuid(hex: string): string {
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; slug: string[] }> }
) {
  const { id, slug } = await params
  const filename = slug[slug.length - 1] ?? ''
  const match = ASSET_KEY_RE.exec(filename)

  if (!match) {
    return new NextResponse(null, { status: 404 })
  }

  const uuid = hexToUuid(match[1]!)
  const base = API_BASE.replace(/\/+$/, '')
  const target = `${base}/api/projects/${id}/assets/${uuid}/raw?inline=1`

  return NextResponse.redirect(target, { status: 302 })
}
