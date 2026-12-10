// SPDX-FileCopyrightText: 2026 openEHR contributors
// SPDX-License-Identifier: Apache-2.0

import assert from "node:assert/strict";
import { test } from "node:test";
import { ancestorsOf, fingerprint, indexTree, nodeLink, parseNodeLink, rowsForTree, searchTree, treeWithoutRmGroups } from "../javascripts/discourse/lib/node-links.js";
import { isPinned, pinRevision } from "../javascripts/discourse/lib/revisions.js";
import { sourceFromUrl } from "../javascripts/discourse/lib/source.js";
import { metadataLinks } from "../javascripts/discourse/lib/metadata-links.js";
import { bindingHref } from "../javascripts/discourse/lib/terminology-links.js";
import { parseBinding } from "../javascripts/discourse/vendor/explorer/model.js";

test("hiding RM headings keeps their contents, slot groups and node link IDs", () => {
  const leaf = { label: "Leaf", path: "/data/items[at0001]", nodeId: "at0001", wtPath: "test/leaf" };
  const group = { label: "data", group: true, path: "/data", children: [{ ...leaf }, { ...leaf }] };
  const slot = { label: "Slot", slotGroup: { count: 2 }, children: [{ label: "Filler without paths" }] };
  const tree = { children: [group, slot, { group: true }] };
  const original = indexTree(tree);
  const projected = treeWithoutRmGroups(tree, original);
  assert.deepEqual(projected.tree.children.map((x) => x.label), ["Leaf", "Leaf", "Slot"]);
  assert.equal(searchTree(projected.index, "test/leaf").matches.length, 2);
  for (const row of projected.index.rows) {
    assert.equal(original.byId.get(row.id).node.label, row.node.label);
  }
  assert.equal(projected.index.byId.has(original.byNode.get(group).id), false);
  assert.equal(tree.children[0], group);
});

test("terminology links use the source code and safe registry destinations", () => {
  // The public CKM blood-pressure archetype binds Systolic to this SCTID.
  assert.equal(bindingHref(parseBinding("SNOMED-CT", "[SNOMED-CT(2003)::271649006]")), "https://snomed.info/id/271649006");
  assert.equal(bindingHref(parseBinding("LOINC", "http://loinc.org/8480-6")), "https://loinc.org/8480-6/");
  assert.equal(bindingHref({ terminology: "LOINC", code: "8480-6", url: "https://example.test/other" }), "https://loinc.org/8480-6/");
  assert.equal(bindingHref({ terminology: "Other", url: "https://example.test/term/1" }), "https://example.test/term/1");
  for (const url of ["javascript:void(0)", "http://example.test/term/1", "https://user@example.test/term/1"]) {
    assert.equal(bindingHref({ terminology: "Other", url }), null);
  }
  assert.equal(bindingHref({ terminology: "SNOMED-CT", code: "not-a-code" }), null);
});

test("finds nodes by translated label, node ID and path independently of folding", () => {
  const child = { label: "Systolic", path: "/data[at0001]/items[at0004]", nodeId: "at0004" };
  const tree = { children: [{ label: "Data", children: [child, { ...child }] }] };
  const index = indexTree(tree);
  const id = index.rows[1].id;
  assert.deepEqual(searchTree(index, "systolic AT0004").matches.map((row) => row.node), tree.children[0].children);
  assert.equal(searchTree(index, "/items[at0004]", 1).more, true);
  assert.equal(searchTree(index, "not a node").matches.length, 0);
  assert.notEqual(id, index.rows[2].id);
  child.label = "Systolique";
  assert.equal(indexTree(tree).byId.get(id).node.label, "Systolique");
  assert.deepEqual(ancestorsOf("0.0.0.1"), ["0", "0.0", "0.0.0"]);
});

test("shows the selected branch when search finds a node outside the render limit", () => {
  const children = Array.from({ length: 6 }, (_, i) => ({ label: `Item ${i}` }));
  children.push({ label: "Branch", children: [{ label: "Selected", children: [{ label: "Leaf" }] }] });
  const tree = { children };
  const index = indexTree(tree);
  const selected = searchTree(index, "selected").matches[0];
  const result = rowsForTree(tree, index, new Set(), selected, 4);
  assert.equal(result.focusedBranch, true);
  assert.deepEqual(result.rows.map((r) => [r.key, r.depth]), [["0.6", 1], ["0.6.0", 2], ["0.6.0.0", 3]]);
  assert.equal(rowsForTree(tree, index, new Set(), null, 4).rows.length, 4);
});

test("node links stay on the forum and target one post and embed", () => {
  const origin = "https://forum.example";
  const artefact = fingerprint("source") + "0";
  const node = fingerprint("/items[at0001]") + "0";
  const href = nodeLink("/discuss/t/model/18/2?preview=true#old", origin, "49", artefact, node);
  assert.ok(href.startsWith(`${origin}/discuss/t/model/18/2#openehr-node=`));
  assert.deepEqual(parseNodeLink(new URL(href).hash), { post: "49", artefact, node });
  assert.equal(nodeLink("https://example.net/t/model/18", origin, "49", artefact, node), null);
  assert.equal(parseNodeLink("#openehr-node=49.%3Cscript%3E.test"), null);
  assert.equal(parseNodeLink("#staging"), null);
});

test("revision pinning uses only the source host API and a complete commit ID", async (t) => {
  const commit = "a".repeat(40);
  const fetch = t.mock.method(globalThis, "fetch", async (url) => {
    if (url.hostname === "api.github.com") {
      assert.equal(url.pathname, "/repos/org/model/commits/refs%2Ftags%2Fv2");
      return Response.json({ sha: commit });
    }
    if (url.hostname === "gitlab.com") {
      assert.equal(url.pathname, "/api/v4/projects/group%2Fsub%2Frepo/repository/commits/main");
      return Response.json({ id: commit });
    }
    assert.equal(url.hostname, "codeberg.org");
    assert.equal(url.searchParams.get("sha"), "v2");
    return Response.json([{ sha: commit }]);
  });
  const inputs = [
    ["https://raw.githubusercontent.com/org/model/refs/tags/v2/models/My%20Model.adl", `https://github.com/org/model/blob/${commit}/models/My%20Model.adl`],
    ["https://gitlab.com/group/sub/repo/-/blob/main/my.opt", `https://gitlab.com/group/sub/repo/-/blob/${commit}/my.opt`],
    ["https://codeberg.org/group/repo/src/tag/v2/my.oet", `https://codeberg.org/group/repo/src/commit/${commit}/my.oet`],
  ];
  for (const [input, expected] of inputs) {
    assert.equal(await pinRevision(input), expected);
    assert.equal(isPinned(sourceFromUrl(expected)), true);
    assert.equal(await pinRevision(expected), expected);
  }
  assert.equal(fetch.mock.callCount(), 3);
  await assert.rejects(pinRevision("https://example.net/my.adl"), /Unsupported source/);
  fetch.mock.mockImplementation(async () => Response.json({ sha: "main" }));
  await assert.rejects(pinRevision(inputs[0][0]), /No full commit/);
});

test("artefact metadata links preserve prose and only make HTTP(S) links clickable", () => {
  const input = '(https://example.org/A_(B)).\nLicence: http://example.org/cc/. Other: https://example.org/q?a=1&b=2, plus <a href="javascript:void(0)">text</a> and https://user:password@example.org/file.';
  const segments = metadataLinks(input);
  assert.equal(segments.map(({ text }) => text).join(""), input);
  assert.deepEqual(segments.map(({ href }) => href).filter(Boolean), [
    "https://example.org/A_(B)", "http://example.org/cc/", "https://example.org/q?a=1&b=2",
  ]);
  assert.equal(metadataLinks("<b>Untrusted markup</b>").length, 1);
});
