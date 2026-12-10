// SPDX-FileCopyrightText: 2026 openEHR contributors
// SPDX-License-Identifier: Apache-2.0

// Use registry destinations for recognised systems rather than trusting a model's
// URL to match its displayed code. Other systems need an explicit HTTPS URI.
export function bindingHref({ terminology, code, url }) {
  if (/^snomed[-_ ]?ct$/i.test(terminology) && code) {
    return /^\d{6,18}$/.test(code) ? `https://snomed.info/id/${code}` : null;
  }
  if (/^loinc$/i.test(terminology) && code) {
    return /^(?:\d+|LP\d+|LA\d+)-\d$/i.test(code) ? `https://loinc.org/${code}/` : null;
  }
  if (typeof url !== "string" || url.length > 4096 || /[\s\\]/.test(url) || !/^https:\/\//i.test(url)) { return null; }
  try {
    const target = new URL(url);
    return target.protocol === "https:" && !target.username && !target.password ? target.href : null;
  } catch { return null; }
}
