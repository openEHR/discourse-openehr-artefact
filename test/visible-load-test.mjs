// SPDX-FileCopyrightText: 2026 openEHR contributors
// SPDX-License-Identifier: Apache-2.0

import assert from "node:assert/strict";
import { test } from "node:test";
import { loadWhenVisible, shouldAutoLoad } from "../javascripts/discourse/lib/visible-load.js";

test("embed loading choices respect the forum's automatic-loading policy", () => {
  for (const autoLoad of [false, true]) {
    for (const allowAutoLoadPerEmbed of [false, true]) {
      const policy = { autoLoad, allowAutoLoadPerEmbed };
      assert.equal(shouldAutoLoad(undefined, policy), autoLoad);
      assert.equal(shouldAutoLoad("unknown", policy), autoLoad);
      assert.equal(shouldAutoLoad("manual", policy), false);
      assert.equal(shouldAutoLoad("auto", policy), autoLoad || allowAutoLoadPerEmbed);
    }
  }
  assert.equal(shouldAutoLoad("auto"), false);
});

test("auto-loading waits for visibility, limits concurrent loads and ignores discarded panels", async (t) => {
  let report;
  const doc = Object.assign(new EventTarget(), { hidden: true });
  globalThis.document = doc;
  globalThis.IntersectionObserver = class {
    constructor(callback) { report = callback; }
    observe() {}
    unobserve() {}
  };
  t.after(() => { delete globalThis.document; delete globalThis.IntersectionObserver; });

  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const started = [];
  const release = {};
  const watch = (name, eligible = true) => {
    const target = { isConnected: true };
    const cancel = loadWhenVisible(target, () => eligible, () => {
      started.push(name);
      return new Promise((resolve) => { release[name] = resolve; });
    });
    return { target, cancel };
  };
  const [first, second, discarded, outside, skipped, next] = [watch("first"), watch("second"), watch("discarded"), watch("outside"), watch("skipped", false), watch("next")];
  const change = (entry, ratio = 1) => ({ target: entry.target, isIntersecting: true, intersectionRatio: ratio });
  report([change(first), change(second), change(discarded), change(outside, 0), change(skipped), change(next)]);
  await tick();
  assert.deepEqual(started, []);
  doc.hidden = false;
  doc.dispatchEvent(new Event("visibilitychange"));
  await tick();
  assert.deepEqual(started, ["first", "second"]);
  discarded.cancel();
  release.first();
  await tick();
  assert.deepEqual(started, ["first", "second", "next"]);
  release.second();
  release.next();
  outside.cancel();
  await tick();
});
