/** Marks the editor for native highlighting (without touching SuperDoc internal classes). */
export function enableSuperdocNativeSelection(root?: ParentNode | null): void {
  const host = root ?? document.querySelector('.editor-superdoc-editor-host')
  if (!host) return
  host.querySelectorAll('.presentation-editor').forEach((el) => {
    if (!el.classList.contains('presentation-editor--allow-selection')) {
      el.classList.add('presentation-editor--allow-selection')
    }
  })
}
