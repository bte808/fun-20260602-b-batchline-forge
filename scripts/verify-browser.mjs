import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const port = Number(process.env.BATCHLINE_PORT || 5192);
const targetUrl = process.env.BATCHLINE_URL || `http://127.0.0.1:${port}/`;
const chromePath =
  process.env.CHROME_PATH ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const userDataDir = await mkdtemp(join(tmpdir(), "batchline-chrome-"));

let chrome;
let server;

try {
  if (!process.env.BATCHLINE_URL) {
    server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], {
      stdio: ["ignore", "ignore", "pipe"]
    });
    await waitForServer(targetUrl);
  }

  const browserWs = await launchChrome();
  const cdp = await connectCdp(browserWs);
  const desktop = await runViewportCheck(cdp, {
    name: "desktop",
    width: 1280,
    height: 860,
    mobile: false,
    screenshot: process.env.SAVE_SCREENSHOT
  });
  const mobile = await runViewportCheck(cdp, {
    name: "mobile",
    width: 390,
    height: 844,
    mobile: true,
    screenshot: process.env.SAVE_MOBILE_SCREENSHOT
  });
  await cdp.close();

  if (!desktop.ok || !mobile.ok) {
    throw new Error(JSON.stringify({ desktop, mobile }, null, 2));
  }

  console.log(
    `browser ok: desktop items=${desktop.items}, mobile overflow=${mobile.overflow}, screenshots=${desktop.screenshot},${mobile.screenshot}`
  );
} finally {
  if (chrome && !chrome.killed) chrome.kill("SIGTERM");
  if (server && !server.killed) server.kill("SIGTERM");
  await rm(userDataDir, { recursive: true, force: true });
}

async function waitForServer(url) {
  const deadline = Date.now() + 10000;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw lastError || new Error(`Timed out waiting for ${url}`);
}

async function launchChrome() {
  const args = [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--remote-debugging-port=0",
    `--user-data-dir=${userDataDir}`,
    "about:blank"
  ];

  chrome = spawn(chromePath, args, { stdio: ["ignore", "ignore", "pipe"] });
  const stderrChunks = [];
  let stderrEndpoint;
  chrome.on("exit", (code) => {
    if (code !== 0 && code !== null) console.error(`Chrome exited with code ${code}`);
  });

  chrome.stderr.on("data", (chunk) => {
    const text = String(chunk);
    stderrChunks.push(text);
    const match = text.match(/DevTools listening on (ws:\/\/[^\s]+)/);
    if (match) stderrEndpoint = match[1];
  });

  return waitForDevToolsEndpoint(() => stderrEndpoint, stderrChunks);
}

async function waitForDevToolsEndpoint(readStderrEndpoint, stderrChunks) {
  const activePortFile = join(userDataDir, "DevToolsActivePort");
  const deadline = Date.now() + 15000;

  while (Date.now() < deadline) {
    const stderrEndpoint = readStderrEndpoint();
    if (stderrEndpoint) return stderrEndpoint;

    try {
      const [port, browserPath] = (await readFile(activePortFile, "utf8")).trim().split(/\r?\n/);
      if (port && browserPath) return `ws://127.0.0.1:${port}${browserPath}`;
    } catch {
      // Chrome writes DevToolsActivePort only after remote debugging is ready.
    }

    if (chrome.exitCode !== null) {
      throw new Error(`Chrome exited before DevTools was ready: ${stderrChunks.join("").trim()}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 120));
  }

  throw new Error(`Timed out waiting for Chrome DevTools: ${stderrChunks.join("").trim()}`);
}

function connectCdp(wsUrl) {
  const socket = new WebSocket(wsUrl);
  let nextId = 1;
  const pending = new Map();
  const waiters = [];

  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result || {});
      return;
    }

    for (const waiter of [...waiters]) {
      const sameMethod = waiter.method === message.method;
      const sameSession = !waiter.sessionId || waiter.sessionId === message.sessionId;
      if (sameMethod && sameSession) {
        clearTimeout(waiter.timeout);
        waiters.splice(waiters.indexOf(waiter), 1);
        waiter.resolve(message.params || {});
      }
    }
  });

  const open = new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });

  return open.then(() => ({
    send(method, params = {}, sessionId) {
      const id = nextId++;
      const payload = sessionId ? { id, method, params, sessionId } : { id, method, params };
      socket.send(JSON.stringify(payload));
      return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    },
    waitFor(method, sessionId, timeoutMs = 10000) {
      return new Promise((resolve, reject) => {
        const waiter = {
          method,
          sessionId,
          resolve,
          timeout: setTimeout(() => {
            waiters.splice(waiters.indexOf(waiter), 1);
            reject(new Error(`Timed out waiting for ${method}`));
          }, timeoutMs)
        };
        waiters.push(waiter);
      });
    },
    close() {
      socket.close();
    }
  }));
}

async function runViewportCheck(cdp, viewport) {
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  await cdp.send("Page.enable", {}, sessionId);
  await cdp.send("Runtime.enable", {}, sessionId);
  await cdp.send(
    "Emulation.setDeviceMetricsOverride",
    {
      width: viewport.width,
      height: viewport.height,
      deviceScaleFactor: viewport.mobile ? 2 : 1,
      mobile: viewport.mobile
    },
    sessionId
  );

  const loaded = cdp.waitFor("Page.loadEventFired", sessionId);
  await cdp.send("Page.navigate", { url: targetUrl }, sessionId);
  await loaded;

  const details = await evaluate(
    cdp,
    sessionId,
    `(async () => {
      const byTest = (id) => document.querySelector('[data-testid="' + id + '"]');
      byTest('table-input').value = [
        'name,role,task,deadline,channel',
        'Ari,Support,reply to refund thread,Friday,Email',
        'Jo,Ops,confirm vendor window,Tuesday,Slack'
      ].join('\\n');
      byTest('table-input').dispatchEvent(new Event('input', { bubbles: true }));
      byTest('template-input').value = 'Hi {{name}}, please {{task}} by {{deadline}} via {{channel}}. Owner role: {{role}}.';
      byTest('template-input').dispatchEvent(new Event('input', { bubbles: true }));
      byTest('generate-button').click();
      const templateLink = byTest('template-link-button');
      templateLink.click();
      await new Promise((resolve) => setTimeout(resolve, 360));
      const output = byTest('output-list').textContent;
      const copyRect = byTest('copy-all-button').getBoundingClientRect();
      const linkRect = templateLink.getBoundingClientRect();
      return {
        title: document.title,
        items: Number(byTest('row-count').textContent),
        placeholders: Number(byTest('placeholder-count').textContent),
        missing: Number(byTest('missing-count').textContent),
        outputHasAri: output.includes('Ari') && output.includes('reply to refund thread'),
        outputHasJo: output.includes('Jo') && output.includes('confirm vendor window'),
        usedHasChannel: byTest('used-fields').textContent.includes('channel'),
        status: byTest('status').textContent,
        overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        copyVisible: copyRect.top >= 0 && copyRect.top < window.innerHeight,
        templateLinkVisible: linkRect.top >= 0 && linkRect.top < window.innerHeight,
        templateLinkCopied: templateLink.textContent.includes('Copied')
      };
    })()`
  );

  const screenshot = viewport.screenshot || join(tmpdir(), `batchline-${viewport.name}.png`);
  const screenshotResult = await cdp.send(
    "Page.captureScreenshot",
    { format: "png", captureBeyondViewport: false },
    sessionId
  );
  const screenshotBuffer = Buffer.from(screenshotResult.data, "base64");
  if (viewport.screenshot) {
    await mkdir(dirname(viewport.screenshot), { recursive: true });
    await writeFile(viewport.screenshot, screenshotBuffer);
  }

  return {
    ...details,
    screenshot,
    ok:
      details.title === "Batchline Forge" &&
      details.items === 2 &&
      details.placeholders === 5 &&
      details.missing === 0 &&
      details.outputHasAri &&
      details.outputHasJo &&
      details.usedHasChannel &&
      details.status.includes("Ready") &&
      details.overflow === 0 &&
      details.copyVisible &&
      details.templateLinkVisible &&
      details.templateLinkCopied
  };
}

async function evaluate(cdp, sessionId, expression) {
  const result = await cdp.send(
    "Runtime.evaluate",
    {
      expression,
      awaitPromise: true,
      returnByValue: true
    },
    sessionId
  );
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || "Browser evaluation failed");
  }
  return result.result.value;
}
