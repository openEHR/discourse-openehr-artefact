// SPDX-FileCopyrightText: 2026 openEHR contributors
// SPDX-License-Identifier: Apache-2.0

import { publicFetch, publicJson } from "./public-fetch.js";
import { repoFileUrl, sourceFromUrl } from "./source.js";

const COMMIT = /^[a-f0-9]{40}$/i;

export function isPinned(source) {
  if (!source || !COMMIT.test(source.ref)) {
    return false;
  }
  return source.host !== "codeberg" || new URL(source.viewUrl).pathname.split("/")[4] === "commit";
}

export async function pinRevision(input, signal) {
  const source = sourceFromUrl(input);
  if (!source) { throw new Error("Unsupported source"); }
  if (isPinned(source)) { return source.viewUrl; }
  const project = `${source.owner}/${source.repo}`;
  const ref = encodeURIComponent(source.ref);
  let endpoint;
  switch (source.host) {
    case "github":
      endpoint = `https://api.github.com/repos/${project}/commits/${encodeURIComponent(source.explicitRef ?? source.ref)}`;
      break;
    case "gitlab":
      endpoint = `https://gitlab.com/api/v4/projects/${encodeURIComponent(project)}/repository/commits/${ref}`;
      break;
    case "codeberg":
      endpoint = `https://codeberg.org/api/v1/repos/${project}/commits?sha=${ref}&limit=1`;
      break;
  }
  const response = await publicFetch(endpoint, { signal });
  if (!response.ok) { throw new Error("Ref lookup failed"); }
  const payload = await publicJson(response);
  const sha = { github: payload?.sha, gitlab: payload?.id, codeberg: payload?.[0]?.sha }[source.host];
  if (typeof sha !== "string" || !COMMIT.test(sha)) { throw new Error("No full commit ID"); }
  const url = repoFileUrl({ ...source, ref: sha.toLowerCase() }, source.path);
  if (!url) { throw new Error("Invalid pinned source"); }
  return url;
}
