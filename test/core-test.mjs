// SPDX-FileCopyrightText: 2026 openEHR contributors
// SPDX-License-Identifier: Apache-2.0

import assert from "node:assert/strict";
import { test } from "node:test";
import { loadArtefact } from "../javascripts/discourse/lib/artefact.js";
import { fileArchive, fileName } from "../javascripts/discourse/lib/download.js";
import { mapData } from "../javascripts/discourse/lib/mind-map.js";
import { HIGHLIGHT_LIMIT, languageOf, tokenize } from "../javascripts/discourse/vendor/explorer/syntax.js";
import { browseRepository, searchRepositories } from "../javascripts/discourse/lib/catalogue.js";
import { publicFetch, readText } from "../javascripts/discourse/lib/public-fetch.js";
import { buildWrap, repoFileUrl, sourceFromUrl } from "../javascripts/discourse/lib/source.js";
import { visibleNodes } from "../javascripts/discourse/lib/view-dom.js";

const github = "https://github.com/openEHR/sample/blob/main/templates/Example%20(2026).json";

test("canonicalises supported file links and drops query strings and fragments", () => {
  assert.deepEqual(sourceFromUrl(`${github}?token=discard#L1`), {
    host: "github", owner: "openEHR", repo: "sample", ref: "main", path: "templates/Example (2026).json",
    viewUrl: github, fetchUrl: "https://raw.githubusercontent.com/openEHR/sample/main/templates/Example%20(2026).json",
  });
  assert.equal(sourceFromUrl("https://raw.githubusercontent.com/openEHR/sample/refs/heads/main/model.adls").ref, "main");
  assert.equal(sourceFromUrl("https://gitlab.com/group/sub/project/-/blob/main/a.opt").fetchUrl,
    "https://gitlab.com/api/v4/projects/group%2Fsub%2Fproject/repository/files/a.opt/raw?ref=main");
  assert.equal(sourceFromUrl("https://codeberg.org/group/project/src/tag/v1/a.oet").fetchUrl,
    "https://codeberg.org/api/v1/repos/group/project/raw/a.oet?ref=v1");
});

test("rejects non-file and non-public-host URLs", () => {
  for (const url of [null, "javascript:void(0)", "https://127.0.0.1/a.opt", "http://github.com/o/r/blob/main/a.adl", "https://github.com.e.invalid/o/r/blob/main/a.adl", "https://me@github.com/o/r/blob/main/a.adl", "https://github.com:8000/o/r/blob/main/a.adl", "https://github.com/o/r", "https://github.com/o/r/blob/main/a.html", "https://github.com/o/r/blob/main/a%0A.adl", "https://github.com/o/r/blob/main/a%2fb.adl", "https://github.com/o/r/blob/main/a%zz.adl"]) {
    assert.equal(sourceFromUrl(url), null, String(url));
  }
});

test("wrap uses Discourse block syntax, a durable link and an allowlisted initial view", () => {
  assert.equal(buildWrap(github, "mindmap"), `\n\n[wrap=openehr-artefact view="mindmap"]\n[Example (2026).json](<${github}>)\n[/wrap]\n\n`);
  assert.equal(buildWrap(github, "unknown"), null);
  assert.equal(buildWrap(github, "table"), buildWrap(github, "tree"));
  assert.equal(repoFileUrl({ host: "codeberg", owner: "org", repo: "sample", ref: "main" }, "Templates/A [B].opt"),
    "https://codeberg.org/org/sample/src/branch/main/Templates/A%20%5BB%5D.opt");
});

test("wrap labels use the decoded basename and escape Markdown characters", () => {
  const ehds = "https://github.com/freshehr/EHDS/blob/main/local/EHDS%20Allergies%20and%20Intolerances.t.json";
  assert.ok(buildWrap(ehds, "tree").includes(`[EHDS Allergies and Intolerances.t.json](<${ehds}>)`));
  const special = "https://github.com/org/model/blob/main/data/A_%5BB%5D_%60test%60%20%26copy%3B.adl";
  assert.ok(buildWrap(special, "tree").includes(`[A\\_\\[B\\]\\_\\\`test\\\` \\&copy;.adl](<${special}>)`));
});

test("wrap only adds a loading attribute for explicit supported choices", () => {
  const inherited = buildWrap(github, "tree");
  assert.equal(buildWrap(github, "tree", "default"), inherited);
  assert.equal(buildWrap(github, "tree", 'auto" extra="invalid'), inherited);
  for (const mode of ["auto", "manual"]) {
    assert.equal(buildWrap(github, "tree", mode), inherited.replace('view="tree"]', `view="tree" load="${mode}"]`));
  }
});

test("public requests are bounded, omit credentials and cannot redirect", async (t) => {
  assert.throws(() => publicFetch("https://github.com/o/r"), TypeError);
  assert.throws(() => publicFetch("https://gitlab.com/users/sign_in"), TypeError);
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response("hello"));
  assert.equal(await readText(await publicFetch("https://raw.githubusercontent.com/o/r/main/a.adl")), "hello");
  const [, options] = fetch.mock.calls[0].arguments;
  assert.equal(options.redirect, "error");
  assert.equal(options.credentials, "omit");
  assert.equal(options.referrerPolicy, "no-referrer");
  await assert.rejects(readText(new Response("hello"), 4), /too large/);
  await assert.rejects(readText(new Response("hello", { headers: { "Content-Length": "6" } }), 4), /too large/);
});

test("catalogue keeps partial results and lists only candidate artefact files", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => {
    if (url.pathname === "/search/repositories") {
      if (url.searchParams.get("q").includes("knowledge")) {
        return new Response(null, { status: 429 });
      }
      return Response.json({ items: [{ owner: { login: "Example" }, name: "Models", default_branch: "main", description: "Example models" }] });
    }
    return Response.json({ tree: [
      { type: "blob", path: "models/test.adl" }, { type: "blob", path: "models/web-template.json" },
      { type: "blob", path: "README.md" }, { type: "tree", path: "folder.adl" },
    ] });
  });
  const found = await searchRepositories("github");
  assert.equal(found.partial, true);
  assert.equal(found.repos.length, 2);
  assert.equal(found.repos[0].label, "Example/Models");
  assert.deepEqual((await browseRepository(found.repos[0])).map((entry) => entry.name), ["test.adl", "web-template.json"]);
});

test("vendored parser loads a Web Template without reaching a second service", async (t) => {
  const text = JSON.stringify({ templateId: "Synthetic test template", defaultLanguage: "en", languages: ["en"], tree: {
    id: "test", name: "Test template", rmType: "COMPOSITION", min: 1, max: 1, children: [
      { id: "item", name: "Test item", rmType: "DV_TEXT", min: 0, max: -1, aqlPath: "/item[at0001]" },
      { id: "language", name: "Language", rmType: "CODE_PHRASE", inContext: true, aqlPath: "/language" },
    ],
  } });
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response(text));
  const loaded = await loadArtefact(github, undefined, () => import("../assets/ehrtslib-core-0.21.0.js"));
  assert.equal(loaded.kind, "wt");
  assert.equal(loaded.document.view("en").tree.label, "Test template");
  const [item] = loaded.document.view("en").tree.children;
  assert.equal(item.path, "/item[at0001]");
  assert.equal(item.wtPath, "test/item:0");
  assert.equal(loaded.document.view("en").tree.children.length, 1);
  assert.equal(loaded.document.view("en", { showContext: true }).tree.children[1].path, "/language");
  assert.equal(loaded.files[0].text, text);
  assert.equal(fetch.mock.callCount(), 1);
});

test("the full ehrtslib bundle parses an ADL 1.4 artefact", async (t) => {
  const adl = `archetype (adl_version=1.4)
    openEHR-EHR-CLUSTER.synthetic_test.v1

language
    original_language = <[ISO_639-1::en]>

definition
    CLUSTER[at0000] matches {
        items cardinality matches {1..*; unordered} matches {
            ELEMENT[at0001] occurrences matches {0..1} matches {
                value matches { DV_TEXT matches {*} }
            }
        }
    }

ontology
    term_definitions = <
        ["en"] = <
            items = <
                ["at0000"] = <text = <"Synthetic test"> description = <"An example.">>
                ["at0001"] = <text = <"Example field"> description = <"A field.">>
            >
        >
    >`;
  t.mock.method(globalThis, "fetch", async () => new Response(adl));
  const loaded = await loadArtefact("https://github.com/openEHR/sample/blob/main/test.adl", undefined, () => import("../assets/ehrtslib-core-0.21.0.js"));
  const result = loaded.document.view("en");
  assert.equal(result.tree?.label, "Synthetic test", JSON.stringify(result.errors));
  assert.ok(JSON.stringify(result.tree).includes("Example field"));
});

test("table and mind map can cap and fold the same model tree", () => {
  const branch = { label: "Repeat", children: [{ label: "Leaf" }] };
  const tree = { label: "Root", children: [branch, branch] };
  assert.deepEqual(visibleNodes(tree, new Set(["0.0"]), 10, false).rows.map((row) => row.key), ["0.0", "0.1", "0.1.0"]);
  assert.equal(visibleNodes(tree, new Set(), 3).truncated, true);
});

test("Markmap receives escaped labels, metadata and value boxes", () => {
  const tree = {
    label: "<test />", description: 'A "quote"', slotGroup: { count: "<example>" },
    dataTypes: [{ type: "DV_CODED_TEXT", details: [], codes: [{ text: "<one>" }, { text: "<two>" }] }],
  };
  const { data } = mapData(tree, {});
  assert.match(data.content, /&lt;test \/&gt;/);
  assert.match(data.content, /&quot;quote&quot;/);
  assert.match(data.content, /&lt;example&gt; alternatives/);
  assert.match(data.children[0].content, /&lt;one&gt;/);
  assert.equal(mapData(tree, { showValues: false }).data.children.length, 0);
  assert.equal(mapData({ label: "Many", children: Array.from({ length: 450 }, () => ({ label: "Entry" })) }, {}).limited, true);
});

test("Explorer highlighting preserves source text and recognises ADL, JSON and XML tokens", () => {
  const samples = [
    ["model.adl", "archetype\n  OBSERVATION[at0000] matches {-- comment\n    \"<sample>&\"\n}\n", ["keyword", "type", "code", "comment"]],
    ["model.json", '{"label":"<sample>", "min":0}', ["attr", "string", "number"]],
    ["model.opt", '<?xml version="1.0"?><sample id="x">A &amp; B</sample>', ["meta", "tag", "attr"]],
  ];
  for (const [file, source, expected] of samples) {
    const tokens = tokenize(source, languageOf(file, source));
    const kinds = tokens.map(([kind]) => kind);
    assert.equal(tokens.map(([, value]) => value).join(""), source);
    for (const kind of expected) {
      assert.ok(kinds.includes(kind));
    }
  }
  assert.equal(tokenize("x".repeat(HIGHLIGHT_LIMIT + 1), "adl"), null);
  assert.equal(tokenize("{".repeat(40_000), "adl"), null);
});

test("file exports keep distinct entries under safe relative archive paths", async () => {
  assert.equal(fileName("../../Example.oet"), "Example.oet");
  assert.equal(fileName(".."), "artefact");
  const zip = await fileArchive({ files: [
    { name: "../../Example.adl", text: "one" }, { name: "EXAMPLE.ADL", text: "two" },
    { name: "templates/example.oet", text: "three" },
  ], unresolved: ["unavailable"] });
  const encoded = Buffer.from(await zip.arrayBuffer());
  assert.equal(encoded.readUInt32LE(0), 0x04034b50);
  assert.equal(encoded.readUInt16LE(encoded.length - 12), 4);
  for (const path of ["archetypes/Example.adl", "archetypes/2-EXAMPLE.ADL", "templates/example.oet", "FILES.txt"]) {
    assert.ok(encoded.includes(path), path);
  }
  assert.ok(!encoded.includes("../"));
});
