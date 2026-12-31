// After a save, the field being typed in keeps the focus and the caret (Ctrl S while typing), though the inspector is drawn
// again.

/**
 * Draws with `draw`, then gives the focus and the caret back to the field of `inspector` that had them; a field is named by
 * data-field, or by data-`own` for those of the drawing. A number field has no caret: setting it throws (DT-150).
 */
export function redrawKeepingCaret(inspector: string, own: string, draw: () => void): void {
  const typing = document.activeElement?.closest?.<HTMLInputElement | HTMLTextAreaElement>(`${inspector} [data-field], ${inspector} [data-${own}]`);
  const again = typing && `[data-${typing.dataset[own] ? own : 'field'}="${typing.dataset[own] ?? typing.dataset.field}"]`;
  const caret = typing && 'selectionStart' in typing ? [typing.selectionStart, typing.selectionEnd] as const : null;
  draw();
  // a select has no setSelectionRange: tested below
  const field = again ? document.querySelector<HTMLInputElement>(`${inspector} ${again}`) : null;
  field?.focus();
  if (field && caret && field.setSelectionRange) field.setSelectionRange(...caret);
}
