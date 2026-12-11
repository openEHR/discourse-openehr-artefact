// SPDX-FileCopyrightText: 2026 openEHR contributors
// SPDX-License-Identifier: Apache-2.0

import { splitTerm } from "../vendor/explorer/model.js";
import { languageOf, tokenize } from "../vendor/explorer/syntax.js";
import { loadArtefact } from "./artefact.js";
import { downloadBlob, fileArchive, fileName } from "./download.js";
import { renderMindMap } from "./mind-map.js";
import { metadataLinks } from "./metadata-links.js";
import { ancestorsOf, fingerprint, indexTree, nodeLink, parseNodeLink, rowsForTree, searchTree, treeWithoutRmGroups } from "./node-links.js";
import { VIEWS, artefactView, sourceFromUrl } from "./source.js";
import { bindingHref } from "./terminology-links.js";
import { button, element } from "./view-dom.js";
import { loadWhenVisible, shouldAutoLoad } from "./visible-load.js";

const decorated = new WeakSet();

function list(entries) {
  return entries.length ? element("ul", null, ...entries.map((v) => element("li", null, String(v)))) : null;
}

function bindingBadges(bindings, t) {
  return (Array.isArray(bindings) ? bindings : []).flatMap((binding) => {
    const label = binding.code ? [binding.terminology, binding.code].filter(Boolean).join(": ") : binding.label;
    if (!label) { return []; }
    const href = bindingHref(binding);
    if (!href) { return [badge(label, "coded", binding.title)]; }
    const link = element("a", "openehr-artefact__badge openehr-artefact__binding", label);
    link.dataset.family = "coded";
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.setAttribute("aria-description", t("new_tab"));
    return [link];
  });
}

function badge(label, family, title) {
  const span = element("span", "openehr-artefact__badge", label);
  span.dataset.family = family;
  if (title) { span.title = title; }
  return span;
}

function typeFamily(type) {
  if (/CODED|ORDINAL|SCALE|CODE_PHRASE|BOOLEAN/.test(type)) { return "coded"; }
  if (/QUANTITY|COUNT|PROPORTION|DURATION/.test(type)) { return "quantity"; }
  if (/DATE|TIME/.test(type)) { return "time"; }
  if (/TEXT|URI/.test(type)) { return "text"; }
  return "other";
}

function typeLabel(type) {
  return String(type).replace(/^DV_/, "").toLowerCase().replaceAll("_", " ");
}

function constraintsOf(node, technical, t) {
  const values = [];
  for (const dt of node.dataTypes ?? []) {
    for (const code of dt.codes ?? []) {
      values.push(element("li", null,
        code.value === undefined ? null : badge(String(code.value), "coded"),
        technical && code.code ? element("code", "openehr-artefact__technical-code", code.code) : null,
        code.text, ...bindingBadges(code.bindings, t)));
    }
    for (const detail of dt.details ?? []) {
      if (typeof detail === "string") {
        values.push(element("li", null, detail));
        continue;
      }
      const items = detail.items.flatMap((value, i) => {
        const { code, text } = splitTerm(value);
        return [i ? "; " : null, technical && code ? element("code", "openehr-artefact__technical-code", code) : null, text];
      });
      values.push(element("li", null, element("strong", "openehr-artefact__constraint-kind", `${detail.label}: `), ...items));
    }
  }
  for (const [label, entries] of [["includes", node.slot?.includes ?? node.slotGroup?.includes], ["excludes", node.slot?.excludes]]) {
    if (entries?.length) {
      values.push(element("li", null, element("strong", "openehr-artefact__constraint-kind", `${t(label)}: `), entries.join(", ")));
    }
  }
  const shown = values.slice(0, 6);
  if (!shown.length) { return null; }
  const first = element("ul", "openehr-artefact__constraints", ...shown);
  if (values.length <= shown.length) { return first; }
  return element("div", null, first, element("details", null,
    element("summary", null, t("more_values", { count: values.length - shown.length })),
    element("ul", "openehr-artefact__constraints", ...values.slice(shown.length))));
}

function dataTable(tree, index, state, t, { redraw, copyNode, linkIcon, showFullTree }) {
  const limit = 400;
  const selected = index.byId.get(state.node);
  const { rows, truncated, focusedBranch } = rowsForTree(tree, index, state.tableFolded, selected, limit);
  const head = element("thead", null, element("tr", null, ...["item", "description", "values"].map((label) => {
    const th = element("th", null, t(label));
    th.scope = "col";
    th.setAttribute("role", "columnheader");
    return th;
  })));
  head.setAttribute("role", "rowgroup");
  head.firstElementChild.setAttribute("role", "row");
  const body = element("tbody");
  body.setAttribute("role", "rowgroup");
  for (const { node, key, depth } of rows) {
    const open = !state.tableFolded.has(key);
    let title = element("strong", null, node.label);
    if (node.children?.length) {
      title = button(node.label, () => {
        if (open) {
          state.tableFolded.add(key);
          if (selected?.key.startsWith(`${key}.`)) { state.node = null; }
        } else {
          state.tableFolded.delete(key);
        }
        redraw(`table-${key}`);
      });
      title.className = "btn btn-flat openehr-artefact__branch";
      title.dataset.focus = `table-${key}`;
      title.setAttribute("aria-expanded", String(open));
      title.prepend(element("span", "openehr-artefact__twisty"));
    }
    const types = (node.dataTypes ?? []).map(({ type }) => type).filter(Boolean);
    const meta = types.map((type) => badge(typeLabel(type), typeFamily(type), type));
    if (node.occurrences && !node.group) { meta.unshift(element("span", "openehr-artefact__occurrence", node.occurrences)); }
    if (node.slot || node.slotGroup) { meta.push(badge(t("slot"), "slot")); }
    if (node.rmType === "CLUSTER" && !node.slot) { meta.push(badge(t("cluster"), "cluster")); }
    if (node.missing || node.hidden) { meta.push(badge(t(node.missing ? "missing" : "hidden"), "time")); }
    const info = index.byKey.get(key);
    const labelRow = element("div", "openehr-artefact__node-label", title);
    if (copyNode && info) {
      const text = t("copy_node_link", { label: node.label });
      const icon = linkIcon?.();
      const copy = button(icon ?? t("link"), () => copyNode(info.id));
      copy.className = "btn btn-flat openehr-artefact__node-link";
      copy.title = text;
      copy.setAttribute("aria-label", text);
      if (icon) { icon.setAttribute("aria-hidden", "true"); }
      labelRow.append(copy);
    }
    const item = element("div", "openehr-artefact__node-item", labelRow);
    item.dataset.indent = Math.min(Math.max(depth - 1, 0), 4);
    if (meta.length) {
      item.append(element("div", "openehr-artefact__badges", ...meta));
    }
    if (node.archetypeId) { item.append(element("small", "openehr-artefact__model-id", node.archetypeId)); }
    const path = state.pathStyle === "flat" ? node.wtPath : node.path;
    if (state.technical && path) {
      item.append(element("code", "openehr-artefact__technical-path", path));
    }
    const bindings = bindingBadges(node.bindings, t);
    if (bindings.length) {
      item.append(element("div", "openehr-artefact__badges", ...bindings));
    }
    const description = node.description && !/^(\*|@ internal @)$/.test(String(node.description).trim()) && node.description !== node.label ? node.description : null;
    const label = element("th", null, item);
    label.scope = "row";
    label.setAttribute("role", "rowheader");
    const descCell = element("td", "openehr-artefact__description-cell", description ? element("p", null, description) : null,
      node.comment ? element("p", "openehr-artefact__comment", element("strong", null, `${t("comment")}: `), node.comment) : null,
      node.renamedFrom ? element("small", "openehr-artefact__comment", `${t("archetype_name")}: ${node.renamedFrom}`) : null);
    const values = constraintsOf(node, state.technical, t);
    const valCell = element("td", "openehr-artefact__values-cell", values ? element("div", "openehr-artefact__mobile-label", t("values")) : null, values);
    descCell.setAttribute("role", "cell");
    valCell.setAttribute("role", "cell");
    const row = element("tr", node.group ? "is-group" : node.archetypeId && node.children?.length ? "is-section" : null,
      label,
      descCell, valCell);
    row.setAttribute("role", "row");
    if (info?.id === state.node && selected) {
      row.classList.add("is-selected");
      row.tabIndex = -1;
      row.dataset.focus = "selected-node";
    }
    body.append(row);
  }
  const table = element("table", null, head, body);
  table.setAttribute("role", "table");
  const scroll = element("div", "openehr-artefact__table", table);
  scroll.tabIndex = 0;
  scroll.setAttribute("aria-label", t("item"));
  const scope = focusedBranch ? element("div", "openehr-artefact__branch-scope", t("showing_branch"), button(t("show_full_tree"), showFullTree)) : null;
  return element("div", null, scope, scroll, truncated ? element("p", null, t("limited", { count: limit })) : null);
}

function treeSearch(index, state, t, choose, close) {
  const input = element("input");
  input.type = "search";
  input.maxLength = 300;
  input.value = state.query;
  input.placeholder = t("find_placeholder");
  input.dataset.focus = "query";
  const hits = element("ul", "openehr-artefact__find-results");
  const status = element("p", "openehr-artefact__find-status");
  status.setAttribute("role", "status");
  let matches;
  function populate() {
    let more;
    ({ matches, more } = searchTree(index, input.value));
    const hasQuery = Boolean(input.value.trim());
    hits.hidden = !matches.length;
    status.hidden = !hasQuery;
    status.textContent = !matches.length ? t("find_empty") : more ? t("find_more") : t("find_count", { count: matches.length });
    hits.replaceChildren(...matches.map(({ node, id }) => {
      const hit = button(node.label ?? node.nodeId, () => choose(id));
      hit.className = "btn btn-flat";
      const path = state.technical && state.pathStyle === "flat" ? node.wtPath : node.path;
      if (path || node.nodeId) { hit.append(element("small", null, path || node.nodeId)); }
      return element("li", null, hit);
    }));
  }
  input.addEventListener("input", () => { state.query = input.value; populate(); });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && matches?.length) { event.preventDefault(); choose(matches[0].id); }
  });
  populate();
  return element("div", "openehr-artefact__find",
    element("div", "openehr-artefact__find-field", element("label", null, t("find_label"), input), button(t("close_find"), close)),
    status, hits, index.truncated ? element("small", null, t("find_limited")) : null);
}

function select(label, options, value, change, key) {
  const control = element("select");
  for (const { name, id } of options) {
    const option = element("option", null, name);
    option.value = id;
    control.append(option);
  }
  control.value = value;
  control.dataset.focus = key;
  control.addEventListener("change", (event) => change(event.target.value));
  return element("label", "openehr-artefact__field", label, control);
}

function checkbox(label, checked, change, key) {
  const control = element("input");
  control.type = "checkbox";
  control.checked = checked;
  control.dataset.focus = key;
  control.addEventListener("change", () => change(control.checked));
  return element("label", "openehr-artefact__field", control, label);
}

function markExternalLink(link, icon, description) {
  const original = ["target", "rel", "aria-description"].map((key) => [key, link.getAttribute(key)]);
  if (icon) {
    icon.setAttribute("aria-hidden", "true");
    icon.classList.add("openehr-artefact__external-icon");
    link.append(icon);
  }
  link.target = "_blank";
  link.relList.add("noopener", "noreferrer");
  link.setAttribute("aria-description", description);
  return () => {
    icon?.remove();
    for (const [attribute, value] of original) {
      if (value === null) {
        link.removeAttribute(attribute);
      } else {
        link.setAttribute(attribute, value);
      }
    }
  };
}

function sourceCode(file, t) {
  const { text = "", name = "" } = file ?? {};
  const tokens = tokenize(text, languageOf(name, text));
  const code = element("code");
  if (tokens) {
    const fragment = document.createDocumentFragment();
    for (const [kind, value] of tokens) {
      fragment.append(kind ? element("span", `openehr-artefact__syntax-${kind}`, value) : value);
    }
    code.append(fragment);
  } else {
    code.textContent = text;
  }
  const pre = element("pre", "openehr-artefact__source", code);
  pre.tabIndex = 0;
  pre.setAttribute("aria-label", t("source_file"));
  return pre;
}

function artefactDetails(meta, tree, t) {
  const rows = [
    ["author", [meta?.author?.name, meta?.author?.organisation].filter(Boolean).join(", ")],
    ["purpose", meta?.purpose], ["use", meta?.use], ["misuse", meta?.misuse],
    ["keywords", Array.isArray(meta?.keywords) ? meta.keywords.join(", ") : null],
    ["references", meta?.other?.references], ["copyright", meta?.copyright],
    ["licence", meta?.other?.licence ?? meta?.other?.license], ["comment", tree.comment],
  ].filter(([, value]) => value);
  if (!rows.length) { return null; }
  const fields = element("dl", null, ...rows.flatMap(([label, value]) => [
    element("dt", null, t(label)), element("dd", null, ...metadataLinks(String(value)).map(({ text, href }) => {
      if (!href) { return text; }
      const link = element("a", null, text);
      link.href = href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.setAttribute("aria-description", t("new_tab"));
      return link;
    })),
  ]));
  return element("details", "openehr-artefact__about", element("summary", null, t("about")), fields);
}

export function decorateArtefacts(cooked, translate, parserModule, externalIcon, mapModule, options = {}) {
  const cleanups = [];
  const seenSources = new Map();
  for (const wrap of cooked.querySelectorAll('div.d-wrap[data-wrap="openehr-artefact"]')) {
    const sourceLinks = wrap.querySelectorAll(":scope > p > a[href], :scope > a[href]");
    const source = sourceLinks.length === 1 && sourceFromUrl(sourceLinks[0].getAttribute("href"));
    const sourceKey = source && fingerprint(source.fetchUrl);
    const occurrence = seenSources.get(sourceKey) ?? 0;
    seenSources.set(sourceKey, occurrence + 1);
    if (decorated.has(wrap)) { continue; }
    decorated.add(wrap);
    const panel = element("section", "openehr-artefact");
    const t = (key, options) => translate(`reader.${key}`, options);
    if (source) {
      cleanups.push(markExternalLink(sourceLinks[0], externalIcon?.(), t("new_tab")));
      const post = wrap.closest("blockquote, aside.quote") ? null : options.post;
      cleanups.push(mountViewer(panel, source.viewUrl, wrap.dataset.view, translate, t, parserModule, mapModule, {
        post, artefact: sourceKey + occurrence.toString(36), openWide: options.openWide,
        linkIcon: options.linkIcon, searchIcon: options.searchIcon,
        autoLoad: shouldAutoLoad(wrap.dataset.load, options.loadingPolicy),
      }));
    } else {
      panel.append(element("p", null, t("invalid")));
    }
    wrap.append(panel);
    cleanups.push(() => { decorated.delete(wrap); panel.remove(); });
  }
  return () => cleanups.forEach((cleanup) => cleanup());
}

function mountViewer(panel, url, defaultView, translate, t, parserModule, mapModule, { post, artefact, openWide, linkIcon, searchIcon, autoLoad }) {
  let active = true;
  let controller;
  let loaded;
  let viewResult;
  let canonicalIndex;
  let displayTree;
  let mapViewport;
  let index;
  let widePending = false;
  let closeWide;
  let seenHash;
  let stopWatching;
  let loading = false;
  const events = new AbortController();
  const postId = post?.id == null ? null : String(post.id);
  const postUrl = post?.urlWithNumber ?? post?.url;
  const state = {
    view: artefactView(defaultView),
    tableFolded: new Set(),
    technical: false,
    pathStyle: "aql",
    showGroups: true,
    showContext: false,
    displayOptionsOpen: false,
    mapDetailsOpen: false,
    mapOptions: { occurrences: true, types: true, archetype_ids: true, values: true },
    file: 0,
    findOpen: false,
    query: "",
    node: null,
    missingNode: false,
  };

  function targetFromHash() {
    const target = parseNodeLink(window.location.hash);
    return target?.post === postId && target.artefact === artefact ? target.node : null;
  }

  function supportsContext() {
    return ["t.json", "opt", "wt"].includes(loaded.kind);
  }

  function updatePresentation() {
    const folded = [...state.tableFolded].map((key) => index?.byKey.get(key)?.id);
    ({ tree: displayTree, index } = state.showGroups
      ? { tree: viewResult.tree, index: canonicalIndex }
      : treeWithoutRmGroups(viewResult.tree, canonicalIndex));
    state.tableFolded = new Set(folded.map((id) => index.byId.get(id)?.key).filter(Boolean));
  }

  function setResult(result, resultIndex = indexTree(result.tree)) {
    viewResult = result;
    canonicalIndex = resultIndex;
    updatePresentation();
  }

  function readView(language, showContext) {
    const result = loaded.document.view(language, { showContext });
    if (!result.tree) { throw new Error("Artefact has no tree"); }
    return result;
  }

  function selectNode(id) {
    if (!canonicalIndex.byId.has(id) && !state.showContext && supportsContext()) {
      const result = readView(viewResult.language, true);
      const resultIndex = indexTree(result.tree);
      if (resultIndex.byId.has(id)) {
        state.showContext = true;
        setResult(result, resultIndex);
      }
    }
    if (!index.byId.has(id) && canonicalIndex.byId.has(id)) {
      state.showGroups = true;
      updatePresentation();
    }
    const selected = index.byId.get(id);
    state.view = "tree";
    state.node = selected ? id : null;
    state.missingNode = !selected;
    if (selected) {
      for (const key of ancestorsOf(selected.key)) { state.tableFolded.delete(key); }
    }
  }

  function reveal(id) {
    try {
      selectNode(id);
      render(state.node ? "selected-node" : "tree");
    } catch { failure(); }
  }

  if (postUrl) {
    window.addEventListener("hashchange", () => {
      if (window.location.hash === seenHash) { return; }
      seenHash = window.location.hash;
      const target = targetFromHash();
      if (!target) { return; }
      if (index) { reveal(target); }
      else { loadButton.textContent = t("load_linked"); }
    }, { signal: events.signal });
  }

  async function widen() {
    if (widePending || closeWide || !openWide || !panel.isConnected) { return; }
    const anchor = document.createComment("openEHR artefact viewer");
    panel.before(anchor);
    widePending = true;
    try {
      await openWide({ title: viewResult.tree.label, attach: (host, close) => {
        if (!active) { queueMicrotask(close); return; }
        closeWide = close;
        host.append(panel);
        return () => {
          closeWide = null;
          if (active && anchor.isConnected) {
            anchor.after(panel);
            panel.querySelector('[data-focus="wide"]')?.focus({ preventScroll: true });
          }
        };
      } });
    } finally {
      // A service close can resolve before Ember tears down the modal modifier.
      if (active && anchor.isConnected && panel.parentElement !== anchor.parentElement) {
        anchor.after(panel);
        panel.querySelector('[data-focus="wide"]')?.focus({ preventScroll: true });
      }
      anchor.remove();
      widePending = false;
    }
  }

  function render(focus) {
    state.displayOptionsOpen = panel.querySelector(".openehr-artefact__display-options")?.open ?? state.displayOptionsOpen;
    mapViewport?.destroy();
    mapViewport = null;
    const tree = displayTree;
    const title = element("h3", null, tree.label);
    title.tabIndex = -1;
    title.dataset.focus = "title";
    const identity = [viewResult.meta?.archetypeId, viewResult.meta?.lifecycle, viewResult.detectedVersion].filter(Boolean).join(" · ");
    const description = tree.description && tree.description !== tree.label ? tree.description : viewResult.meta?.purpose;
    const overview = element("div", "openehr-artefact__heading", title, identity ? element("p", null, identity) : null, description ? element("p", null, description) : null);
    const rootBindings = bindingBadges(tree.bindings, t);
    if (rootBindings.length) { overview.append(element("div", "openehr-artefact__badges", ...rootBindings)); }
    const about = artefactDetails(viewResult.meta, tree, t);
    if (about) {
      about.open = Boolean(panel.querySelector(".openehr-artefact__about")?.open);
      overview.append(about);
    }
    const views = element("div", "openehr-artefact__views");
    views.setAttribute("role", "group");
    views.setAttribute("aria-label", t("view_group"));
    const tools = element("div", "openehr-artefact__tools");
    const toolbar = element("div", "openehr-artefact__toolbar", views, tools);
    const settings = element("div", "openehr-artefact__controls openehr-artefact__settings");
    const viewControls = element("div", "openehr-artefact__controls");
    const actions = [];
    for (const key of VIEWS) {
      const control = button(translate(`views.${key}`), () => {
        if (state.view === key) { return; }
        state.view = key;
        render(key);
      });
      control.dataset.focus = key;
      control.setAttribute("aria-pressed", String(state.view === key));
      views.append(control);
    }
    const searchExpanded = state.findOpen && state.view === "tree";
    const find = button(t("find"), () => {
      state.findOpen = !searchExpanded;
      state.view = "tree";
      render(state.findOpen ? "query" : "find");
    });
    find.dataset.focus = "find";
    find.setAttribute("aria-expanded", String(searchExpanded));
    find.classList.replace("btn-default", "btn-flat");
    const icon = searchIcon?.();
    if (icon) {
      icon.setAttribute("aria-hidden", "true");
      find.prepend(icon);
    }
    tools.append(find);
    if (openWide) {
      const wide = button(t("open_wider"), widen);
      wide.classList.replace("btn-default", "btn-flat");
      wide.classList.add("openehr-artefact__open-wide");
      wide.setAttribute("aria-haspopup", "dialog");
      wide.dataset.focus = "wide";
      tools.append(wide);
    }
    const languages = viewResult.languages ?? loaded.document.languages;
    if (Array.isArray(languages) && languages.length > 1) {
      settings.append(select(t("language"), languages.map((language) => ({ id: language, name: language })), viewResult.language, (language) => {
        try {
          setResult(readView(language, state.showContext));
          render("language");
        } catch {
          failure();
        }
      }, "language"));
    }

    if (loaded.collectFiles) {
      const archiveStatus = element("span");
      archiveStatus.setAttribute("role", "status");
      const archiveButton = button(t("download_files"), async () => {
        archiveButton.disabled = true;
        archiveStatus.textContent = t("preparing_files");
        try {
          const blob = await fileArchive(await loaded.collectFiles());
          if (active) { downloadBlob(blob, `${fileName(viewResult.meta?.archetypeId ?? tree.label)}.zip`); }
          archiveStatus.textContent = "";
        } catch {
          archiveStatus.textContent = t("download_failed");
        } finally {
          archiveButton.disabled = false;
        }
      });
      actions.push(archiveButton, archiveStatus);
    }

    let body;
    let search;
    const linkStatus = element("span", "openehr-artefact__link-status");
    linkStatus.setAttribute("role", "status");
    if (state.view !== "source") {
      viewControls.append(checkbox(t("technical"), state.technical, (checked) => {
        state.technical = checked;
        render("technical");
      }, "technical"));
      if (state.view === "tree" && state.technical) {
        const derived = ["archetype", "oet"].includes(loaded.kind);
        viewControls.append(select(t("path_format"), [
          { id: "aql", name: t("path_aql") }, { id: "flat", name: t(derived ? "path_flat_derived" : "path_flat") },
        ], state.pathStyle, (value) => { state.pathStyle = value; render("path-format"); }, "path-format"));
      }
      const fields = supportsContext() ? checkbox(t("rm_fields"), state.showContext, (checked) => {
        try {
          const result = readView(viewResult.language, checked);
          state.showContext = checked;
          setResult(result);
          render("rm-fields");
        } catch { failure(); }
      }, "rm-fields") : null;
      const groups = checkbox(t("rm_groups"), state.showGroups, (checked) => {
        state.showGroups = checked;
        updatePresentation();
        render("rm-groups");
      }, "rm-groups");
      const options = element("details", "openehr-artefact__display-options", element("summary", null, t("display_options")),
        element("div", "openehr-artefact__display-fields", groups, fields));
      options.open = state.displayOptionsOpen;
      viewControls.append(options);
    }
    if (state.view === "tree") {
      if (state.findOpen) {
        search = treeSearch(index, state, t, reveal, () => { state.findOpen = false; render("find"); });
      }
      const copyNode = postUrl && postId ? async (id) => {
        const link = nodeLink(postUrl, window.location.origin, postId, artefact, id);
        try {
          if (!link) { throw new Error("No post URL"); }
          await navigator.clipboard.writeText(link);
          linkStatus.textContent = t("link_copied");
        } catch { linkStatus.textContent = t("copy_failed"); }
      } : null;
      body = dataTable(tree, index, state, t, { redraw: render, copyNode, linkIcon, showFullTree: () => {
        state.node = null;
        render("tree");
      } });
    } else if (state.view === "mindmap") {
      mapViewport = renderMindMap(tree, viewResult.meta, state, t, mapModule);
      body = mapViewport.body;
      viewControls.append(...mapViewport.controls);
      actions.push(...mapViewport.actions);
    } else {
      if (loaded.files.length > 1) {
        viewControls.append(select(t("source_file"), loaded.files.map(({ name }, id) => ({ id, name })), state.file, (file) => {
          state.file = Number(file);
          render("file");
        }, "file"));
      }
      body = sourceCode(loaded.files[state.file], t);
      const wrap = element("input");
      wrap.type = "checkbox";
      wrap.checked = Boolean(state.wrapSource);
      body.classList.toggle("is-wrapped", wrap.checked);
      wrap.addEventListener("change", () => {
        state.wrapSource = wrap.checked;
        body.classList.toggle("is-wrapped", wrap.checked);
      });
      const status = element("span");
      status.setAttribute("role", "status");
      const fileUrl = state.file > 0 && sourceFromUrl(loaded.files[state.file]?.url)?.viewUrl;
      const link = fileUrl && element("a", "btn btn-default", t("open_file"));
      if (link) {
        link.href = fileUrl;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.setAttribute("aria-description", t("new_tab"));
      }
      viewControls.append(element("label", "openehr-artefact__field", wrap, t("wrap_lines")),
        button(t("copy_source"), async () => {
          try {
            await navigator.clipboard.writeText(loaded.files[state.file]?.text ?? "");
            status.textContent = t("copied");
          } catch { status.textContent = t("copy_failed"); }
        }), status);
      if (link) { viewControls.append(link); }
    }
    const unresolved = loaded.document.unresolved ?? [];
    const warning = unresolved.length ? element("p", "openehr-artefact__warning", t("missing_dependencies", { count: unresolved.length })) : null;
    const missingNode = state.missingNode && state.view === "tree" ? element("p", "openehr-artefact__warning", t("node_not_found")) : null;
    const notes = [...unresolved, ...(loaded.document.warnings ?? []), ...(viewResult.warnings ?? []), ...(viewResult.errors ?? [])].slice(0, 100);
    const details = notes.length ? element("details", "openehr-artefact__notes", element("summary", null, t("details")), list(notes.map((note) => typeof note === "string" ? note : JSON.stringify(note)))) : null;
    if (actions.length) {
      const exports = element("details", "openehr-artefact__exports", element("summary", null, t("export")),
        element("div", "openehr-artefact__export-actions", ...actions));
      settings.append(exports);
    }
    const scrollSelector = ".openehr-artefact__map, .openehr-artefact__table, .openehr-artefact__source";
    const scroll = panel.querySelector(scrollSelector);
    panel.replaceChildren(...[
      overview, toolbar, settings.childElementCount ? settings : null, search,
      warning, missingNode, linkStatus, viewControls, body, details,
    ].filter(Boolean));
    const nextScroll = panel.querySelector(scrollSelector);
    mapViewport?.mount();
    if (nextScroll && scroll && nextScroll.className === scroll.className && focus !== "file" && !mapViewport) {
      nextScroll.scrollLeft = scroll.scrollLeft;
      nextScroll.scrollTop = scroll.scrollTop;
    }
    if (focus) {
      const target = panel.querySelector(`[data-focus="${focus}"]`);
      if (focus === "selected-node") { target?.scrollIntoView({ block: "nearest", inline: "nearest" }); }
      target?.focus({ preventScroll: true });
    }
  }

  function failure({ focus = true } = {}) {
    index = null;
    canonicalIndex = null;
    mapViewport?.destroy();
    mapViewport = null;
    const message = element("p", null, t("error"));
    message.setAttribute("role", "status");
    const retry = button(t("retry"), () => start());
    panel.replaceChildren(message, retry);
    if (focus) { retry.focus(); }
  }

  async function start({ automatic = false } = {}) {
    if (!active || loading || index) { return; }
    stopWatching?.();
    loading = true;
    controller = new AbortController();
    const status = element("p", null, t("loading"));
    status.setAttribute("role", "status");
    status.tabIndex = -1;
    panel.replaceChildren(status);
    if (!automatic) { status.focus(); }
    try {
      loaded = await loadArtefact(url, controller.signal, parserModule);
      if (!active) {
        return;
      }
      setResult(readView(navigator.language?.split("-")[0], state.showContext));
      const target = targetFromHash();
      if (target && !automatic) { reveal(target); }
      else { render(automatic ? undefined : "title"); }
    } catch {
      if (active) {
        failure({ focus: !automatic });
      }
    } finally {
      loading = false;
    }
  }

  const loadButton = button(t(targetFromHash() ? "load_linked" : "load"), () => start());
  panel.append(loadButton);
  if (autoLoad && postId && !targetFromHash()) {
    stopWatching = loadWhenVisible(panel,
      () => active && !targetFromHash() && document.activeElement !== loadButton &&
        panel.closest("article[data-post-id]")?.dataset.postId === postId,
      () => start({ automatic: true }));
  }
  return () => {
    active = false;
    stopWatching?.();
    events.abort();
    closeWide?.();
    mapViewport?.destroy();
    controller?.abort();
  };
}
