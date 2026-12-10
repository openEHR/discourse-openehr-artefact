// SPDX-FileCopyrightText: 2026 openEHR contributors
// SPDX-License-Identifier: Apache-2.0

const WEB_URL = /(?<![\w:/@])https?:\/\/[^\s<>"'`“”‘’]+/gi;
const OPEN = { ")": "(", "]": "[", "}": "{" };

function trimPunctuation(url) {
  const counts = { "(": 0, "[": 0, "{": 0 };
  for (const char of url) {
    if (Object.hasOwn(counts, char)) { counts[char]++; }
    if (Object.hasOwn(OPEN, char)) { counts[OPEN[char]]--; }
  }
  let end = url.length;
  while (end > 0) {
    const char = url[end - 1];
    if (/[.,;:!?]/.test(char)) { end--; }
    else if (Object.hasOwn(OPEN, char) && counts[OPEN[char]] < 0) { counts[OPEN[char]]++; end--; }
    else { break; }
  }
  return url.slice(0, end);
}

// Keep unmatched text, including punctuation, byte-for-byte and do not parse HTML.
export function metadataLinks(text) {
  const segments = [];
  let last = 0;
  for (const match of text.matchAll(WEB_URL)) {
    if (segments.length >= 400) { break; }
    const label = trimPunctuation(match[0]);
    if (label.includes("\\") || label.length > 4096) { continue; }
    try {
      const url = new URL(label);
      if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) { continue; }
      if (last < match.index) { segments.push({ text: text.slice(last, match.index) }); }
      segments.push({ text: label, href: url.href });
      last = match.index + label.length;
    } catch { /* Leave malformed links as text. */ }
  }
  if (last < text.length) { segments.push({ text: text.slice(last) }); }
  return segments;
}
