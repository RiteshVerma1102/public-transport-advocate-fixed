# Public Transportation Advocate

A frontend-only chatbot that advocates for public and shared mobility. It calls the Gemini API directly from the browser using a key you paste in.

> **Demo / learning project.** Your API key never leaves your browser except for the direct request to Google's Gemini API, but browser-side keys are still visible to anyone using that browser session. Do not ship this pattern as a production secret-storage solution.

## Features

- Pure HTML / CSS / JavaScript — no build step
- Gemini REST integration using current supported models:
  - `gemini-2.5-flash-lite` first
  - `gemini-2.5-flash` fallback
  - `gemini-3-flash-preview` fallback
- Correct endpoint: `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`
- API key input is empty by default; no API key is stored in the project files
- Optional "Remember key (session)" save / "Clear" remove / "Show" toggle
- Conversation memory trimmed to the last 12 turns
- Quick prompt chips, optional city context
- Loading animation and clearer Gemini quota / model / permission errors
- Works with VS Code Live Server

## Setup

1. Get a Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey).
2. Open the project folder in VS Code.
3. Install the **Live Server** extension if you do not already have it.
4. Right-click `index.html` → **Open with Live Server**.
5. Paste your API key into the input.
6. Either click **Remember key (session)** or just send a message while the key is in the input.

You can also serve it with any static server:

```bash
npx serve .
# or
python3 -m http.server 5500
```

## Project structure

```
public-transport-advocate/
├── index.html
├── css/
│   └── styles.css
├── js/
│   └── script.js
└── README.md
```

## How the key is handled

- No key is hardcoded in any file.
- The API key input is empty in the delivered project.
- If you click **Remember key (session)**, the key is saved only in `sessionStorage` under `pta_gemini_api_key_v2` for that browser tab/session.
- **Clear** removes the saved key.
- Requests go directly to Google's Gemini endpoint.

## Troubleshooting

- **Button does nothing** → open DevTools console; look for `[PTA]` logs.
- **`API key is not valid`** → create/copy a fresh key in Google AI Studio.
- **Permission denied** → confirm the key is enabled for the Gemini API in Google AI Studio.
- **Quota/rate limit exhausted** → wait for quota reset, switch to a key/project with quota, or enable billing in Google AI Studio.
- **CORS / network errors** → run through Live Server (`http://127.0.0.1:5500`), not `file://`.

## Notes about quota

Code cannot bypass a depleted Gemini quota. This version fixes the configuration/model issues and tries supported fallback models, but a key with no remaining quota will still need quota reset, billing, or replacement.

## License

MIT — for learning and demo purposes.
