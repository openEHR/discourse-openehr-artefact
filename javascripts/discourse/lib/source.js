// SPDX-FileCopyrightText: 2026 openEHR contributors
// SPDX-License-Identifier: Apache-2.0

export const CKM = {
  host: "github",
  owner: "openEHR",
  repo: "CKM-mirror",
  ref: "master",
  description: "openEHR Clinical Knowledge Manager mirror",
};

export const HOST_NAMES = {
  github: "GitHub",
  gitlab: "GitLab",
  codeberg: "Codeberg",
};

export const VIEWS = ["tree", "mindmap", "source"];

export function artefactView(view) {
  return VIEWS.includes(view) ? view : "tree";
}
export const FILE_EXT = /\.(?:adls?|opt|oet|json)$/i;
const SLUG = /^[\w.-]+$/;
const encPath = (path) => path.split("/").map(encodeURIComponent).join("/");

export function sourceFromUrl(input) {
  const value = String(input ?? "").trim();
  if (!value || value.length > 2048 || /[\s\\]/.test(value)) {
    return null;
  }

  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) {
      return null;
    }
    const parts = url.pathname.slice(1).split("/").map(decodeURIComponent);
    if (parts.some((p) => !p || p === "." || p === ".." || /[\x00-\x1f\x7f\\]/.test(p))) {
      return null;
    }
    let host, owner, repo, ref, pathParts, rawRef;
    switch (url.hostname) {
      case "github.com":
        host = "github";
        if (!["blob", "raw"].includes(parts[2])) {
          return null;
        }
        [owner, repo, , ref, ...pathParts] = parts;
        break;
      case "raw.githubusercontent.com":
        host = "github";
        [owner, repo, ref, ...pathParts] = parts;
        if (ref === "refs" && ["heads", "tags"].includes(pathParts[0])) {
          rawRef = `refs/${pathParts[0]}/`;
          [, ref, ...pathParts] = pathParts;
        }
        break;
      case "gitlab.com": {
        host = "gitlab";
        const separator = parts.indexOf("-");
        if (separator < 2 || !["blob", "raw"].includes(parts[separator + 1])) {
          return null;
        }
        owner = parts.slice(0, separator - 1).join("/");
        repo = parts[separator - 1];
        [ref, ...pathParts] = parts.slice(separator + 2);
        if (parts.slice(0, separator).some((p) => !SLUG.test(p))) {
          return null;
        }
        break;
      }
      case "codeberg.org":
        host = "codeberg";
        if (!["src", "raw"].includes(parts[2]) || !["branch", "tag", "commit"].includes(parts[3])) {
          return null;
        }
        [owner, repo, , , ref, ...pathParts] = parts;
        break;
      default:
        return null;
    }
    if (!owner || (host !== "gitlab" && !SLUG.test(owner)) || !repo || !SLUG.test(repo) ||
        !ref || !ref.split("/").every((p) => SLUG.test(p) && p !== "." && p !== "..") ||
        pathParts.some((p) => p.includes("/")) || !FILE_EXT.test(pathParts.at(-1) ?? "")) {
      return null;
    }
    const path = pathParts.join("/");
    const encodedPath = encPath(path);
    const encodedRef = encodeURIComponent(ref);
    const project = `${owner}/${repo}`;
    let fetchUrl;
    if (host === "github") {
      fetchUrl = `https://raw.githubusercontent.com/${project}/${rawRef ?? ""}${encodedRef}/${encodedPath}`;
    } else if (host === "gitlab") {
      fetchUrl = `https://gitlab.com/api/v4/projects/${encodeURIComponent(project)}/repository/files/${encodeURIComponent(path)}/raw?ref=${encodedRef}`;
    } else {
      fetchUrl = `https://codeberg.org/api/v1/repos/${project}/raw/${encodedPath}?ref=${encodedRef}`;
    }
    url.hash = "";
    url.search = "";
    return { host, owner, repo, ref, path, fetchUrl, viewUrl: url.href, ...(rawRef ? { explicitRef: `${rawRef}${ref}` } : {}) };
  } catch {
    return null;
  }
}

export function repoFileUrl({ host, owner, repo, ref }, path) {
  const project = `${owner}/${repo}`;
  const tail = `${encodeURIComponent(ref)}/${encPath(path)}`;
  const url = {
    github: `https://github.com/${project}/blob/${tail}`,
    gitlab: `https://gitlab.com/${project}/-/blob/${tail}`,
    codeberg: `https://codeberg.org/${project}/src/${/^[a-f0-9]{40}$/i.test(ref) ? "commit" : "branch"}/${tail}`,
  }[host];
  return sourceFromUrl(url)?.viewUrl;
}

export function buildWrap(input, view, loadMode) {
  const source = sourceFromUrl(input);
  if (!source || (!VIEWS.includes(view) && view !== "table")) {
    return null;
  }
  // Use an angle-bracket Markdown destination for filenames containing parentheses.
  const href = source.viewUrl.replace(/[<>]/g, encodeURIComponent);
  const filename = source.path.split("/").at(-1);
  const label = filename.replace(/[\\[\]*_`~<>&|]/g, "\\$&");
  const load = loadMode === "auto" || loadMode === "manual" ? ` load="${loadMode}"` : "";
  return `\n\n[wrap=openehr-artefact view="${artefactView(view)}"${load}]\n[${label}](<${href}>)\n[/wrap]\n\n`;
}
