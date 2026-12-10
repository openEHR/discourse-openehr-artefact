// SPDX-FileCopyrightText: 2026 openEHR contributors
// SPDX-License-Identifier: Apache-2.0

import { detailText } from "../vendor/explorer/model.js";
import { languageOf, tokenize } from "../vendor/explorer/syntax.js";
import { loadArtefact } from "./artefact.js";
import { downloadBlob, fileArchive, fileName } from "./download.js";
import { renderMindMap } from "./mind-map.js";
import { VIEWS, artefactView, sourceFromUrl } from "./source.js";
import { button, element, visibleNodes } from "./view-dom.js";

function list(entries) {
  return entries.length ? element("ul", null, ...entries.map((v) => element("li", null, String(v)))) : null;
}

function bindingsOf(bindings) {
  return (Array.isArray(bindings) ? bindings : []).map((binding) => [binding.terminology, binding.code].filter(Boolean).join(": ")).filter(Boolean);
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
        technical && code.code ? element("code", null, code.code) : null,
        code.text, ...bindingsOf(code.bindings).map((binding) => badge(binding, "coded"))));
    }
    for (const detail of dt.details ?? []) {
      const text = detailText(detail, technical);
      values.push(typeof detail === "string" ? element("li", null, text) :
        element("li", null, element("strong", "openehr-artefact__constraint-kind", `${detail.label}: `), text.slice(detail.label.length + 2)));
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

function dataTable(tree, state, t, redraw) {
  const limit = 400;
  const { rows, truncated } = visibleNodes(tree, state.tableFolded, limit, false);
  const head = element("thead", null, element("tr", null, ...["item", "description", "values"].map((label) => {
    const th = element("th", null, t(label));
    th.scope = "col";
    return th;
  })));
  const body = element("tbody");
  for (const { node, key, depth } of rows) {
    const open = !state.tableFolded.has(key);
    let title = element("strong", null, node.label);
    if (node.children?.length) {
      title = button(node.label, () => {
        if (open) {
          state.tableFolded.add(key);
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
    const item = element("div", "openehr-artefact__node-item", title);
    item.dataset.indent = Math.min(Math.max(depth - 1, 0), 4);
    if (meta.length) {
      item.append(element("div", "openehr-artefact__badges", ...meta));
    }
    if (node.archetypeId) { item.append(element("small", "openehr-artefact__model-id", node.archetypeId)); }
    if (state.technical && node.path) {
      item.append(element("code", null, node.path));
    }
    const bindings = bindingsOf(node.bindings);
    if (bindings.length) {
      item.append(element("div", "openehr-artefact__badges", ...bindings.map((binding) => badge(binding, "coded"))));
    }
    const description = node.description && !/^(\*|@ internal @)$/.test(String(node.description).trim()) && node.description !== node.label ? node.description : null;
    const label = element("th", null, item);
    label.scope = "row";
    body.append(element("tr", node.group ? "is-group" : node.archetypeId && node.children?.length ? "is-section" : null,
      label,
      element("td", null, description ? element("p", null, description) : null,
        node.comment ? element("p", "openehr-artefact__comment", element("strong", null, `${t("comment")}: `), node.comment) : null,
        node.renamedFrom ? element("small", "openehr-artefact__comment", `${t("archetype_name")}: ${node.renamedFrom}`) : null),
      element("td", null, constraintsOf(node, state.technical, t))
    ));
  }
  const scroll = element("div", "openehr-artefact__table", element("table", null, head, body));
  scroll.tabIndex = 0;
  scroll.setAttribute("aria-label", t("item"));
  return element("div", null, scroll, truncated ? element("p", null, t("limited", { count: limit })) : null);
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
    element("dt", null, t(label)), element("dd", null, String(value)),
  ]));
  return element("details", "openehr-artefact__about", element("summary", null, t("about")), fields);
}

export function decorateArtefacts(cooked, translate, parserModule, externalIcon, mapModule) {
  const cleanups = [];
  for (const wrap of cooked.querySelectorAll('div.d-wrap[data-wrap="openehr-artefact"]')) {
    if (wrap.querySelector(":scope > .openehr-artefact")) {
      continue;
    }
    const sourceLinks = wrap.querySelectorAll(":scope > p > a[href], :scope > a[href]");
    const source = sourceLinks.length === 1 && sourceFromUrl(sourceLinks[0].getAttribute("href"));
    const panel = element("section", "openehr-artefact");
    const t = (key, options) => translate(`reader.${key}`, options);
    if (source) {
      cleanups.push(markExternalLink(sourceLinks[0], externalIcon?.(), t("new_tab")));
      cleanups.push(mountViewer(panel, source.viewUrl, wrap.dataset.view, translate, t, parserModule, mapModule));
    } else {
      panel.append(element("p", null, t("invalid")));
    }
    wrap.append(panel);
    cleanups.push(() => panel.remove());
  }
  return () => cleanups.forEach((cleanup) => cleanup());
}

function mountViewer(panel, url, defaultView, translate, t, parserModule, mapModule) {
  let active = true;
  let controller;
  let loaded;
  let viewResult;
  let mapViewport;
  const state = {
    view: artefactView(defaultView),
    tableFolded: new Set(),
    technical: false,
    mapDetailsOpen: false,
    mapOptions: { occurrences: true, types: true, archetype_ids: true, values: true },
    file: 0,
  };

  function render(focus) {
    mapViewport?.destroy();
    mapViewport = null;
    const tree = viewResult.tree;
    const title = element("h3", null, tree.label);
    title.tabIndex = -1;
    title.dataset.focus = "title";
    const identity = [viewResult.meta?.archetypeId, viewResult.meta?.lifecycle, viewResult.detectedVersion].filter(Boolean).join(" · ");
    const description = tree.description && tree.description !== tree.label ? tree.description : viewResult.meta?.purpose;
    const overview = element("div", "openehr-artefact__heading", title, identity ? element("p", null, identity) : null, description ? element("p", null, description) : null);
    const about = artefactDetails(viewResult.meta, tree, t);
    if (about) { overview.append(about); }
    const controls = element("div", "openehr-artefact__controls");
    for (const key of VIEWS) {
      const control = button(translate(`views.${key}`), () => {
        state.view = key;
        render(key);
      });
      control.dataset.focus = key;
      control.setAttribute("aria-pressed", String(state.view === key));
      controls.append(control);
    }
    const languages = viewResult.languages ?? loaded.document.languages;
    if (Array.isArray(languages) && languages.length > 1) {
      controls.append(select(t("language"), languages.map((language) => ({ id: language, name: language })), viewResult.language, (language) => {
        try {
          const next = loaded.document.view(language);
          if (next.tree) {
            viewResult = next;
            render("language");
          }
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
      controls.append(archiveButton, archiveStatus);
    }

    let body;
    if (state.view === "tree") {
      const technical = element("input");
      technical.type = "checkbox";
      technical.checked = state.technical;
      technical.dataset.focus = "technical";
      technical.addEventListener("change", () => {
        state.technical = technical.checked;
        render("technical");
      });
      controls.append(element("label", "openehr-artefact__field", technical, t("technical")));
      body = dataTable(tree, state, t, render);
    } else if (state.view === "mindmap") {
      mapViewport = renderMindMap(tree, viewResult.meta, state, t, mapModule);
      body = mapViewport.body;
    } else {
      if (loaded.files.length > 1) {
        controls.append(select(t("source_file"), loaded.files.map(({ name }, id) => ({ id, name })), state.file, (file) => {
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
      const fileUrl = sourceFromUrl(loaded.files[state.file]?.url)?.viewUrl;
      const link = fileUrl && element("a", "btn btn-default", t("open_file"));
      if (link) {
        link.href = fileUrl;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.setAttribute("aria-description", t("new_tab"));
      }
      controls.append(element("label", "openehr-artefact__field", wrap, t("wrap_lines")),
        button(t("copy_source"), async () => {
          try {
            await navigator.clipboard.writeText(loaded.files[state.file]?.text ?? "");
            status.textContent = t("copied");
          } catch { status.textContent = t("copy_failed"); }
        }), status);
      if (link) { controls.append(link); }
    }
    const notes = [...(loaded.document.unresolved ?? []), ...(loaded.document.warnings ?? []), ...(viewResult.warnings ?? []), ...(viewResult.errors ?? [])].slice(0, 100);
    const details = notes.length ? element("details", "openehr-artefact__notes", element("summary", null, t("notes")), list(notes.map((note) => typeof note === "string" ? note : JSON.stringify(note)))) : null;
    const scrollSelector = ".openehr-artefact__map, .openehr-artefact__table, .openehr-artefact__source";
    const scroll = panel.querySelector(scrollSelector);
    panel.replaceChildren(...[overview, controls, body, details].filter(Boolean));
    const nextScroll = panel.querySelector(scrollSelector);
    mapViewport?.mount();
    if (nextScroll && scroll && nextScroll.className === scroll.className && focus !== "file" && !mapViewport) {
      nextScroll.scrollLeft = scroll.scrollLeft;
      nextScroll.scrollTop = scroll.scrollTop;
    }
    if (focus) {
      panel.querySelector(`[data-focus="${focus}"]`)?.focus({ preventScroll: true });
    }
  }

  function failure() {
    mapViewport?.destroy();
    mapViewport = null;
    const message = element("p", null, t("error"));
    message.setAttribute("role", "status");
    const retry = button(t("retry"), start);
    panel.replaceChildren(message, retry);
    retry.focus();
  }

  async function start() {
    controller = new AbortController();
    const status = element("p", null, t("loading"));
    status.setAttribute("role", "status");
    status.tabIndex = -1;
    panel.replaceChildren(status);
    status.focus();
    try {
      loaded = await loadArtefact(url, controller.signal, parserModule);
      if (!active) {
        return;
      }
      viewResult = loaded.document.view(navigator.language?.split("-")[0]);
      if (!viewResult.tree) {
        throw new Error("Artefact has no tree");
      }
      render("title");
    } catch {
      if (active) {
        failure();
      }
    }
  }

  panel.append(button(t("load"), start));
  return () => {
    active = false;
    mapViewport?.destroy();
    controller?.abort();
  };
}
