/** Strip markdown code fences and isolate the outermost `{ ... }` object. */
export function extractJSONObjectFromModelText(raw: string): unknown {
  const trimmed = raw.trim()
  let body = trimmed
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)```$/m)
  if (fenced?.[1]) body = fenced[1].trim()

  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start === -1 || end <= start) {
    throw new Error('DOCX_LAYOUT_PARSE: Missing JSON object in model output.')
  }

  try {
    return JSON.parse(body.slice(start, end + 1)) as unknown
  } catch {
    throw new Error('DOCX_LAYOUT_PARSE: JSON.parse failed.')
  }
}
