// Building and updating the page. Nodes are made once and changed in place, so a press, the focus
// and the scroll position survive every update.

/**
 * Makes an element. Props that start with "on" are listeners, `class` and names with a dash are
 * attributes, and the rest are properties. Children are nodes, text, or falsy to leave out.
 */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (name === 'class' || name === 'role' || name.includes('-')) node.setAttribute(name, value);
    else node[name] = value;
  }
  node.append(...children.flat().filter((child) => child || child === 0));
  return node;
}

/** An SVG element from its inner markup, which must be the game's own. Hidden from screen readers. */
export function svg(viewBox, markup, className) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  node.setAttribute('viewBox', viewBox);
  node.setAttribute('class', className);
  node.setAttribute('aria-hidden', 'true');
  node.innerHTML = markup;
  return node;
}

export function setText(node, text) {
  if (node.textContent !== String(text)) node.textContent = text;
}

/** Sets an attribute, or removes it when the value is null or false. */
export function setAttr(node, name, value) {
  if (value === null || value === false) node.removeAttribute(name);
  else if (node.getAttribute(name) !== String(value)) node.setAttribute(name, value);
}

/** Shows or hides a node, and returns whether it is shown. */
export function show(node, visible) {
  if (node.hidden === Boolean(visible)) node.hidden = !visible;
  return Boolean(visible);
}

const keys = new WeakMap(); // the key each row was made for

/**
 * Makes the children of `list` match `items`. A row keeps its element while its key stays, and is only
 * moved when the order changes. When a row goes that had the focus, the one in its place gets it.
 */
export function keyed(list, items, key, make, update) {
  const rows = new Map([...list.children].map((node) => [keys.get(node), node]));
  const wanted = new Set(items.map(key));
  let refocus = null;
  for (const [id, node] of rows) {
    if (wanted.has(id)) continue;
    if (node.contains(document.activeElement)) refocus = [...list.children].indexOf(node);
    node.remove();
    rows.delete(id);
  }

  let place = list.firstElementChild;
  for (const item of items) {
    const id = key(item);
    let node = rows.get(id);
    if (!node) {
      node = make(item);
      keys.set(node, id);
    }
    if (node === place) place = place.nextElementSibling;
    else list.insertBefore(node, place);
    update(node, item);
  }
  if (refocus !== null) (list.children[refocus] ?? list.lastElementChild)?.querySelector('button')?.focus();
}
