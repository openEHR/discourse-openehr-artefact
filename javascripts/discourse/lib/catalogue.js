// SPDX-FileCopyrightText: 2026 openEHR contributors
// SPDX-License-Identifier: Apache-2.0

import { listRepoPaths } from "../vendor/explorer/template.js";
import { publicFetch, publicJson } from "./public-fetch.js";
import { CKM, HOST_NAMES, repoFileUrl } from "./source.js";

const TOPICS = ["openehr-content", "openehr-knowledge-resources"];
const catalogue = new Map();

async function get(url, signal) {
  const response = await publicFetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Source returned ${response.status}`);
  }
  return publicJson(response);
}

async function repositories(host, topic, signal) {
  switch (host) {
    case "github": {
      const query = new URLSearchParams({ q: `topic:${topic} is:public`, per_page: "100" });
      const { items } = await get(`https://api.github.com/search/repositories?${query}`, signal);
      return (items ?? []).map((r) => ({ owner: r.owner.login, repo: r.name, ref: r.default_branch, description: r.description }));
    }
    case "codeberg": {
      const { data } = await get(`https://codeberg.org/api/v1/repos/search?q=${topic}&topic=true&limit=50`, signal);
      return (data ?? []).filter((r) => r.topics?.some((t) => t.toLowerCase() === topic)).map((r) => ({ owner: r.owner.login, repo: r.name, ref: r.default_branch, description: r.description }));
    }
    case "gitlab": {
      const api = "https://gitlab.com/api/v4";
      const topics = await get(`${api}/topics?search=${topic}&per_page=100`, signal);
      const names = topics.filter((t) => t.name.toLowerCase() === topic).map((t) => t.name);
      const projects = await Promise.all(names.map((name) => get(`${api}/projects?topic=${encodeURIComponent(name)}&visibility=public&per_page=100`, signal)));
      return projects.flat().map((r) => ({ owner: r.namespace?.full_path, repo: r.path, ref: r.default_branch, description: r.description }));
    }
  }
}

export async function searchRepositories(host, signal) {
  if (!Object.hasOwn(HOST_NAMES, host)) {
    return { repos: [], partial: true };
  }
  const hit = catalogue.get(host);
  if (hit?.expires > Date.now()) {
    return { repos: hit.repos, partial: false };
  }
  const repos = new Map();
  if (host === "github") {
    repos.set("openehr/ckm-mirror", { ...CKM, label: `${CKM.owner}/${CKM.repo}` });
  }
  const results = await Promise.allSettled(TOPICS.map((topic) => repositories(host, topic, signal)));
  for (const result of results) {
    if (result.status !== "fulfilled") {
      continue;
    }
    for (const repo of result.value) {
      const label = `${repo.owner}/${repo.repo}`;
      if (repoFileUrl({ ...repo, host }, "test.adl")) {
        repos.set(label.toLowerCase(), { ...repo, host, label });
      }
    }
  }
  const sorted = [...repos.values()].sort((a, b) => a.label.localeCompare(b.label));
  const partial = results.some((result) => result.status === "rejected");
  if (!partial) {
    catalogue.set(host, { expires: Date.now() + 600_000, repos: sorted });
  }
  return { repos: sorted, partial };
}

export async function browseRepository(repository) {
  const paths = await listRepoPaths(repository);
  return paths.map((path) => ({
    path,
    name: path.split("/").at(-1),
    url: repoFileUrl(repository, path),
  })).filter((file) => file.url).sort((a, b) => a.name.localeCompare(b.name));
}
