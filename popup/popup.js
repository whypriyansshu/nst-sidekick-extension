const MIN_SIZE = 12;
const MAX_SIZE = 36;
const STEP = 1;
const SIZE_KEY = "playgroundFontSize";
const TOOLBAR_KEY = "playgroundToolbarEnabled";
const $ = (id) => document.getElementById(id);
let activeTabId = null;
let supportedPage = false;
let currentSize = 14;
let editorState = "unknown";

function showNotice(message = "", kind = "") {
  const notice = $("notice");
  notice.textContent = message;
  notice.className = `notice ${kind}`.trim();
  notice.hidden = !message;
}
function renderSize() {
  $("fontSize").textContent = `${currentSize} px`;
  $("decrease").disabled = !supportedPage || editorState !== "ready" || currentSize <= MIN_SIZE;
  $("increase").disabled = !supportedPage || editorState !== "ready" || currentSize >= MAX_SIZE;
  $("reset").disabled = !supportedPage || editorState !== "ready";
}
async function queryPage() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTabId = tab?.id ?? null;
  const url = tab?.url || "";
  supportedPage = /^https:\/\/my\.newtonschool\.co\//.test(url) && (/\/playgrounds?\/[^/]+/i.test(new URL(url).pathname) || /\/playground\/code/i.test(new URL(url).pathname)) && !/lecture/i.test(new URL(url).pathname);
  editorState = supportedPage ? "detecting" : "unsupported";
  // Always keep the same home page visible. Never swap to an unsupported-page screen.
  $("toolsArea").hidden = false;
  $("unsupportedState")?.remove();
  $("homeLinks").hidden = false;
  $("editorError").hidden = true;
  $("siteTitle").textContent = "Newton Playground";
  $("siteSubtitle").textContent = supportedPage ? "Detecting code editor…" : "Open a Newton Playground coding page to use this tool.";
  $("siteIcon").textContent = "</>";
  const stored = await chrome.storage.local.get([SIZE_KEY, TOOLBAR_KEY]);
  currentSize = Number.isInteger(stored[SIZE_KEY]) ? stored[SIZE_KEY] : 14;
  const toolbarToggle = $("toolbarToggle");
  toolbarToggle.disabled = !supportedPage || activeTabId == null;
  toolbarToggle.setAttribute("aria-pressed", String(Boolean(stored[TOOLBAR_KEY])));
  toolbarToggle.title = supportedPage ? (stored[TOOLBAR_KEY] ? "Hide floating editor controls on Playground" : "Show floating editor controls on Playground") : "Open a Newton Playground coding page to use floating editor controls";
  $("toolDescription").textContent = "Increase or decrease code text size without zooming the entire page.";
  if (!supportedPage || activeTabId == null) {
    $("helper").textContent = "Open Newton Playground to enable these controls. Your chosen size is saved automatically.";
    renderSize();
    return;
  }
  try {
    const response = await chrome.tabs.sendMessage(activeTabId, { type: "NST_GET_STATUS" });
    if (response?.ready) {
      editorState = "ready";
      $("siteSubtitle").textContent = "Coding editor detected on this page.";
      if (Number.isInteger(response.fontSize)) currentSize = response.fontSize;
      $("helper").textContent = "Your preference is saved automatically.";
    } else {
      editorState = "detecting";
      $("siteSubtitle").textContent = "The playground is open, but the editor is still loading.";
      $("helper").textContent = "Wait a few seconds, then reopen Sidekick.";
    }
  } catch {
    editorState = "error";
    $("siteSubtitle").textContent = "Open a coding page in Newton Playground to activate the editor tool.";
    $("helper").textContent = "The editor controls are disabled until Sidekick can connect to the code editor.";
  }
  renderSize();
}
async function changeSize(delta) {
  if (!supportedPage || editorState !== "ready" || activeTabId == null) return;
  const next = Math.max(MIN_SIZE, Math.min(MAX_SIZE, currentSize + delta));
  if (next === currentSize) return;
  try {
    const response = await chrome.tabs.sendMessage(activeTabId, { type: "NST_SET_FONT_SIZE", fontSize: next });
    if (!response?.ok) { showNotice(response?.message || "The editor could not be updated.", "error"); return; }
    currentSize = next;
    await chrome.storage.local.set({ [SIZE_KEY]: currentSize });
    renderSize(); showNotice("");
  } catch { showNotice("Could not reach the editor. Reload the Playground page and try again.", "error"); }
}
async function resetSize() {
  if (!supportedPage || editorState !== "ready" || activeTabId == null) return;
  try {
    const response = await chrome.tabs.sendMessage(activeTabId, { type: "NST_SET_FONT_SIZE", fontSize: 14 });
    if (!response?.ok) throw new Error(response?.message || "Could not reset the editor.");
    currentSize = 14;
    await chrome.storage.local.set({ [SIZE_KEY]: currentSize });
    renderSize(); showNotice("Reset to 14 px.", "success");
  } catch (error) { showNotice(error.message || "Could not reset the editor size.", "error"); }
}
function openFeedback(category = "General feedback") {
  $("feedbackCategory").value = category;
  $("feedbackPanel").hidden = false;
  $("feedbackPanel").setAttribute("aria-hidden", "false");
  $("feedbackMessage").focus();
  setFeedbackStatus("");
}
function closeFeedback() {
  if ($("submitFeedback").disabled) return;
  $("feedbackPanel").hidden = true;
  $("feedbackPanel").setAttribute("aria-hidden", "true");
}
function setFeedbackStatus(message, kind = "") {
  const status = $("feedbackStatus");
  status.textContent = message;
  status.className = `feedback-status ${kind}`.trim();
  status.hidden = !message;
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[TOOLBAR_KEY]) {
    const enabled = Boolean(changes[TOOLBAR_KEY].newValue);
    $("toolbarToggle").setAttribute("aria-pressed", String(enabled));
    $("toolbarToggle").title = enabled ? "Hide floating editor controls on Playground" : "Show floating editor controls on Playground";
  }
});

$("toolbarToggle").addEventListener("click", async () => {
  if (!supportedPage || activeTabId == null) return;
  const button = $("toolbarToggle");
  button.disabled = true;
  try {
    const stored = await chrome.storage.local.get(TOOLBAR_KEY);
    const enabled = !Boolean(stored[TOOLBAR_KEY]);
    const response = await chrome.tabs.sendMessage(activeTabId, { type: "NST_TOGGLE_FLOATING_TOOLBAR", enabled });
    if (!response?.ok) {
      showNotice(response?.message || "Sidekick couldn't show the toolbar. Refresh the Playground tab and try again.", "error");
      return;
    }
    button.setAttribute("aria-pressed", String(enabled));
    button.title = enabled ? "Hide floating editor controls on Playground" : "Show floating editor controls on Playground";
    showNotice(enabled ? (response.editorReady ? "Floating editor controls are on. Drag the toolbar to move it." : "Floating controls are on; waiting for the code editor to load.") : "Floating editor controls are off.", "success");
  } catch {
    showNotice("Couldn't reach Sidekick on this tab. Reload the extension, refresh Playground, and try again.", "error");
  } finally {
    button.disabled = !supportedPage || activeTabId == null;
  }
});
$("decrease").addEventListener("click", () => changeSize(-STEP));
$("increase").addEventListener("click", () => changeSize(STEP));
$("reset").addEventListener("click", resetSize);
$("haveIdea").addEventListener("click", () => openFeedback("Feature request"));
$("feedbackSupport").addEventListener("click", () => openFeedback("General feedback"));
$("openPlayground").addEventListener("click", () => { chrome.tabs.create({ url: "https://my.newtonschool.co/playgrounds" }); window.close(); });
$("errorReport")?.addEventListener("click", () => openFeedback("Bug report"));
$("errorReload")?.addEventListener("click", async () => { if (activeTabId != null) { try { await chrome.tabs.reload(activeTabId); window.close(); } catch { showNotice("Could not reload this tab.", "error"); } } });
$("closeFeedback").addEventListener("click", closeFeedback);
$("cancelFeedback").addEventListener("click", closeFeedback);
$("feedbackBackdrop").addEventListener("click", closeFeedback);
document.addEventListener("keydown", event => { if (event.key === "Escape" && !$("feedbackPanel").hidden) closeFeedback(); });
const FEEDBACK_ENDPOINT = "https://script.google.com/macros/s/AKfycbwvzmAGOb1oqCiNURxVlPUMjYtH4GlE6n7zn63U-XlIcYM66wsh0QBn_ORa8Tt7ImIw/exec";
$("feedbackForm").addEventListener("submit", async event => {
  event.preventDefault();
  const button = $("submitFeedback");
  const message = $("feedbackMessage").value.trim();
  const email = $("feedbackEmail").value.trim();
  if (message.length < 3) { setFeedbackStatus("Please enter a little more detail.", "error"); return; }
  button.disabled = true; button.textContent = "Sending…"; setFeedbackStatus("Sending your feedback…");
  try {
    const response = await fetch(FEEDBACK_ENDPOINT, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ type: "submit-feedback", category: $("feedbackCategory").value, message, email, website: $("feedbackWebsite").value }), redirect: "follow" });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result || !result.ok) throw new Error(result?.error || "Google did not confirm delivery.");
    $("feedbackForm").reset(); setFeedbackStatus("Thanks — your feedback was sent successfully.", "success");
  } catch (error) {
    setFeedbackStatus("Couldn't confirm Google's response. Please verify delivery before retrying.", "error");
    console.error("NST Sidekick feedback error:", error);
  } finally { button.disabled = false; button.textContent = "Send feedback"; }
});
(async () => { await queryPage(); })();

const creatorLink = $("creatorLink");
if (creatorLink) creatorLink.addEventListener("click", (event) => {
  event.preventDefault();
  chrome.tabs.create({ url: "https://www.instagram.com/whypriyansshu/" });
});
