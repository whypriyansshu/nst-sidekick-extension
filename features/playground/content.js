(() => {
  const STORAGE_KEY = "playgroundFontSize";
  const TOOLBAR_KEY = "playgroundToolbarEnabled";
  const TOOLBAR_POSITION_KEY = "playgroundToolbarPosition";
  const MIN_SIZE = 12;
  const MAX_SIZE = 36;
  const DEFAULT_SIZE = 14;
  const STYLE_ID = "nst-sidekick-editor-font-style";
  const DARK_CLASS = "nav-portal-dark";
  const DARK_STYLE_ID = "nav-portal-dark-style";
  // Run a small bridge in the page's JS world so Monaco's own layout options can be updated.
  (function injectMonacoBridge() {
    if (document.getElementById("nst-sidekick-monaco-bridge")) return;
    const script = document.createElement("script");
    script.id = "nst-sidekick-monaco-bridge";
    script.src = chrome.runtime.getURL("features/playground/monaco-bridge.js");
    script.onload = () => script.remove();
    (document.head || document.documentElement).appendChild(script);
  })();
  const DARK_EXCLUDED = ["/playground/", "/lecture/"];
  const PORTAL_DARK_CSS = `
    html.nav-portal-dark{filter:invert(92%) hue-rotate(180deg)!important;background:#fff!important}
    html.nav-portal-dark img,html.nav-portal-dark video,html.nav-portal-dark iframe,html.nav-portal-dark canvas,html.nav-portal-dark picture,html.nav-portal-dark svg image,html.nav-portal-dark [style*="background-image"]{filter:invert(100%) hue-rotate(180deg)!important}`;
  function luminance(color) {
    const m = String(color || "").match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
    if (!m) return null;
    const [r,g,b] = [Number(m[1]),Number(m[2]),Number(m[3])].map(v => {
      v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
    });
    return .2126*r + .7152*g + .0722*b;
  }
  function isAlreadyDark() {
    const rootBg = getComputedStyle(document.documentElement).backgroundColor;
    const bodyBg = document.body ? getComputedStyle(document.body).backgroundColor : "";
    const rootLum = luminance(rootBg), bodyLum = luminance(bodyBg);
    // A genuinely dark page background is enough to avoid inverting it into a light page.
    return (rootLum !== null && rootLum < .22) || (bodyLum !== null && bodyLum < .22);
  }
  function isPortalPage() {
    return location.hostname === "my.newtonschool.co" &&
      !DARK_EXCLUDED.some(path => location.pathname.includes(path));
  }
  function applyPortalDarkMode(enabled) {
    if (!document.documentElement) return;
    let style = document.getElementById(DARK_STYLE_ID);
    if (!style) {
      style = document.createElement("style");
      style.id = DARK_STYLE_ID;
      (document.head || document.documentElement).appendChild(style);
    }
    style.textContent = PORTAL_DARK_CSS;
    const shouldInvert = Boolean(enabled) && isPortalPage() && !isAlreadyDark();
    document.documentElement.classList.toggle(DARK_CLASS, shouldInvert);
    return { eligible: isPortalPage(), alreadyDark: isPortalPage() && isAlreadyDark(), active: shouldInvert };
  }
  function readPortalDarkSetting() {
    return chrome.storage.local.get("settings").then(({settings}) =>
      Boolean(settings && settings.portalDark)
    ).catch(() => false);
  }
  readPortalDarkSetting().then(applyPortalDarkMode);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.settings) {
      applyPortalDarkMode(Boolean(changes.settings.newValue && changes.settings.newValue.portalDark));
    }
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes[STORAGE_KEY]) {
      const value = Number(changes[STORAGE_KEY].newValue);
      if (Number.isInteger(value)) {
        currentSize = Math.max(MIN_SIZE, Math.min(MAX_SIZE, value));
        queueApply();
        renderFloatingToolbar();
      }
    }
    if (changes[TOOLBAR_KEY]) syncFloatingToolbar(Boolean(changes[TOOLBAR_KEY].newValue));
  });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === "NST_GET_PORTAL_DARK_STATUS") {
      readPortalDarkSetting().then(enabled => sendResponse(applyPortalDarkMode(enabled)));
      return true;
    }
  });

  let currentSize = DEFAULT_SIZE;
  let observer = null;
  let applyQueued = false;
  let toolbarHost = null;
  let toolbarShadow = null;
  let toolbarEnabled = false;
  let toolbarPosition = null;
  let dragState = null;

  function getMainEditor() {
    const editors = [...document.querySelectorAll(".monaco-editor")];
    const candidates = editors
      .filter((el) => el.isConnected && el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0)
      .map((el) => ({
        el,
        rect: el.getBoundingClientRect(),
        lineCount: el.querySelectorAll(".view-line").length
      }))
      .sort((a, b) => (b.rect.height - a.rect.height) || (b.lineCount - a.lineCount));

    // Conservative heuristic based on the observed page: main editor is the largest visible Monaco editor.
    // Fail safely if there is not a clear candidate.
    if (!candidates.length) return null;
    if (candidates.length > 1 && Math.abs(candidates[0].rect.height - candidates[1].rect.height) < 40) {
      return null;
    }
    return candidates[0].el;
  }

  function isPlaygroundEditorPage() {
    const path = location.pathname.toLowerCase();
    return location.hostname === "my.newtonschool.co" &&
      !path.includes("lecture") &&
      !path.includes("/playground/overview") &&
      (path.includes("playground") || Boolean(getMainEditor()));
  }

  function ensureStyle() {
    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement("style");
      style.id = STYLE_ID;
      (document.head || document.documentElement).appendChild(style);
    }
    // Do not force a fixed CSS line-height: Monaco computes row positions internally.
    // Native editor options are applied by the page-world bridge below.
    style.textContent = `
      .monaco-editor.nst-sidekick-main-editor .view-line,
      .monaco-editor.nst-sidekick-main-editor .view-line span,
      .monaco-editor.nst-sidekick-main-editor .line-numbers {
        font-size: ${currentSize}px !important;
      }
    `;
  }

  function requestNativeEditorSize(editor, size) {
    const requestId = `nst-font-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        window.removeEventListener("message", onMessage);
        resolve(false);
      }, 700);
      function onMessage(event) {
        if (event.source !== window || event.data?.source !== "NST_SIDEKICK_MONACO" || event.data?.requestId !== requestId) return;
        clearTimeout(timeout);
        window.removeEventListener("message", onMessage);
        resolve(Boolean(event.data.ok));
      }
      window.addEventListener("message", onMessage);
      window.postMessage({ source: "NST_SIDEKICK_CONTENT", requestId, fontSize: size }, "*");
    });
  }

  function applySize() {
    applyQueued = false;
    const mainEditor = getMainEditor();
    document.querySelectorAll(".monaco-editor.nst-sidekick-main-editor")
      .forEach((el) => el.classList.remove("nst-sidekick-main-editor"));

    if (!mainEditor) return false;
    mainEditor.classList.add("nst-sidekick-main-editor");
    ensureStyle();
    requestNativeEditorSize(mainEditor, currentSize).then((ok) => {
      if (!ok) {
        console.warn("NST Sidekick: the page did not expose a native Monaco editor handle; font-size changes may not be fully laid out.");
      }
    });
    return true;
  }

  function queueApply() {
    if (applyQueued) return;
    applyQueued = true;
    requestAnimationFrame(applySize);
  }


  function ensureFloatingToolbar() {
    if (toolbarHost?.isConnected) return;
    toolbarHost = document.createElement("div");
    toolbarHost.id = "nst-sidekick-floating-toolbar-host";
    toolbarHost.style.cssText = "all:initial;display:block;position:fixed;right:18px;bottom:18px;left:auto;top:auto;z-index:2147483647;width:max-content;height:auto;min-width:0;max-width:none;overflow:visible;visibility:visible;opacity:1;pointer-events:auto;contain:layout style;";
    toolbarShadow = toolbarHost.attachShadow({ mode: "closed" });
    toolbarShadow.innerHTML = `
      <style>
        :host { all: initial; display:block; position:fixed; z-index:2147483647; width:max-content; height:auto; visibility:visible; opacity:1; pointer-events:auto; }
        .panel { display:flex; align-items:center; gap:6px; padding:7px; border:1px solid rgba(141,187,255,.42); border-radius:15px; background:rgba(17,22,31,.97); color:#f4f6fa; box-shadow:0 12px 32px rgba(0,0,0,.38),inset 0 1px 0 rgba(255,255,255,.09),0 0 20px rgba(57,125,222,.18); backdrop-filter:blur(18px) saturate(145%); -webkit-backdrop-filter:blur(18px) saturate(145%); font:13px/1.2 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif; cursor:grab; user-select:none; }
        .panel:active { cursor:grabbing; }
        button { all:unset; box-sizing:border-box; width:40px; height:40px; display:grid; place-items:center; border:1px solid rgba(188,204,228,.2); border-radius:11px; background:rgba(255,255,255,.075); color:#e7f0ff; font:650 22px/1 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif; cursor:pointer; transition:background .16s,border-color .16s,box-shadow .16s,transform .16s; user-select:none; }
        button:hover:not(:disabled) { background:rgba(57,125,222,.28); border-color:rgba(106,166,255,.78); box-shadow:0 0 13px rgba(57,125,222,.22); }
        button:active:not(:disabled) { transform:scale(.96); }
        button:focus-visible { outline:2px solid #6aa6ff; outline-offset:2px; }
        button:disabled { opacity:.32; cursor:not-allowed; }
        .reset { font-size:20px; }
        .panel[hidden] { display:none !important; }
        @media (prefers-reduced-motion:reduce) { button { transition:none; } }
      </style>
      <div class="panel" role="toolbar" aria-label="NST Sidekick editor text size" title="Drag this toolbar to move it">
        <button id="minus" type="button" aria-label="Decrease editor text size" title="Decrease text size">−</button>
        <button id="plus" type="button" aria-label="Increase editor text size" title="Increase text size">+</button>
        <button id="reset" class="reset" type="button" aria-label="Reset editor text size" title="Reset text size">↻</button>
      </div>`;
    toolbarShadow.getElementById("minus").addEventListener("click", () => changeFloatingSize(-1));
    toolbarShadow.getElementById("plus").addEventListener("click", () => changeFloatingSize(1));
    toolbarShadow.getElementById("reset").addEventListener("click", () => changeFloatingSize(0, true));
    const panel = toolbarShadow.querySelector(".panel");
    panel.addEventListener("pointerdown", startToolbarDrag);
    document.addEventListener("pointermove", moveToolbarDrag, true);
    document.addEventListener("pointerup", endToolbarDrag, true);
    (document.body || document.documentElement).appendChild(toolbarHost);
    applyToolbarPosition();
    renderFloatingToolbar();
  }

  function applyToolbarPosition() {
    if (!toolbarHost) return;
    if (toolbarPosition && Number.isFinite(toolbarPosition.x) && Number.isFinite(toolbarPosition.y)) {
      toolbarHost.style.left = `${Math.max(0, Math.min(window.innerWidth - 60, toolbarPosition.x))}px`;
      toolbarHost.style.top = `${Math.max(0, Math.min(window.innerHeight - 60, toolbarPosition.y))}px`;
      toolbarHost.style.right = "auto";
      toolbarHost.style.bottom = "auto";
    } else {
      toolbarHost.style.left = "auto";
      toolbarHost.style.top = "auto";
      toolbarHost.style.right = "18px";
      toolbarHost.style.bottom = "18px";
    }
  }

  function startToolbarDrag(event) {
    if (event.button !== 0 || event.composedPath().some(node => node instanceof HTMLButtonElement)) return;
    const rect = toolbarHost.getBoundingClientRect();
    dragState = { pointerId: event.pointerId, offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top };
    event.preventDefault();
  }

  function moveToolbarDrag(event) {
    if (!dragState || event.pointerId !== dragState.pointerId || !toolbarHost) return;
    const x = Math.max(0, Math.min(window.innerWidth - toolbarHost.offsetWidth, event.clientX - dragState.offsetX));
    const y = Math.max(0, Math.min(window.innerHeight - toolbarHost.offsetHeight, event.clientY - dragState.offsetY));
    toolbarHost.style.left = `${x}px`; toolbarHost.style.top = `${y}px`;
    toolbarHost.style.right = "auto"; toolbarHost.style.bottom = "auto";
    toolbarPosition = { x, y };
  }

  function endToolbarDrag(event) {
    if (!dragState || event.pointerId !== dragState.pointerId) return;
    dragState = null;
    if (toolbarPosition) chrome.storage.local.set({ [TOOLBAR_POSITION_KEY]: toolbarPosition }).catch(() => {});
  }

  function renderFloatingToolbar() {
    if (!toolbarHost || !toolbarShadow) return;
    const editorReady = Boolean(getMainEditor());
    toolbarShadow.getElementById("minus").disabled = !editorReady || currentSize <= MIN_SIZE;
    toolbarShadow.getElementById("plus").disabled = !editorReady || currentSize >= MAX_SIZE;
    toolbarShadow.getElementById("reset").disabled = !editorReady;
    toolbarHost.title = editorReady ? "NST Sidekick editor text size controls — drag to reposition" : "Waiting for the Playground code editor";
  }

  function removeFloatingToolbar() {
    toolbarHost?.remove();
    document.removeEventListener("pointermove", moveToolbarDrag, true);
    document.removeEventListener("pointerup", endToolbarDrag, true);
    toolbarHost = null;
    toolbarShadow = null;
    dragState = null;
  }

  async function syncFloatingToolbar(enabled) {
    if (!isPlaygroundEditorPage()) {
      removeFloatingToolbar();
      return;
    }
    toolbarEnabled = Boolean(enabled);
    if (toolbarEnabled) {
      if (!toolbarPosition) {
        const saved = await chrome.storage.local.get(TOOLBAR_POSITION_KEY).catch(() => ({}));
        toolbarPosition = saved[TOOLBAR_POSITION_KEY] || null;
      }
      ensureFloatingToolbar();
      queueApply();
      renderFloatingToolbar();
    } else {
      removeFloatingToolbar();
    }
  }

  async function changeFloatingSize(delta, reset = false) {
    const next = reset ? DEFAULT_SIZE : Math.max(MIN_SIZE, Math.min(MAX_SIZE, currentSize + delta));
    if (next === currentSize) return;
    currentSize = next;
    const applied = applySize();
    if (!applied) {
      currentSize = reset ? DEFAULT_SIZE : Math.max(MIN_SIZE, Math.min(MAX_SIZE, currentSize - delta));
      return;
    }
    try {
      await chrome.storage.local.set({ [STORAGE_KEY]: currentSize });
    } catch (error) {
      console.warn("NST Sidekick could not save editor text size.", error);
    }
    renderFloatingToolbar();
  }

  async function loadPreference() {
    try {
      const stored = await chrome.storage.local.get(STORAGE_KEY);
      if (Number.isInteger(stored[STORAGE_KEY])) {
        currentSize = Math.max(MIN_SIZE, Math.min(MAX_SIZE, stored[STORAGE_KEY]));
      }
    } catch {
      currentSize = DEFAULT_SIZE;
    }
    queueApply();
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes[STORAGE_KEY]) {
      const value = Number(changes[STORAGE_KEY].newValue);
      if (Number.isInteger(value)) {
        currentSize = Math.max(MIN_SIZE, Math.min(MAX_SIZE, value));
        queueApply();
        renderFloatingToolbar();
      }
    }
    if (changes[TOOLBAR_KEY]) syncFloatingToolbar(Boolean(changes[TOOLBAR_KEY].newValue));
  });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === "NST_TOGGLE_FLOATING_TOOLBAR") {
      (async () => {
        if (!isPlaygroundEditorPage()) {
          sendResponse({ ok: false, visible: false, message: "Open a Newton Playground coding page first." });
          return;
        }
        const enabled = Boolean(message.enabled);
        await chrome.storage.local.set({ [TOOLBAR_KEY]: enabled });
        await syncFloatingToolbar(enabled);
        const rect = toolbarHost?.getBoundingClientRect();
        const visible = Boolean(enabled && toolbarHost?.isConnected && toolbarShadow?.querySelector('.panel') && rect && rect.width > 0 && rect.height > 0);
        sendResponse({ ok: visible === enabled, visible, enabled, editorReady: Boolean(getMainEditor()), message: visible ? "" : "Sidekick could not display the toolbar. Refresh the Playground tab and try again." });
      })().catch(() => sendResponse({ ok: false, visible: false, message: "Could not create the editor toolbar. Refresh the Playground tab and try again." }));
      return true;
    }
    if (message?.type === "NST_GET_STATUS") {
      const editor = getMainEditor();
      sendResponse({
        ready: Boolean(editor),
        fontSize: currentSize,
        editorCount: document.querySelectorAll(".monaco-editor").length
      });
      return;
    }

    if (message?.type === "NST_SET_FONT_SIZE") {
      const requested = Number(message.fontSize);
      if (!Number.isFinite(requested)) {
        sendResponse({ ok: false, message: "Invalid font size." });
        return;
      }
      currentSize = Math.max(MIN_SIZE, Math.min(MAX_SIZE, Math.round(requested)));
      const applied = applySize();
      requestNativeEditorSize(getMainEditor(), currentSize).then((nativeApplied) => {
        sendResponse({
          ok: applied && nativeApplied,
          fontSize: currentSize,
          message: !applied ? "Could not safely identify the main editor." : (!nativeApplied ? "The editor did not expose its native layout API. Refresh the Playground page and try again." : "")
        });
      });
      return true;
    }
  });

  // Watch Newton pages for the Playground editor because the editor can mount after initial load.
  if (location.hostname === "my.newtonschool.co" && !location.pathname.toLowerCase().includes("lecture")) {
    observer = new MutationObserver(() => {
      if (isPlaygroundEditorPage()) queueApply();
      if (toolbarHost && getMainEditor()) renderFloatingToolbar();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    loadPreference();
    window.addEventListener("resize", applyToolbarPosition);
    chrome.storage.local.get(TOOLBAR_KEY)
      .then((stored) => syncFloatingToolbar(Boolean(stored[TOOLBAR_KEY])))
      .catch(() => {});
  }
})();