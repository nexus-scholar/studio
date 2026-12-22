/**
 * Small DOM helpers shared by the examples.
 *
 * The examples are classic browser scripts, so a missing element is a broken
 * document rather than a recoverable condition: fail loudly with the selector.
 */
export function queryRequired<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Expected an element matching "${selector}"`);
  return element;
}
