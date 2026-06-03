import assert from "node:assert/strict";
import {
  buildTemplatePresetUrl,
  buildMarkdownDigest,
  composeBatch,
  exportItemsCsv,
  extractPlaceholders,
  parseRows,
  renderTemplate,
  readTemplatePreset,
  sampleTable,
  splitDelimitedLine,
  starterTemplates
} from "../src/batchline-core.js";

const parsed = parseRows(sampleTable);
assert.deepEqual(parsed.headers, ["name", "role", "task", "deadline", "channel"]);
assert.equal(parsed.rows.length, 3);
assert.equal(parsed.delimiter, "comma");

const quoted = splitDelimitedLine('"Mina, A.",Designer,"launch, prep"', ",");
assert.deepEqual(quoted, ["Mina, A.", "Designer", "launch, prep"]);

const plainList = parseRows("alpha\nbeta\ngamma");
assert.deepEqual(plainList.headers, ["item"]);
assert.equal(plainList.rows[1].values.item, "beta");

const placeholders = extractPlaceholders("Hi {{ name }} {{task}} {{today}} {{ name }}");
assert.deepEqual(placeholders, ["name", "task", "today"]);

const rendered = renderTemplate("{{index}} {{Name}} {{today}} {{missing}}", { name: "Mina" }, {
  index: 1,
  date: new Date("2026-06-02T00:00:00Z")
});
assert.equal(rendered.text.includes("2 Mina 2026-06-02 [missing: missing]"), true);
assert.deepEqual(rendered.missing, ["missing"]);

const result = composeBatch(sampleTable, starterTemplates[0].template, {
  separator: "\n--\n",
  date: new Date("2026-06-02T00:00:00Z")
});
assert.equal(result.items.length, 3);
assert.equal(result.missingTotal, 0);
assert.equal(result.copyText.includes("\n--\n"), true);
assert.equal(result.items[0].text.includes("Mina"), true);
assert.equal(result.usedHeaders.includes("name"), true);
assert.equal(result.unusedHeaders.length, 0);

const withMissing = composeBatch("name,team\nMina,", "Hello {{name}} from {{team}}");
assert.equal(withMissing.missingTotal, 1);
assert.equal(withMissing.items[0].text, "Hello Mina from [missing: team]");

const markdown = buildMarkdownDigest(result.items, { placeholders: result.placeholders });
assert.equal(markdown.includes("# Batchline Forge Output"), true);
assert.equal(markdown.includes("### Item 1"), true);

const csv = exportItemsCsv(result.items);
assert.equal(csv.startsWith("id,missing_count,text"), true);
assert.equal(csv.includes('"Hi Mina'), true);

const presetUrl = buildTemplatePresetUrl(
  "https://example.test/fun/?utm=keep",
  "Ship {{task}} for {{name}}",
  "compact"
);
assert.equal(presetUrl.includes("utm=keep"), true);
assert.equal(presetUrl.includes("template="), true);
assert.deepEqual(readTemplatePreset(presetUrl), {
  template: "Ship {{task}} for {{name}}",
  separator: "compact"
});
assert.equal(readTemplatePreset("https://example.test/fun/"), null);
assert.deepEqual(readTemplatePreset("https://example.test/fun/?template=Hi&separator=wide"), {
  template: "Hi",
  separator: "dash"
});

console.log(`core ok: ${result.items.length} items, ${result.placeholders.length} placeholders`);
