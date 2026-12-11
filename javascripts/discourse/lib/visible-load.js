// SPDX-FileCopyrightText: 2026 openEHR contributors
// SPDX-License-Identifier: Apache-2.0

// Share the budget across a topic: a single template can fetch several dependencies.
const MAX_ACTIVE = 2;
const entries = new Map();
let observer;
let active = 0;

export function shouldAutoLoad(mode, { autoLoad, allowAutoLoadPerEmbed } = {}) {
  if (mode === "manual") { return false; }
  return Boolean(autoLoad || (mode === "auto" && allowAutoLoadPerEmbed));
}

function drain() {
  if (document.hidden) { return; }
  for (const [element, entry] of entries) {
    if (active >= MAX_ACTIVE) { break; }
    if (!entry.visible || !element.isConnected) { continue; }
    entry.cancel();
    if (!entry.canStart()) { continue; }
    active++;
    const finished = () => {
      active--;
      drain();
    };
    Promise.resolve().then(entry.load).then(finished, finished);
  }
}

export function loadWhenVisible(element, canStart, load) {
  if (typeof IntersectionObserver === "undefined") { return () => {}; }
  if (!observer) {
    observer = new IntersectionObserver((changes) => {
      for (const change of changes) {
        const entry = entries.get(change.target);
        if (entry) { entry.visible = change.isIntersecting && change.intersectionRatio > 0; }
      }
      drain();
    });
    document.addEventListener("visibilitychange", drain);
  }
  const cancel = () => {
    if (entries.delete(element)) { observer.unobserve(element); }
  };
  entries.set(element, { canStart, load, cancel, visible: false });
  observer.observe(element);
  return cancel;
}
