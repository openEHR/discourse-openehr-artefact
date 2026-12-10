// SPDX-FileCopyrightText: 2026 openEHR contributors
// SPDX-License-Identifier: Apache-2.0

import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";

const bundle = "assets/markmap.js";
const notices = "vendor-licenses/markmap-notices.txt";
const output = await build({
  stdin: { contents: 'export { Markmap } from "markmap-view";', resolveDir: process.cwd() },
  outfile: bundle,
  bundle: true,
  format: "esm",
  minify: true,
  legalComments: "eof",
  metafile: true,
  write: false,
});

const modules = new Set(Object.entries(output.metafile.outputs[bundle].inputs)
  .filter(([, { bytesInOutput }]) => bytesInOutput > 0)
  .map(([input]) => input.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)\//)?.[1]).filter(Boolean));
const licenceTexts = [];
for (const name of [...modules].sort()) {
  const root = `node_modules/${name}`;
  const { version, license } = JSON.parse(await readFile(`${root}/package.json`, "utf8"));
  let text;
  for (const file of ["LICENSE", "LICENSE.md", "LICENSE.txt"]) {
    text = await readFile(`${root}/${file}`, "utf8").catch(() => null);
    if (text) { break; }
  }
  if (!text || !["MIT", "ISC", "BSD-3-Clause"].includes(license)) {
    throw new Error(`Review the licence for ${name}`);
  }
  licenceTexts.push(`${name} ${version} (${license})\n\n${text.trim()}\n`);
}

for (const [path, text] of [[bundle, output.outputFiles[0].text], [notices, licenceTexts.join("\n\n")]]) {
  if (process.argv.includes("--check")) {
    if ((await readFile(path, "utf8")) !== text) {
      throw new Error(`${path} has drifted; run s/build-markmap`);
    }
  } else {
    await writeFile(path, text);
  }
}
