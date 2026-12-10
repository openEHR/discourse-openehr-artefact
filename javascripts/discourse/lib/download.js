// SPDX-FileCopyrightText: 2026 openEHR contributors
// SPDX-License-Identifier: Apache-2.0

import { makeZip } from "../vendor/explorer/zip.js";
import { sourceFromUrl } from "./source.js";

export function fileName(value, fallback = "artefact") {
  return String(value ?? "").split(/[\\/]/).at(-1).replace(/[^\p{L}\p{N}._ -]/gu, "_")
    .slice(0, 140).replace(/^[ .]+|[ .]+$/g, "") || fallback;
}

export async function fileArchive({ files, unresolved }) {
  let chars = 0;
  const entries = [];
  const names = new Set();
  const sources = ["openEHR artefact files"];
  for (const file of files) {
    if (typeof file.text !== "string") { continue; }
    chars += file.text.length;
    if (chars > 24 * 1024 * 1024) { throw new Error("Archive too large"); }
    const adl = /\.adls?$/i.test(file.name ?? "");
    const folder = adl ? "archetypes" : "templates";
    const safe = fileName(file.name);
    let name = `${folder}/${safe}`;
    for (let i = 2; names.has(name.toLowerCase()); i++) { name = `${folder}/${i}-${safe}`; }
    names.add(name.toLowerCase());
    entries.push({ name, text: file.text });
    const source = sourceFromUrl(file.url)?.viewUrl;
    sources.push(`${name}${source ? `  ${source}` : ""}`);
  }
  for (const id of unresolved ?? []) { sources.push(`Not found: ${String(id).replace(/[\r\n]/g, " ")}`); }
  return makeZip([...entries, { name: "FILES.txt", text: `${sources.join("\n")}\n` }]);
}

export function downloadBlob(blob, name) {
  const href = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement("a"), { href, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}
