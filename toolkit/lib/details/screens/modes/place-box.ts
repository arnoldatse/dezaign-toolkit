// A box of the toolkit's layer put over an element of the page (the Edit and Comment modes), in page coordinates.

/** Shows the box over the element; gives where the element is in the window. */
export function placeBox(box: HTMLElement, element: Element): DOMRect {
  const rect = element.getBoundingClientRect();
  Object.assign(box.style, { left: `${rect.left + scrollX}px`, top: `${rect.top + scrollY}px`, width: `${rect.width}px`, height: `${rect.height}px` });
  box.hidden = false;
  return rect;
}
