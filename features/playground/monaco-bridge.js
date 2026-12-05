(() => {
  if (window.__nstSidekickMonacoBridgeInstalled) return;
  window.__nstSidekickMonacoBridgeInstalled = true;
  function findEditors() {
    const monaco = window.monaco;
    if (monaco?.editor && typeof monaco.editor.getEditors === "function") {
      try { return monaco.editor.getEditors(); } catch (_) {}
    }
    const candidates = [window.monacoEditors, window.__monacoEditors, window.editorInstances];
    for (const value of candidates) {
      if (Array.isArray(value)) return value;
      if (value && typeof value === "object") {
        const list = Object.values(value).filter((item) => item && typeof item.updateOptions === "function");
        if (list.length) return list;
      }
    }
    return [];
  }
  window.addEventListener("message", (event) => {
    if (event.source !== window || event.data?.source !== "NST_SIDEKICK_CONTENT") return;
    const { requestId, fontSize } = event.data;
    if (!Number.isInteger(fontSize) || fontSize < 12 || fontSize > 36) return;
    const editors = findEditors();
    let applied = false;
    for (const editor of editors) {
      try {
        if (typeof editor.updateOptions !== "function") continue;
        const model = editor.getModel?.();
        // Prefer the editor associated with the active Playground code model.
        if (!model || typeof editor.getDomNode !== "function") continue;
        const node = editor.getDomNode();
        if (!node || !node.classList?.contains("nst-sidekick-main-editor")) continue;
        editor.updateOptions({ fontSize, lineHeight: Math.ceil(fontSize * 1.45) });
        editor.layout?.();
        applied = true;
      } catch (_) {}
    }
    window.postMessage({ source: "NST_SIDEKICK_MONACO", requestId, ok: applied }, "*");
  });
})();
