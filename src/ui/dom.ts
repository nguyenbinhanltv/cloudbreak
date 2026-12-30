/** Everything the interface builds goes through these helpers; text is always set as text, never as markup. */
type Attribute = string | number | boolean | null | undefined | ((event: never) => void);
export type Child = Node | string | null | undefined | false;

/** `h('button', { class: 'x', click: fn }, 'Text')`. A string in place of the attributes is the class name. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes?: string | Record<string, Attribute> | null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (typeof attributes === 'string') el.className = attributes;
  else if (attributes) {
    for (const [name, value] of Object.entries(attributes)) {
      if (value === null || value === undefined || value === false) continue;
      if (typeof value === 'function') el.addEventListener(name, value as EventListener);
      else el.setAttribute(name, value === true ? '' : String(value));
    }
  }
  append(el, children);
  return el;
}

/** An element with a Vietnamese name in it, of a place, a car or a driver. In the English interface a screen reader has to be told. */
export function named<K extends keyof HTMLElementTagNameMap>(tag: K, className: string | null, name: string): HTMLElementTagNameMap[K] {
  return h(tag, { class: className, lang: 'vi' }, name);
}

export function append(parent: Node, children: readonly Child[]): void {
  for (const child of children) {
    if (child) parent.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }
}

/** Replaces everything inside an element. */
export function fill(parent: Element, ...children: Child[]): void {
  parent.replaceChildren();
  append(parent, children);
}

/** Parses markup written in this code base (icons, outlines). Never pass outside text. */
export function svg(markup: string): SVGSVGElement {
  const template = document.createElement('template');
  template.innerHTML = markup.trim();
  return template.content.firstElementChild as SVGSVGElement;
}

let serial = 0;
/** Ids for labels and SVG references. */
export function uid(prefix: string): string {
  return `vn-${prefix}-${++serial}`;
}
