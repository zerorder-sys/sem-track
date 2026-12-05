// Target a surface without adding attributes to React's server-rendered markup.
export function glassSelector(element: HTMLElement) {
  const parts: string[] = [];
  let node: Element | null = element;
  while (node && node !== document.body) {
    let index = 1;
    for (let sibling = node.previousElementSibling; sibling; sibling = sibling.previousElementSibling)
      if (sibling.localName === node.localName) index++;
    parts.unshift(`${CSS.escape(node.localName)}:nth-of-type(${index})`);
    node = node.parentElement;
  }
  return node === document.body ? ["body", ...parts].join(" > ") : null;
}
