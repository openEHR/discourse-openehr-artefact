// SPDX-FileCopyrightText: 2026 openEHR contributors
// SPDX-License-Identifier: Apache-2.0

export function element(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  node.append(...children.filter((child) => child !== null && child !== undefined));
  return node;
}

export function button(label, onClick) {
  const node = element("button", "btn btn-default", label);
  node.type = "button";
  node.addEventListener("click", onClick);
  return node;
}

// Keys refer to positions in the parsed tree, not to potentially repeated node IDs.
export function visibleNodes(tree, folded, limit, includeRoot = true, childrenOf = (node) => node.children ?? [], startKey = "0") {
  const stack = [{ node: tree, key: startKey, depth: 0, parent: null }];
  const rows = [];
  while (stack.length && rows.length < limit) {
    const row = stack.pop();
    if (includeRoot || row.parent !== null) {
      rows.push(row);
    }
    if (folded.has(row.key)) {
      continue;
    }
    const children = childrenOf(row.node);
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push({ node: children[i], key: `${row.key}.${i}`, depth: row.depth + 1, parent: row.key });
    }
  }
  return { rows, truncated: stack.length > 0 };
}
