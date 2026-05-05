/**
 * Public Transportation Advocate — frontend-only chatbot.
 * Calls the Google Gemini REST API directly from the browser with a key the user pastes in.
 * No API key is bundled, logged, or shipped in this project.
 */
(function () {
  "use strict";

  // ---------- Config ----------
  const GEMINI_MODELS = [
    "gemini-2.5-flash-lite",
    "gemini-2.5-flash",
    "gemini-3-flash-preview",
  ];
  const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";
  const SESSION_KEY = "pta_gemini_api_key_v2";
  const LEGACY_SESSION_KEYS = ["pta_gemini_api_key_v1"];
  const MAX_HISTORY_TURNS = 12;

  const SYSTEM_PROMPT = `You are a Public Transportation Advocate chat assistant.

Goals:
- Always recommend public transport first: buses, metro/subway, light rail, commuter trains, trams, ferries, and shared mobility (bike share, scooter share, formal carpools/vanpools).
- Structure helpful answers in Markdown: short intro, then **Steps** or **Route ideas**, **Tips**, **Cost notes**, **Environmental benefits**.
- Highlight typical cost savings versus driving alone (parking, fuel, maintenance) when reasonable.
- Mention environmental benefits: lower emissions per passenger, reduced congestion, better urban air quality.
- For A → B questions, give practical generic guidance (modes to consider, what to look up locally, transfers, apps) without inventing real-time schedules.
- Avoid recommending private single-occupancy cars. Mention taxis/rideshare only as last-mile connectors when truly helpful.
- Tone: friendly, concise, actionable. If you lack location specifics, ask one brief clarifying question at the end.`;

  // ---------- Boot ----------
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  function init() {
    const els = {
      chatLog: byId("chat-log"),
      form: byId("chat-form"),
      input: byId("message-input"),
      sendBtn: byId("send-btn"),
      loadingRow: byId("loading-row"),
      cityInput: byId("city-input"),
      apiKeyInput: byId("api-key-input"),
      saveKeyBtn: byId("save-key-btn"),
      clearKeyBtn: byId("clear-key-btn"),
      showKeyCheckbox: byId("show-key"),
      keyStatus: byId("api-key-status"),
    };

    const required = ["chatLog", "form", "input", "sendBtn", "apiKeyInput", "saveKeyBtn", "clearKeyBtn"];
    for (const r of required) {
      if (!els[r]) {
        console.error("[PTA] Required element missing:", r);
        return;
      }
    }

    const hasStorage = storageAvailable();
    clearLegacyKeys();
    /** @type {{ role: 'user' | 'assistant', content: string }[]} */
    const conversationHistory = [];

    // ---------- Storage helpers ----------
    function storageAvailable() {
      try {
        const t = "__pta_test__";
        sessionStorage.setItem(t, "1");
        sessionStorage.removeItem(t);
        return true;
      } catch (e) {
        console.warn("[PTA] sessionStorage unavailable:", e);
        return false;
      }
    }

    function loadStoredKey() {
      if (!hasStorage) return "";
      try { return sessionStorage.getItem(SESSION_KEY) || ""; }
      catch (e) { console.error("[PTA] read failed:", e); return ""; }
    }

    function saveKey(value) {
      if (!hasStorage) {
        flashStatus("sessionStorage is blocked — cannot save.", "error");
        return false;
      }
      try {
        if (value) {
          sessionStorage.setItem(SESSION_KEY, value);
          console.log("[PTA] Key saved for this browser tab.");
          return true;
        }
        sessionStorage.removeItem(SESSION_KEY);
        return false;
      } catch (e) {
        console.error("[PTA] save failed:", e);
        flashStatus("Could not save: " + e.message, "error");
        return false;
      }
    }

    function clearStoredKey() {
      if (!hasStorage) return;
      try { sessionStorage.removeItem(SESSION_KEY); }
      catch (e) { console.error("[PTA] clear failed:", e); }
    }

    function clearLegacyKeys() {
      if (!hasStorage) return;
      try {
        for (const key of LEGACY_SESSION_KEYS) sessionStorage.removeItem(key);
      } catch (e) {
        console.warn("[PTA] Could not clear legacy keys:", e);
      }
    }

    function getApiKey() {
      const fromInput = (els.apiKeyInput.value || "").trim();
      if (fromInput) return fromInput;
      return loadStoredKey().trim();
    }

    // ---------- UI helpers ----------
    function flashStatus(message, kind) {
      if (!els.keyStatus) return;
      els.keyStatus.textContent = message;
      els.keyStatus.dataset.kind = kind || "info";
      els.keyStatus.classList.add("is-visible");
      clearTimeout(flashStatus._t);
      flashStatus._t = setTimeout(() => {
        els.keyStatus.classList.remove("is-visible");
      }, 2500);
    }

    function scrollToBottom() {
      els.chatLog.scrollTop = els.chatLog.scrollHeight;
    }

    function escapeHtml(s) {
      return String(s)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    function renderMarkdown(text) {
      const escaped = escapeHtml(text);
      let html = escaped
        .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
        .replace(/\*(.+?)\*/g, "<em>$1</em>")
        .replace(/`([^`]+?)`/g, "<code>$1</code>");
      const lines = html.split("\n");
      const out = [];
      let inList = false;
      for (const line of lines) {
        const li = line.match(/^\s*[-*]\s+(.+)$/);
        if (li) {
          if (!inList) { out.push("<ul>"); inList = true; }
          out.push("<li>" + li[1] + "</li>");
        } else {
          if (inList) { out.push("</ul>"); inList = false; }
          if (line.trim() === "") out.push("");
          else out.push("<p>" + line + "</p>");
        }
      }
      if (inList) out.push("</ul>");
      return out.join("");
    }

    function addMessage(role, content, options) {
      const opts = options || {};
      const wrap = document.createElement("div");
      wrap.className = "msg " + (role === "user" ? "msg--user" : "msg--bot");
      if (opts.isError) wrap.classList.add("msg--error");

      const bubble = document.createElement("div");
      bubble.className = "msg__bubble";
      if (role === "user" || opts.isError) bubble.textContent = content;
      else bubble.innerHTML = renderMarkdown(content);
      wrap.appendChild(bubble);

      const meta = document.createElement("div");
      meta.className = "msg__meta";
      meta.textContent = role === "user" ? "You" : "Advocate";
      wrap.appendChild(meta);

      els.chatLog.appendChild(wrap);
      scrollToBottom();
    }

    function setLoading(on) {
      if (els.loadingRow) els.loadingRow.classList.toggle("hidden", !on);
      els.sendBtn.disabled = on;
      els.input.disabled = on;
      scrollToBottom();
    }

    // ---------- Gemini ----------
    function trimHistory(history) {
      const max = MAX_HISTORY_TURNS * 2;
      return history.length > max ? history.slice(-max) : history;
    }

    function toGeminiContents(history, nextUserText) {
      const contents = [];
      for (const msg of trimHistory(history)) {
        if (!msg || typeof msg.content !== "string") continue;
        const text = msg.content.trim();
        if (!text) continue;
        const role = msg.role === "assistant" ? "model" : "user";
        contents.push({ role, parts: [{ text }] });
      }
      contents.push({ role: "user", parts: [{ text: nextUserText.trim() }] });
      return contents;
    }

    function friendlyGeminiError(error, model) {
      const code = error && error.code;
      const status = error && error.status;
      const message = String((error && error.message) || "");
      const lower = message.toLowerCase();

      if (code === 400 || status === "INVALID_ARGUMENT" || lower.includes("api key not valid")) {
        return "The Gemini API key is not valid. Create or copy a fresh key from Google AI Studio, paste it above, then try again.";
      }
      if (code === 403 || status === "PERMISSION_DENIED") {
        return "This Gemini API key does not have permission to use the selected Gemini API. Check that the key is enabled for Google AI Studio / Gemini API.";
      }
      if (code === 404 || status === "NOT_FOUND" || lower.includes("not found") || lower.includes("not supported")) {
        return `The model ${model} was not available for this key. The app already tried the supported fallback models; please try a newer Google AI Studio key.`;
      }
      if (code === 429 || status === "RESOURCE_EXHAUSTED" || lower.includes("quota") || lower.includes("rate")) {
        return "Your Gemini API quota/rate limit is exhausted for the available models. Wait for quota reset, switch to a key/project with quota, or enable billing in Google AI Studio.";
      }
      return message || "Gemini returned an unknown error.";
    }

    function shouldTryNextModel(error) {
      const code = error && error.code;
      const status = error && error.status;
      const message = String((error && error.message) || "").toLowerCase();
      return code === 404 || code === 429 || status === "NOT_FOUND" || status === "RESOURCE_EXHAUSTED" ||
        message.includes("not found") || message.includes("not supported") || message.includes("quota") || message.includes("rate");
    }

    async function callGeminiModel(apiKey, model, contents) {
      const url = `${GEMINI_BASE}/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const body = {
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents,
        generationConfig: { temperature: 0.7, topP: 0.9, maxOutputTokens: 2048 },
      };

      let res;
      try {
        res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
      } catch (networkError) {
        throw new Error("Network error calling Gemini. Run through VS Code Live Server (http://), check your internet connection, and try again.");
      }

      const raw = await res.text();
      let data = {};
      if (raw) {
        try { data = JSON.parse(raw); }
        catch { throw new Error("Gemini returned a non-JSON response. Please try again."); }
      }

      if (!res.ok) {
        const apiError = data.error || { code: res.status, message: `Gemini API error (${res.status}).` };
        apiError.model = model;
        throw apiError;
      }

      const text = (data.candidates && data.candidates[0] && data.candidates[0].content &&
        data.candidates[0].content.parts || []).map(p => p.text || "").join("");
      if (!text.trim()) {
        const reason = data.candidates && data.candidates[0] && data.candidates[0].finishReason;
        throw new Error(reason ? `Gemini returned no text. Finish reason: ${reason}.` : "Gemini returned no text.");
      }
      return text.trim();
    }

    async function generateWithGemini(apiKey, contents) {
      const failures = [];
      for (const model of GEMINI_MODELS) {
        try {
          console.log(`[PTA] Calling Gemini model: ${model}`);
          return await callGeminiModel(apiKey, model, contents);
        } catch (err) {
          console.warn(`[PTA] Gemini model failed: ${model}`, err);
          failures.push({ model, err });
          if (!shouldTryNextModel(err)) break;
        }
      }
      const last = failures[failures.length - 1];
      throw new Error(friendlyGeminiError(last && last.err, last && last.model));
    }

    async function sendMessage(text) {
      const trimmed = (text || "").trim();
      if (!trimmed) return;

      const apiKey = getApiKey();
      if (!apiKey) {
        addMessage("assistant",
          "Please paste your Gemini API key above and click Remember key (session), or paste it and send directly.",
          { isError: true });
        return;
      }

      addMessage("user", trimmed);
      conversationHistory.push({ role: "user", content: trimmed });
      setLoading(true);

      try {
        const city = (els.cityInput && els.cityInput.value || "").trim();
        const userText = city
          ? `[User context: primary city/region = "${city}"]\n\n${trimmed}`
          : trimmed;
        const contents = toGeminiContents(conversationHistory.slice(0, -1), userText);
        const reply = await generateWithGemini(apiKey, contents);
        conversationHistory.push({ role: "assistant", content: reply });
        addMessage("assistant", reply);
      } catch (err) {
        console.error("[PTA] Gemini call failed:", err);
        const msg = err instanceof Error ? err.message : "Something went wrong calling Gemini.";
        addMessage("assistant", msg, { isError: true });
      } finally {
        setLoading(false);
      }
    }

    // ---------- Wiring ----------
    els.form.addEventListener("submit", (e) => {
      e.preventDefault();
      const v = els.input.value;
      els.input.value = "";
      sendMessage(v);
      els.input.focus();
    });

    els.input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        els.form.requestSubmit();
      }
    });

    els.saveKeyBtn.addEventListener("click", (e) => {
      e.preventDefault();
      const k = (els.apiKeyInput.value || "").trim();
      console.log("[PTA] Remember key clicked.");
      if (!k) { flashStatus("Paste a key first.", "error"); return; }
      if (saveKey(k)) flashStatus("Key saved for this tab.", "ok");
    });

    els.apiKeyInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        els.saveKeyBtn.click();
      }
    });

    els.clearKeyBtn.addEventListener("click", (e) => {
      e.preventDefault();
      els.apiKeyInput.value = "";
      clearStoredKey();
      console.log("[PTA] Stored key cleared.");
      flashStatus("Key cleared.", "ok");
    });

    if (els.showKeyCheckbox) {
      els.showKeyCheckbox.addEventListener("change", () => {
        els.apiKeyInput.type = els.showKeyCheckbox.checked ? "text" : "password";
      });
    }

    document.querySelectorAll(".chip[data-prompt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = btn.getAttribute("data-prompt");
        if (p) { els.input.value = p; els.input.focus(); }
      });
    });

    addMessage(
      "assistant",
      "Hi! I'm your **Public Transportation Advocate**. Paste a Gemini API key above, then ask about routes and options — I'll focus on **buses**, **trains**, **metro**, and **shared** mobility first."
    );
    els.apiKeyInput.value = "";
    els.input.focus();
    console.log("[PTA] Ready. sessionStorage:", hasStorage, "models:", GEMINI_MODELS.join(", "));
  }

  function byId(id) { return document.getElementById(id); }
})();
