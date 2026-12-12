/** Intrinsic sizing for live structured design instances on the canvas.
 * The React root has its own authored styles; the canvas wrapper must not
 * stretch to the page or feed its previous measured pixels back to the root.
 * Explicit fixed/relative/Fill dimensions retain their existing semantics.
 */
export type StructuredWidthMode = 'inherit' | 'fit' | 'explicit';

export function structuredWidthMode(styles: Record<string, string>): StructuredWidthMode {
  const width = (styles.width ?? '').trim();
  const growing = Number.parseFloat(styles.flexGrow || styles.flex || '0') > 0 || styles.flex === 'auto';
  const stretch = styles.alignSelf === 'stretch' || styles.justifySelf === 'stretch';
  const inset = ['absolute', 'fixed'].includes(styles.position) &&
    !!styles.left && styles.left !== 'auto' && !!styles.right && styles.right !== 'auto';
  if (growing || stretch || inset) return 'explicit';
  if (!width) return 'inherit';
  if (width === 'auto' || width === 'min-content') return 'fit';
  return 'explicit';
}

export function structuredInstanceContainerStyles(el: HTMLElement, styles: Record<string, string>): Record<string, string> {
  const mode = structuredWidthMode(styles);
  const previous = el.getAttribute('data-structured-width');
  if (mode !== 'explicit') {
    el.setAttribute('data-structured-width', mode);
    // Width is intrinsic, not a cached measurement. max-content matches the
    // master hug contract and does not collapse labels to their longest word.
    return { ...styles, width: 'max-content' };
  }
  el.removeAttribute('data-structured-width');
  // Clear the synthetic width if the user switches to a Fill shorthand.
  return previous && !styles.width ? { ...styles, width: '' } : styles;
}
