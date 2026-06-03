import {
  buildTemplatePresetUrl,
  composeBatch,
  exportItemsCsv,
  readTemplatePreset,
  sampleTable,
  scoreBatch,
  starterTemplates
} from "./batchline-core.js";

const storageKey = "batchline-forge:v1";
const elements = {
  table: document.querySelector("#table-input"),
  template: document.querySelector("#template-input"),
  separator: document.querySelector("#separator-select"),
  generate: document.querySelector("#generate-button"),
  reset: document.querySelector("#reset-button"),
  copyAll: document.querySelector("#copy-all-button"),
  templateLink: document.querySelector("#template-link-button"),
  downloadText: document.querySelector("#download-text-button"),
  downloadCsv: document.querySelector("#download-csv-button"),
  starterList: document.querySelector("#starter-list"),
  output: document.querySelector("#output-list"),
  warnings: document.querySelector("#warning-list"),
  status: document.querySelector("#status"),
  rowCount: document.querySelector("#row-count"),
  fieldCount: document.querySelector("#field-count"),
  placeholderCount: document.querySelector("#placeholder-count"),
  missingCount: document.querySelector("#missing-count"),
  qualityScore: document.querySelector("#quality-score"),
  usedFields: document.querySelector("#used-fields"),
  unusedFields: document.querySelector("#unused-fields")
};

let currentResult;

init();

function init() {
  renderStarterButtons();
  const saved = readSavedState();
  const preset = readTemplatePreset(window.location.href);
  elements.table.value = saved.table || sampleTable;
  elements.template.value = preset?.template || saved.template || starterTemplates[0].template;
  elements.separator.value = preset?.separator || saved.separator || "dash";

  elements.generate.addEventListener("click", render);
  elements.reset.addEventListener("click", resetSample);
  elements.copyAll.addEventListener("click", copyAll);
  elements.templateLink.addEventListener("click", copyTemplateLink);
  elements.downloadText.addEventListener("click", () => downloadFile("batchline-output.txt", currentResult.copyText));
  elements.downloadCsv.addEventListener("click", () =>
    downloadFile("batchline-output.csv", exportItemsCsv(currentResult.items))
  );

  for (const input of [elements.table, elements.template, elements.separator]) {
    input.addEventListener("input", render);
    input.addEventListener("change", render);
  }

  render();
}

function renderStarterButtons() {
  for (const starter of starterTemplates) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ghost-button";
    button.textContent = starter.label;
    button.dataset.templateId = starter.id;
    button.addEventListener("click", () => {
      elements.template.value = starter.template;
      render();
    });
    elements.starterList.append(button);
  }
}

function render() {
  currentResult = composeBatch(elements.table.value, elements.template.value, {
    separator: separatorValue(elements.separator.value)
  });
  saveState();
  renderStats(currentResult);
  renderWarnings(currentResult);
  renderOutput(currentResult);
}

function renderStats(result) {
  elements.rowCount.textContent = String(result.items.length);
  elements.fieldCount.textContent = String(result.headers.length);
  elements.placeholderCount.textContent = String(result.placeholders.length);
  elements.missingCount.textContent = String(result.missingTotal);
  elements.qualityScore.textContent = `${scoreBatch(result)}/100`;
  elements.usedFields.textContent = result.usedHeaders.join(", ") || "none";
  elements.unusedFields.textContent = result.unusedHeaders.join(", ") || "none";
  elements.status.textContent =
    result.items.length === 0
      ? "Waiting for rows"
      : result.missingTotal
        ? `${result.missingTotal} missing value(s)`
        : `Ready: ${result.items.length} item(s)`;
  elements.copyAll.disabled = result.items.length === 0;
  elements.templateLink.disabled = elements.template.value.trim().length === 0;
  elements.downloadText.disabled = result.items.length === 0;
  elements.downloadCsv.disabled = result.items.length === 0;
}

function renderWarnings(result) {
  elements.warnings.innerHTML = "";
  const warnings = [...result.warnings];
  if (result.missingTotal) warnings.push("Some placeholders do not match a column name.");
  if (warnings.length === 0) {
    const item = document.createElement("li");
    item.textContent = "No warnings.";
    elements.warnings.append(item);
    return;
  }
  for (const warning of warnings) {
    const item = document.createElement("li");
    item.textContent = warning;
    elements.warnings.append(item);
  }
}

function renderOutput(result) {
  elements.output.innerHTML = "";
  if (result.items.length === 0) {
    const empty = document.createElement("li");
    empty.className = "output-card empty";
    empty.textContent = "Paste rows to generate output.";
    elements.output.append(empty);
    return;
  }

  for (const item of result.items) {
    const card = document.createElement("li");
    card.className = "output-card";
    const header = document.createElement("div");
    header.className = "output-card__header";
    const title = document.createElement("strong");
    title.textContent = `Item ${item.id}`;
    const copyButton = document.createElement("button");
    copyButton.type = "button";
    copyButton.className = "mini-button";
    copyButton.textContent = "Copy";
    copyButton.addEventListener("click", () => copyText(item.text, copyButton));
    header.append(title, copyButton);

    const pre = document.createElement("pre");
    pre.textContent = item.text;
    card.append(header, pre);

    if (item.missing.length) {
      const missing = document.createElement("p");
      missing.className = "missing-note";
      missing.textContent = `Missing: ${item.missing.join(", ")}`;
      card.append(missing);
    }

    elements.output.append(card);
  }
}

async function copyAll() {
  await copyText(currentResult.copyText, elements.copyAll);
}

async function copyTemplateLink() {
  const link = buildTemplatePresetUrl(window.location.href, elements.template.value, elements.separator.value);
  await copyText(link, elements.templateLink);
}

async function copyText(text, button) {
  const original = button.textContent;
  try {
    await writeClipboard(text);
  } catch {
    fallbackCopy(text);
  }
  button.textContent = "Copied";
  window.setTimeout(() => {
    button.textContent = original;
  }, 1200);
}

function writeClipboard(text) {
  if (!navigator.clipboard?.writeText) return Promise.reject(new Error("Clipboard API unavailable"));
  return Promise.race([
    navigator.clipboard.writeText(text),
    new Promise((_, reject) => {
      window.setTimeout(() => reject(new Error("Clipboard write timed out")), 250);
    })
  ]);
}

function fallbackCopy(text) {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.append(textarea);
  textarea.select();
  document.execCommand("copy");
  textarea.remove();
}

function downloadFile(filename, content) {
  const blob = new Blob([content || ""], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function resetSample() {
  elements.table.value = sampleTable;
  elements.template.value = starterTemplates[0].template;
  elements.separator.value = "dash";
  render();
}

function separatorValue(value) {
  if (value === "blank") return "\n\n";
  if (value === "compact") return "\n";
  return "\n\n---\n\n";
}

function saveState() {
  localStorage.setItem(
    storageKey,
    JSON.stringify({
      table: elements.table.value,
      template: elements.template.value,
      separator: elements.separator.value
    })
  );
}

function readSavedState() {
  try {
    return JSON.parse(localStorage.getItem(storageKey)) || {};
  } catch {
    return {};
  }
}
