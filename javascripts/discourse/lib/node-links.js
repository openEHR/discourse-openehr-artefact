// SPDX-FileCopyrightText: 2026 openEHR contributors
// SPDX-License-Identifier: Apache-2.0

import { visibleNodes } from "./view-dom.js";

const PART = /^[a-z0-9]{2,30}$/;
const POST = /^[1-9]\d{0,15}$/;

// Compact, deterministic identifiers, not credentials or integrity checks.
export function fingerprint(value) {
  let a = 2166136261, b = 5381;
  for (let i = 0; i < value.length; i++) {
    const byte = value.charCodeAt(i);
    a = Math.imul(a ^ byte, 16777619);
    b = Math.imul(b, 33) ^ byte;
  }
  return (a >>> 0).toString(36).padStart(7, "0") + (b >>> 0).toString(36).padStart(7, "0");
}

export function parseNodeLink(hash) {
  const result = /^#openehr-node=([^.]*)\.([^.]*)\.([^.]*)$/.exec(hash);
  if (!result) { return null; }
  const [, post, artefact, node] = result;
  return POST.test(post) && PART.test(artefact) && PART.test(node) ? { post, artefact, node } : null;
}

export function nodeLink(postUrl, origin, post, artefact, node) {
  const hash = `#openehr-node=${post}.${artefact}.${node}`;
  if (!parseNodeLink(hash)) { return null; }
  try {
    const url = new URL(postUrl, origin);
    if (url.origin !== origin || url.username || url.password || !/\/t\//.test(url.pathname)) { return null; }
    url.hash = hash;
    url.search = "";
    return url.href;
  } catch { return null; }
}

export function indexTree(tree, idForNode) {
  const { rows, truncated } = visibleNodes(tree, new Set(), 20_000, false);
  const repeated = new Map();
  const byKey = new Map();
  const byId = new Map();
  const byNode = new WeakMap();
  for (const row of rows) {
    const { node, key } = row;
    const originalId = idForNode?.(node);
    if (idForNode && !originalId) { continue; }
    const stablePath = [node.path, node.nodeId, node.archetypeId].some(Boolean);
    const keyHash = fingerprint(JSON.stringify(stablePath
      ? [node.path, node.nodeId, node.archetypeId, node.rmType, Boolean(node.group), Boolean(node.slotGroup)] : [key]));
    const count = repeated.get(keyHash) ?? 0;
    repeated.set(keyHash, count + 1);
    row.id = originalId ?? keyHash + count.toString(36);
    row.search = [node.label, node.nodeId, node.archetypeId, node.path, node.wtPath].filter(Boolean).join("\n").toLowerCase();
    byKey.set(key, row);
    byId.set(row.id, row);
    byNode.set(node, row);
  }
  return { rows: [...byKey.values()], byKey, byId, byNode, truncated };
}

// Hide RM headings without changing the path, data or permalink of a visible node.
export function treeWithoutRmGroups(tree, originalIndex) {
  const originals = new WeakMap();
  function project(node) {
    const children = node.children?.flatMap((child) => child.group ? project(child).children ?? [] : [project(child)]);
    if (!children?.length && !node.children?.length) { return node; }
    const copy = { ...node, children };
    originals.set(copy, node);
    return copy;
  }
  const result = project(tree);
  const index = indexTree(result, (node) => originalIndex.byNode.get(originals.get(node) ?? node)?.id);
  index.truncated ||= originalIndex.truncated;
  return { tree: result, index };
}

export function searchTree(index, query, limit = 12) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) { return { matches: [], more: false }; }
  const matches = [];
  let more = false;
  for (const row of index.rows) {
    if (!terms.every((term) => row.search.includes(term))) { continue; }
    if (matches.length === limit) { more = true; break; }
    matches.push(row);
  }
  return { matches, more };
}

export function ancestorsOf(key) {
  const chunks = key.split(".");
  return chunks.slice(1).map((_, i) => chunks.slice(0, i + 1).join("."));
}

export function rowsForTree(tree, index, folded, selected, limit) {
  const visible = visibleNodes(tree, folded, limit, false);
  if (!selected || visible.rows.some((row) => row.key === selected.key)) { return visible; }
  const parents = ancestorsOf(selected.key).map((key) => index.byKey.get(key)).filter(Boolean);
  const branch = visibleNodes(selected.node, folded, Math.max(1, limit - parents.length), true, undefined, selected.key);
  return {
    rows: [...parents, ...branch.rows.map((row) => ({ ...row, depth: row.depth + selected.depth }))],
    truncated: branch.truncated,
    focusedBranch: true,
  };
}
