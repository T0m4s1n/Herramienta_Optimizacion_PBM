/** Configuración de numeración (espejo de backend document_formats.page_numbers). */

export type PageNumberPosition =
  | 'top-right'
  | 'top-center'
  | 'bottom-center'
  | 'bottom-right'

export type PageNumbersConfig = {
  enabled: boolean
  position: PageNumberPosition
  format: '1' | 'i' | 'I'
  start_at: number
  skip_first_page: boolean
  prefix: string
  suffix: string
  font_family: string
  font_size_pt: number
}

export const DEFAULT_PAGE_NUMBERS: PageNumbersConfig = {
  enabled: true,
  position: 'top-right',
  format: '1',
  start_at: 1,
  skip_first_page: false,
  prefix: '',
  suffix: '',
  font_family: 'Times New Roman',
  font_size_pt: 12,
}
