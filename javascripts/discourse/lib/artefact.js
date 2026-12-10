// SPDX-FileCopyrightText: 2026 openEHR contributors
// SPDX-License-Identifier: Apache-2.0

import { analyse } from "../vendor/explorer/model.js";
import { collectFileSet, loadTemplate, parentArchetypeId, templateKind } from "../vendor/explorer/template.js";
import { publicFetch, readText } from "./public-fetch.js";
import { sourceFromUrl } from "./source.js";

export async function loadArtefact(url, signal, parserModule) {
  const source = sourceFromUrl(url);
  if (!source) {
    throw new Error("Unsupported source");
  }
  const response = await publicFetch(source.fetchUrl, { signal });
  if (!response.ok) {
    throw new Error(`Source returned ${response.status}`);
  }
  const text = await readText(response, 4 * 1024 * 1024);
  const kind = templateKind(source.path, text);
  const file = { name: source.path.split("/").at(-1), text, url: source.viewUrl };
  const ehrtslib = await parserModule();
  const document = kind
    ? await loadTemplate(ehrtslib, { src: source, text })
    : { view: (lang) => analyse(ehrtslib.parser, text, lang), files: [file] };

  const files = document.files?.filter((f) => typeof f.text === "string") ?? [file];
  return {
    document,
    files,
    kind: kind ?? "archetype",
    collectFiles: kind || parentArchetypeId(text) ? () => kind
      ? { files, unresolved: document.unresolved }
      : collectFileSet(ehrtslib, { src: source, text }) : null,
  };
}
