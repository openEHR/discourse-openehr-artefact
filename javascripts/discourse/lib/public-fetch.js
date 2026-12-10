// SPDX-FileCopyrightText: 2026 openEHR contributors
// SPDX-License-Identifier: Apache-2.0

const PATHS = {
  "api.github.com": /^\/(?:repos\/|search\/repositories$)/,
  "raw.githubusercontent.com": /^\//,
  "gitlab.com": /^\/api\/v4\/(?:projects(?:\/|$)|topics$)/,
  "codeberg.org": /^\/api\/v1\/repos\//,
};
const MAX_BYTES = 8 * 1024 * 1024;

export function publicFetch(input, { headers, signal } = {}) {
  const url = new URL(input);
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      !Object.hasOwn(PATHS, url.hostname) || !PATHS[url.hostname].test(url.pathname)) {
    throw new TypeError("Not a supported public source endpoint");
  }
  const timeout = AbortSignal.timeout(15_000);
  return fetch(url, {
    headers,
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
  });
}

export async function readText(response, limit = MAX_BYTES) {
  if (Number(response.headers.get("content-length")) > limit) {
    await response.body?.cancel();
    throw new Error("Response is too large");
  }
  if (!response.body) {
    return "";
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parts = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        parts.push(decoder.decode());
        return parts.join("");
      }
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new Error("Response is too large");
      }
      parts.push(decoder.decode(value, { stream: true }));
    }
  } finally {
    reader.releaseLock();
  }
}

export async function publicJson(response) {
  return JSON.parse(await readText(response));
}
