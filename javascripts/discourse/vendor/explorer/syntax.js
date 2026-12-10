// A small syntax highlighter for the file formats the viewer reads: ADL (1.4 and 2),
// JSON (.t.json, web templates) and XML (.oet, .opt). No dependencies; one regex pass per file.

const ADL_KEYWORDS = [
  "archetype", "template", "template_overlay", "operational_template", "specialise", "specialize",
  "concept", "language", "description", "definition", "ontology", "terminology", "invariant", "rules",
  "annotations", "component_terminologies", "revision_history",
  "matches", "occurrences", "cardinality", "existence", "ordered", "unordered", "unique",
  "include", "exclude", "allow_archetype", "use_node", "use_archetype", "closed",
  "and", "or", "xor", "not", "implies", "exists", "for_all", "true", "false",
];

const RULES = {
  adl: [
    ["comment", /--[^\n]*/],
    ["string", /"(?:[^"\\]|\\[\s\S])*"/],
    ["id", /\bopenEHR-[A-Za-z0-9_]+-[A-Za-z0-9_]+\.[A-Za-z0-9_-]+\.v[0-9][0-9A-Za-z.\-]*/],
    ["code", /\[(?:at|ac|id)[0-9][0-9.]*\]|\b(?:at|ac)[0-9]{4}(?:\.[0-9]+)*\b|\bid[0-9]+(?:\.[0-9]+)*\b/],
    ["term", /\[[A-Za-z][\w\-()., ]*::[^\]\n]*\]/],
    ["keyword", new RegExp(`\\b(?:${ADL_KEYWORDS.join("|")})\\b`)],
    ["type", /\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b|\b(?:OBSERVATION|EVALUATION|INSTRUCTION|ACTION|ADMIN_ENTRY|COMPOSITION|SECTION|CLUSTER|ELEMENT|ITEM_TREE|HISTORY|EVENT|ACTIVITY|CODE_PHRASE|INTERVAL_EVENT|POINT_EVENT)\b/],
    ["attr", /\b[a-z_][a-z0-9_]*(?=\s*(?:=|matches\b|\{|cardinality\b|existence\b|occurrences\b))/],
    ["number", /(?<![\w.])-?[0-9]+(?:\.[0-9]+)?(?![\w])/],
    ["punct", /[{}<>|]/],
  ],
  json: [
    ["attr", /"(?:[^"\\]|\\[\s\S])*"(?=\s*:)/],
    ["string", /"(?:[^"\\]|\\[\s\S])*"/],
    ["keyword", /\b(?:true|false|null)\b/],
    ["number", /-?\b[0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?\b/],
    ["punct", /[{}[\]]/],
  ],
  xml: [
    ["comment", /<!--[\s\S]*?-->/],
    ["cdata", /<!\[CDATA\[[\s\S]*?\]\]>/],
    ["meta", /<\?[\s\S]*?\?>/],
    ["tag", /<\/?[A-Za-z_][\w:.\-]*|\/?>/],
    ["attr", /\b[A-Za-z_][\w:.\-]*(?==)/],
    ["string", /"[^"]*"|'[^']*'/],
  ],
};

/** The language for a file name or its content. */
export function languageOf(name, text = "") {
  if (/\.(adls?|adlt)$/i.test(name)) return "adl";
  if (/\.json$/i.test(name)) return "json";
  if (/\.(oet|opt|xml)$/i.test(name)) return "xml";
  const t = text.trimStart();
  return t.startsWith("<") ? "xml" : t.startsWith("{") || t.startsWith("[") ? "json" : "adl";
}

// Emit text tokens rather than HTML for use in Discourse's post DOM.
export const HIGHLIGHT_LIMIT = 2_000_000;
const TOKEN_LIMIT = 35_000;

export function tokenize(text, lang) {
  const rules = Object.hasOwn(RULES, lang) && RULES[lang];
  if (!rules || text.length > HIGHLIGHT_LIMIT) return null;
  const re = new RegExp(rules.map(([, rule]) => `(${rule.source})`).join("|"), "g");
  const tokens = [];
  let last = 0;
  for (const match of text.matchAll(re)) {
    if (tokens.length >= TOKEN_LIMIT) return null;
    if (match.index > last) tokens.push(["", text.slice(last, match.index)]);
    const i = match.slice(1).findIndex((part) => part !== undefined);
    tokens.push([rules[i][0], match[0]]);
    last = match.index + match[0].length;
  }
  if (last < text.length) tokens.push(["", text.slice(last)]);
  return tokens;
}
