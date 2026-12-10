// SPDX-FileCopyrightText: 2026 openEHR contributors
// SPDX-License-Identifier: Apache-2.0

import { toMarkdown, toMindmapData } from "../vendor/explorer/model.js";
import { downloadBlob, fileName } from "./download.js";
import { button, element } from "./view-dom.js";

const NODE_LIMIT = 400;
let tooltipId = 0;

function exportSvg(svg, markmap, name) {
  const { x1, y1, x2, y2 } = markmap.state.rect;
  const copy = svg.cloneNode(true);
  const group = copy.querySelector(".markmap-node")?.parentElement;
  if (!group || !Number.isFinite(x2 - x1) || !Number.isFinite(y2 - y1)) { return; }
  group.removeAttribute("transform");
  copy.setAttribute("viewBox", `${x1 - 14} ${y1 - 14} ${x2 - x1 + 28} ${y2 - y1 + 28}`);
  copy.setAttribute("width", x2 - x1 + 28);
  copy.setAttribute("height", y2 - y1 + 28);
  const style = getComputedStyle(svg);
  for (const key of ["--markmap-text-color", "--markmap-circle-open-bg", "--map-line"]) {
    // Resolve any nested theme variables by sampling their computed use in the live diagram.
    const sample = key === "--markmap-text-color" ? svg.querySelector(".mm-label") :
      key === "--map-line" ? svg.querySelector(".markmap-link") : svg.querySelector("circle");
    const property = key === "--markmap-text-color" ? "color" : key === "--map-line" ? "stroke" : "fill";
    const value = sample ? getComputedStyle(sample)[property] : style.getPropertyValue(key);
    if (value) { copy.style.setProperty(key, value); }
  }
  copy.style.backgroundColor = getComputedStyle(svg.closest(".openehr-artefact")).backgroundColor;
  const selector = ".mm-box, .mm-badge, .mm-occ, .mm-meta, .mm-arch, .mm-ccode, .mm-val";
  const originals = svg.querySelectorAll(selector);
  for (const [i, node] of [...copy.querySelectorAll(selector)].entries()) {
    const computed = getComputedStyle(originals[i]);
    for (const property of ["color", "background-color", "border", "border-radius", "padding", "display", "font-size", "font-weight", "font-family"]) {
      node.style.setProperty(property, computed.getPropertyValue(property));
    }
  }
  downloadBlob(new Blob([new XMLSerializer().serializeToString(copy)], { type: "image/svg+xml;charset=utf-8" }), `${fileName(name)}.svg`);
}

export function mapData(tree, options) {
  let remaining = NODE_LIMIT;
  let limited = false;
  function bounded(node, depth = 0) {
    remaining--;
    const children = [];
    for (const child of node.children ?? []) {
      if (remaining <= 0 || depth >= 32) {
        limited = true;
        break;
      }
      children.push(bounded(child, depth + 1));
    }
    const boundedTypes = (node.dataTypes ?? []).slice(0, 20).map((dt) => {
      if (dt.codes?.length > 100) { limited = true; }
      return { ...dt, codes: (dt.codes ?? []).slice(0, 100) };
    });
    return { ...node, children, dataTypes: boundedTypes };
  }
  const model = bounded(tree);
  // Explorer builds a fixed set of label elements and escapes every model-derived interpolation.
  return { data: toMindmapData(model, options), limited };
}

export function renderMindMap(tree, meta, state, t, loadModule) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("aria-label", t("map_label"));
  const map = element("div", "openehr-artefact__map", svg);
  const status = element("p", "openehr-artefact__view-status");
  status.setAttribute("role", "status");
  map.append(status);
  let active = true;
  let markmap;
  let observer;
  let revision = 0;
  let refit = true;

  const fit = () => {
    refit = true;
    if (markmap?.state.data) { void markmap.fit(); }
  };
  const zoom = (factor) => {
    refit = false;
    return markmap?.rescale(factor);
  };
  const controls = element("div", "openehr-artefact__controls",
    button(t("fit_map"), fit),
    button(t("zoom_out"), () => zoom(0.8)),
    button(t("zoom_in"), () => zoom(1.25))
  );
  const copy = button(t("copy_markdown"), async () => {
    try {
      await navigator.clipboard.writeText(toMarkdown(tree, meta));
      status.textContent = t("copied");
    } catch {
      status.textContent = t("copy_failed");
    }
  });
  const download = button(t("download_svg"), () => exportSvg(svg, markmap, meta?.archetypeId ?? tree.label));
  download.disabled = true;
  const switches = element("div", "openehr-artefact__controls");
  const limited = element("p", null, t("map_limited"));
  limited.hidden = true;
  const tip = element("p", "openehr-artefact__map-tip");
  tip.id = `openehr-map-tip-${++tooltipId}`;
  tip.setAttribute("role", "tooltip");
  tip.hidden = true;
  map.append(tip);
  let tipOwner;
  let described;
  let hideTimer;
  const events = new AbortController();

  function hideTip() {
    clearTimeout(hideTimer);
    tip.hidden = true;
    tipOwner = null;
    described?.removeAttribute("aria-describedby");
    described = null;
  }

  function showTip(owner, pointer, focusTarget) {
    const text = owner?.getAttribute("data-desc");
    if (!text?.trim()) { return; }
    clearTimeout(hideTimer);
    if (tipOwner === owner && !tip.hidden && !focusTarget) { return; }
    described?.removeAttribute("aria-describedby");
    described = focusTarget;
    described?.setAttribute("aria-describedby", tip.id);
    tipOwner = owner;
    tip.textContent = text;
    tip.hidden = false;
    const viewport = map.getBoundingClientRect();
    const rect = owner.getBoundingClientRect();
    const x = (pointer?.clientX ?? rect.left + rect.width / 2) - viewport.left;
    const y = (pointer?.clientY ?? rect.bottom) - viewport.top;
    const gap = 8;
    const left = x + tip.offsetWidth + gap > map.clientWidth ? x - tip.offsetWidth - gap : x + gap;
    const top = y + tip.offsetHeight + gap > map.clientHeight ? y - tip.offsetHeight - gap : y + gap;
    tip.style.left = `${Math.max(gap, Math.min(left, map.clientWidth - tip.offsetWidth - gap))}px`;
    tip.style.top = `${Math.max(gap, Math.min(top, map.clientHeight - tip.offsetHeight - gap))}px`;
  }

  function labelBranches() {
    for (const label of svg.querySelectorAll("[data-desc]")) { label.setAttribute("tabindex", "0"); }
    for (const group of svg.querySelectorAll(".markmap-node")) {
      const circle = group.querySelector(":scope > circle");
      if (!circle) { continue; }
      circle.setAttribute("tabindex", "0");
      circle.setAttribute("role", "button");
      circle.setAttribute("aria-expanded", String(!group.classList.contains("markmap-fold")));
      circle.setAttribute("aria-label", t("map_branch", { label: group.querySelector(".mm-label")?.textContent ?? "" }));
    }
  }

  async function update() {
    if (!markmap) { return; }
    hideTip();
    const request = ++revision;
    const options = state.mapOptions;
    const { data, limited: wasLimited } = mapData(tree, {
      showOccurrences: options.occurrences, showTypes: options.types,
      showArchetypeIds: options.archetype_ids, showValues: options.values,
      showCodes: state.technical,
    });
    limited.hidden = !wasLimited;
    await markmap.setData(data);
    if (active && request === revision) {
      labelBranches();
      fit();
    }
  }

  for (const [name, checked] of Object.entries(state.mapOptions)) {
    const input = element("input");
    input.type = "checkbox";
    input.checked = checked;
    input.addEventListener("change", () => {
      state.mapOptions[name] = input.checked;
      void update().catch(() => { status.textContent = t("map_error"); });
    });
    switches.append(element("label", "openehr-artefact__field", input, t(`map_${name}`)));
  }
  const details = element("details", "openehr-artefact__map-details", element("summary", null, t("map_details")), switches);
  details.open = state.mapDetailsOpen;
  details.addEventListener("toggle", () => { if (active) { state.mapDetailsOpen = details.open; } });
  for (const event of ["mousedown", "touchstart", "wheel"]) {
    svg.addEventListener(event, (e) => { if (event !== "wheel" || e.ctrlKey) { refit = false; } }, { passive: true, capture: true });
  }
  map.addEventListener("pointerover", (event) => {
    if (tip.contains(event.target)) { clearTimeout(hideTimer); return; }
    const label = event.target.closest("[data-desc]");
    if (label && !event.buttons) { showTip(label, event); }
    else if (!described && !tip.hidden) {
      clearTimeout(hideTimer);
      hideTimer = setTimeout(hideTip, 180);
    }
  });
  map.addEventListener("pointerleave", () => { if (!described) { hideTip(); } });
  svg.addEventListener("pointerdown", hideTip);
  svg.addEventListener("wheel", hideTip, { passive: true });
  svg.addEventListener("focusin", async (event) => {
    const target = event.target;
    const group = target.closest(".markmap-node");
    const label = target.closest("[data-desc]") ?? group?.querySelector(".mm-label[data-desc]");
    if (!label) { return; }
    if (group?.__data__) { await markmap?.ensureVisible(group.__data__); }
    if (active && document.activeElement === target) { showTip(label, null, target); }
  });
  svg.addEventListener("focusout", hideTip);
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !tip.hidden && (svg.contains(document.activeElement) || map.matches(":hover"))) {
      event.preventDefault();
      event.stopPropagation();
      hideTip();
    }
  }, { capture: true, signal: events.signal });
  svg.addEventListener("click", () => requestAnimationFrame(() => { if (active) { labelBranches(); } }));
  svg.addEventListener("keydown", (event) => {
    if (["Enter", " "].includes(event.key) && event.target.matches("circle[role=button]")) {
      event.preventDefault();
      event.target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    }
  });
  const body = element("div", null, controls, details, map, limited);
  return {
    body,
    actions: [copy, download],
    async mount() {
      status.textContent = t("map_loading");
      try {
        const { Markmap } = await loadModule();
        if (!active) { return; }
        markmap = new Markmap(svg, {
          duration: 0, maxWidth: 300, spacingVertical: 7, paddingX: 10,
          scrollForPan: true, maxInitialScale: 1, color: () => "var(--map-line)",
        });
        await update();
        if (!active) { return; }
        status.textContent = "";
        download.disabled = false;
        observer = new ResizeObserver(() => { if (refit) { fit(); } });
        observer.observe(map);
      } catch {
        if (active) { status.textContent = t("map_error"); }
      }
    },
    destroy() {
      active = false;
      events.abort();
      hideTip();
      observer?.disconnect();
      markmap?.destroy();
    },
  };
}
