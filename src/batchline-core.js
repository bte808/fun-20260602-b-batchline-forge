export const sampleTable = `name,role,task,deadline,channel
Mina,Designer,convert onboarding checklist,Friday,Slack
Rafi,PM,review launch FAQ,Tuesday,Email
Sol,Founder,send pricing note,tomorrow,DM`;

export const starterTemplates = [
  {
    id: "follow-up",
    label: "Follow-up",
    template:
      "Hi {{name}}, quick nudge for {{role}}: please finish \"{{task}}\" by {{deadline}}. Best channel: {{channel}}."
  },
  {
    id: "issue-batch",
    label: "Issue notes",
    template:
      "## {{task}}\nOwner: {{name}} ({{role}})\nDue: {{deadline}}\nNext step: post update in {{channel}}."
  },
  {
    id: "prompt-pack",
    label: "Prompt pack",
    template:
      "Act as a concise {{role}}. Draft a practical plan for \"{{task}}\". Audience: {{name}}. Deadline: {{deadline}}."
  },
  {
    id: "standup",
    label: "Standup",
    template:
      "{{index}}. {{name}} - {{task}} by {{deadline}}. Escalate through {{channel}} if blocked."
  }
];

const helperKeys = new Set(["index", "row", "today", "now"]);
const separatorValues = new Set(["dash", "blank", "compact"]);

export function detectDelimiter(lines) {
  const candidates = [
    { value: "\t", name: "tab" },
    { value: ",", name: "comma" },
    { value: "|", name: "pipe" },
    { value: ";", name: "semicolon" }
  ];
  const sample = lines.slice(0, 8);
  let best = { value: null, name: "line list", score: 0 };

  for (const candidate of candidates) {
    const counts = sample.map((line) => splitDelimitedLine(line, candidate.value).length);
    const useful = counts.filter((count) => count > 1);
    const consistent = new Set(useful).size <= 2;
    const score = useful.length * 10 + Math.max(0, ...counts);
    if (useful.length >= 1 && consistent && score > best.score) {
      best = { ...candidate, score };
    }
  }

  return best;
}

export function parseRows(input) {
  const source = String(input || "").replace(/\r\n?/g, "\n");
  const lines = source
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return {
      headers: [],
      rows: [],
      delimiter: "none",
      warnings: ["Paste at least one header row or a plain list."]
    };
  }

  const delimiter = detectDelimiter(lines);
  if (!delimiter.value) {
    return {
      headers: ["item"],
      rows: lines.map((line, index) => ({
        index,
        values: { item: line },
        cells: [line]
      })),
      delimiter: delimiter.name,
      warnings: []
    };
  }

  const parsed = lines.map((line) => splitDelimitedLine(line, delimiter.value));
  const headers = normalizeHeaders(parsed[0]);
  const warnings = [];
  const rows = parsed.slice(1).map((cells, index) => {
    const values = {};
    headers.forEach((header, cellIndex) => {
      values[header] = cells[cellIndex] ? cells[cellIndex].trim() : "";
    });
    if (cells.length > headers.length) {
      warnings.push(`Row ${index + 2} has ${cells.length - headers.length} extra cell(s).`);
    }
    return { index, values, cells };
  });

  if (rows.length === 0) warnings.push("Only a header row was found.");

  return {
    headers,
    rows,
    delimiter: delimiter.name,
    warnings: unique(warnings)
  };
}

export function splitDelimitedLine(line, delimiter) {
  const cells = [];
  let value = "";
  let quote = false;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    const next = line[index + 1];
    if (character === '"' && quote && next === '"') {
      value += '"';
      index += 1;
      continue;
    }
    if (character === '"') {
      quote = !quote;
      continue;
    }
    if (character === delimiter && !quote) {
      cells.push(value);
      value = "";
      continue;
    }
    value += character;
  }

  cells.push(value);
  return cells.map((cell) => cell.trim());
}

export function extractPlaceholders(template) {
  const found = [];
  const pattern = /{{\s*([^{}]+?)\s*}}/g;
  let match;
  while ((match = pattern.exec(String(template || ""))) !== null) {
    const key = match[1].trim();
    if (key) found.push(key);
  }
  return unique(found);
}

export function composeBatch(input, template, options = {}) {
  const parsed = parseRows(input);
  const placeholders = extractPlaceholders(template);
  const date = options.date || new Date();
  const items = parsed.rows.map((row, index) => {
    const rendered = renderTemplate(template, row.values, {
      index,
      date
    });
    return {
      id: index + 1,
      values: row.values,
      text: rendered.text,
      missing: rendered.missing
    };
  });

  const usedHeaders = placeholders.filter((name) => !helperKeys.has(normalizeKey(name)));
  const unusedHeaders = parsed.headers.filter(
    (header) => !usedHeaders.some((used) => normalizeKey(used) === normalizeKey(header))
  );
  const missingTotal = items.reduce((total, item) => total + item.missing.length, 0);

  return {
    ...parsed,
    placeholders,
    usedHeaders,
    unusedHeaders,
    missingTotal,
    items,
    copyText: buildCopyText(items, options.separator),
    markdown: buildMarkdownDigest(items, { placeholders, warnings: parsed.warnings })
  };
}

export function renderTemplate(template, values, options = {}) {
  const missing = [];
  const lookup = buildLookup(values);
  const date = options.date || new Date();
  const text = String(template || "").replace(/{{\s*([^{}]+?)\s*}}/g, (_, rawKey) => {
    const key = rawKey.trim();
    const normalized = normalizeKey(key);
    if (normalized === "index" || normalized === "row") return String((options.index || 0) + 1);
    if (normalized === "today") return formatDate(date);
    if (normalized === "now") return formatDateTime(date);
    if (lookup.has(normalized) && lookup.get(normalized) !== "") return lookup.get(normalized);
    missing.push(key);
    return `[missing: ${key}]`;
  });

  return {
    text,
    missing: unique(missing)
  };
}

export function buildCopyText(items, separator = "\n\n---\n\n") {
  return items.map((item) => item.text).join(separator);
}

export function buildMarkdownDigest(items, details = {}) {
  const lines = [
    "# Batchline Forge Output",
    "",
    `Items: ${items.length}`,
    `Placeholders: ${(details.placeholders || []).join(", ") || "none"}`,
    ""
  ];

  if (details.warnings && details.warnings.length) {
    lines.push("## Warnings", ...details.warnings.map((warning) => `- ${warning}`), "");
  }

  lines.push("## Generated text");
  for (const item of items) {
    lines.push("", `### Item ${item.id}`, item.text);
  }

  return lines.join("\n").trim();
}

export function exportItemsCsv(items) {
  const rows = [["id", "missing_count", "text"]];
  for (const item of items) {
    rows.push([String(item.id), String(item.missing.length), item.text]);
  }
  return rows.map((row) => row.map(csvEscape).join(",")).join("\n");
}

export function scoreBatch(result) {
  const itemScore = Math.min(35, result.items.length * 5);
  const placeholderScore = Math.min(30, result.placeholders.length * 8);
  const cleanScore = result.missingTotal === 0 ? 25 : Math.max(0, 25 - result.missingTotal * 4);
  const warningScore = result.warnings.length === 0 ? 10 : Math.max(0, 10 - result.warnings.length * 3);
  return Math.max(0, Math.min(100, itemScore + placeholderScore + cleanScore + warningScore));
}

export function buildTemplatePresetUrl(currentUrl, template, separator = "dash") {
  const url = new URL(currentUrl);
  url.searchParams.set("template", String(template || ""));
  if (separatorValues.has(separator) && separator !== "dash") {
    url.searchParams.set("separator", separator);
  } else {
    url.searchParams.delete("separator");
  }
  return url.toString();
}

export function readTemplatePreset(currentUrl) {
  const url = new URL(currentUrl, "https://example.invalid/");
  if (!url.searchParams.has("template")) return null;
  const separator = url.searchParams.get("separator");
  return {
    template: url.searchParams.get("template") || "",
    separator: separatorValues.has(separator) ? separator : "dash"
  };
}

function normalizeHeaders(headers) {
  const seen = new Map();
  return headers.map((header, index) => {
    const fallback = `column_${index + 1}`;
    const base = String(header || "").trim() || fallback;
    const count = seen.get(normalizeKey(base)) || 0;
    seen.set(normalizeKey(base), count + 1);
    return count ? `${base}_${count + 1}` : base;
  });
}

function buildLookup(values) {
  const lookup = new Map();
  for (const [key, value] of Object.entries(values || {})) {
    lookup.set(normalizeKey(key), value);
  }
  return lookup;
}

function normalizeKey(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function formatDate(date) {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

function formatDateTime(date) {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

function csvEscape(value) {
  const text = String(value || "");
  if (!/[",\n]/.test(text)) return text;
  return `"${text.replaceAll('"', '""')}"`;
}

function unique(values) {
  return [...new Set(values)];
}
