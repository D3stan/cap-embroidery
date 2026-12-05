type Attr = string | number | boolean | null | undefined | ((e: Event) => void);
export type Kid = Node | string | number | null | undefined | false | Kid[];

/** h('button', { class: 'x', onclick: fn, 'aria-pressed': false, dataset: { a: 1 } }, 'Label'). false/null/undefined attrs are omitted. */
export function h<K extends keyof HTMLElementTagNameMap, A extends { [P in keyof A]: P extends 'dataset' ? Record<string, string | number> : Attr }>(
  tag: K, attrs?: A | null, ...kids: Kid[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries((attrs ?? {}) as Record<string, Attr | Record<string, string | number>>)) {
    const aria = k.startsWith('aria-'); // aria-*="false" is meaningful, keep it
    if (v == null || (v === false && !aria)) continue;
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'class') el.className = String(v);
    else el.setAttribute(k, v === true && !aria ? '' : String(v));
  }
  const add = (kid: Kid): void => {
    if (Array.isArray(kid)) kid.forEach(add);
    else if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
  };
  kids.forEach(add);
  return el;
}
