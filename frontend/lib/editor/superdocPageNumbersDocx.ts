/**
 * Inyecta header/footer con campo PAGE en un .docx exportado por SuperDoc.
 * OOXML: w:fldSimple w:instr="PAGE" — ver https://docs.superdoc.dev/document-api/available-operations
 */
import JSZip from 'jszip'

import type { PageNumbersConfig } from '@/lib/editor/pageNumberTypes'

function jcValue(position: PageNumbersConfig['position']): string {
  if (position.includes('center')) return 'center'
  if (position.includes('right')) return 'right'
  return 'left'
}

function buildHeaderFooterXml(cfg: PageNumbersConfig, kind: 'header' | 'footer'): string {
  const align = jcValue(cfg.position)
  const prefix = escapeXml(cfg.prefix)
  const suffix = escapeXml(cfg.suffix)
  const sizeHalfPoints = Math.round(cfg.font_size_pt * 2)
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:${kind} xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
  <w:p>
    <w:pPr><w:jc w:val="${align}"/></w:pPr>
    <w:r>
      <w:rPr>
        <w:rFonts w:ascii="${escapeXml(cfg.font_family)}" w:hAnsi="${escapeXml(cfg.font_family)}"/>
        <w:sz w:val="${sizeHalfPoints}"/>
      </w:rPr>
      ${prefix ? `<w:t xml:space="preserve">${prefix}</w:t>` : ''}
    </w:r>
    <w:r>
      <w:fldSimple w:instr=" PAGE ">
        <w:r><w:t>1</w:t></w:r>
      </w:fldSimple>
    </w:r>
    ${suffix ? `<w:r><w:t xml:space="preserve">${suffix}</w:t></w:r>` : ''}
  </w:p>
</w:${kind}>`
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function isTopPosition(position: PageNumbersConfig['position']): boolean {
  return position.startsWith('top-')
}

/** Parchea el blob .docx con numeración idempotente (reemplaza wordy header/footer). */
export async function injectPageNumbersInDocxBlob(
  blob: Blob,
  cfg: PageNumbersConfig
): Promise<Blob> {
  if (!cfg.enabled) return blob

  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  const useHeader = isTopPosition(cfg.position)
  const partName = useHeader ? 'header' : 'footer'
  const partPath = `word/${partName}1.xml`
  const relType = useHeader
    ? 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/header'
    : 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer'

  zip.file(partPath, buildHeaderFooterXml(cfg, partName))

  const ctPath = '[Content_Types].xml'
  let ct = await zip.file(ctPath)?.async('string')
  if (ct && !ct.includes(`/word/${partName}1.xml`)) {
    const override = `<Override PartName="/word/${partName}1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${partName}+xml"/>`
    ct = ct.replace('</Types>', `${override}</Types>`)
    zip.file(ctPath, ct)
  }

  const relsPath = 'word/_rels/document.xml.rels'
  let rels = await zip.file(relsPath)?.async('string')
  const rId = `wordy-${partName}-1`
  if (rels && !rels.includes(rId)) {
    const rel = `<Relationship Id="${rId}" Type="${relType}" Target="${partName}1.xml"/>`
    rels = rels.replace('</Relationships>', `${rel}</Relationships>`)
    zip.file(relsPath, rels)
  }

  let docXml = await zip.file('word/document.xml')?.async('string')
  if (docXml) {
    const refTag = useHeader
      ? `<w:headerReference w:type="default" r:id="${rId}"/>`
      : `<w:footerReference w:type="default" r:id="${rId}"/>`

    docXml = docXml.replace(/\s*<w:headerReference[^/]*\/>/g, '')
    docXml = docXml.replace(/\s*<w:footerReference[^/]*\/>/g, '')

    if (!docXml.includes(refTag)) {
      if (docXml.includes('<w:sectPr')) {
        docXml = docXml.replace(
          /<w:sectPr([^>]*)>/,
          `<w:sectPr$1>${cfg.skip_first_page ? '<w:titlePg/>' : ''}${refTag}`
        )
      } else {
        docXml = docXml.replace(
          '</w:body>',
          `<w:sectPr>${cfg.skip_first_page ? '<w:titlePg/>' : ''}${refTag}</w:sectPr></w:body>`
        )
      }
    }
    zip.file('word/document.xml', docXml)
  }

  const out = await zip.generateAsync({ type: 'blob', mimeType: blob.type })
  return out
}
