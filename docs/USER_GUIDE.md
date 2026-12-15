# User Guide

This guide covers installing **Answer Agent**, configuring your LLM transport, using the floating panel on quiz pages, and managing site profiles and skills.

> [!NOTE]
> The extension's UI labels are currently written in Indonesian, while this documentation provides English references alongside the corresponding Indonesian UI labels.

---

## 1. Installation

### Option A: Download Pre-Built Packages (ZIP / CRX)
- **GitHub Releases:** Download `answer-agent-<version>-chrome.zip` or `answer-agent-<version>-chrome.crx` from the repository's **Releases** page.
- **GitHub Actions Artifacts (Latest `main`):** Open **Actions -> CI**, select the latest green run, and download **`answer-agent-packages`** (includes Chrome `.zip`, Chrome `.crx`, Firefox `.zip`, and `SHA256SUMS.txt`).
- To install the `.zip`: extract it, open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and select the extracted folder.

### Option B: Build Locally from Source
1. Build the extension:
   ```bash
   pnpm install
   pnpm build
   ```
2. Open Chrome and navigate to `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select `.output/chrome-mv3`.

---

## 2. Configuring Transport

Open settings by clicking the **Answer Agent** toolbar icon (Popup) or clicking **Tab Baru** / the gear icon to open the full **Options** page.

### Option A: API Mode (Recommended)
1. Under **Transport & Provider**, set **Mode Transport** to **API (OpenAI-compatible)**.
2. Fill in:
   - **Base URL**: e.g. `https://api.openai.com/v1` (or any compatible provider URL such as OpenRouter, Groq, Together, local Ollama/LM Studio `/v1`).
   - **Model**: e.g. `gpt-4o-mini` or another model supported by your endpoint.
   - **API Key**: Stored locally in `chrome.storage.local` and never sent to web page content scripts.
   - **Model mendukung input gambar (Vision)**: Enable if your chosen model supports `image_url` inputs for diagram/image-based questions.
3. Click **Simpan Konfigurasi API**.

### Option B: WebChat Mode *(In Development)*
> [!WARNING]
> **WebChat mode is currently under active development.** It relies on live DOM selectors of third-party AI websites, which frequently change. Use **API Mode** whenever reliability is required.

1. Set **Mode Transport** to **Web Chat (Dalam Pengembangan)**.
2. Choose a **Provider Web Chat**:
   - `ChatGPT (chatgpt.com)`
   - `Claude (claude.ai)`
   - `Gemini (gemini.google.com)`
   - `DeepSeek (chat.deepseek.com)`
   - `Perplexity (perplexity.ai)`
   - `Grok (grok.com)`
3. Make sure you are already logged in to that provider in your browser.
4. Optionally toggle **Aktifkan upload gambar eksperimental (paste/drop)** if testing image questions.

---

## 3. Using the Floating Panel

When you visit a web page (unless excluded or hidden), Answer Agent renders a floating Sparkles button in the corner:

- **Click the Sparkles button**: Starts scanning the current question (`Siap` -> `Memindai` / `Belajar` -> `Menjawab` -> `Selesai`).
- **Drag handle / edge dock**: Reposition the floating button/panel anywhere along the right/top area, or hide it to the screen edge.
- **Expanded Panel Controls**:
  - **Scan ulang** (`Rescan`): Re-scan and solve the current question.
  - **Next: Manual / Otomatis**: Switch between solving one question at a time (`Manual`) or automatically answering and clicking the page's Next button (`Otomatis`).
  - **Output toggles**: Independently toggle **Highlight** (`highlightAnswer`), **Autofill** (`autoClickAnswer`), and **Teks Jawaban** (`showAnswerText`) per site.
  - **Auto-scan**: Automatically detect and solve when navigating to a new question/page.
  - **Salin** (`Copy`): Copy the generated answer text to your clipboard (helpful if a third-party rich editor rejects autofill).
  - **Debug Console**: View real-time background/loop logs directly inside the panel.

---

## 4. Popup & Options Controls

### General (`Umum` tab in Popup)
- **Global Enable/Disable**: Quickly turn the extension on or off.
- **Hide Floating UI**: Hide the panel on the current tab or across all tabs (`hideFloatingFull`).
- **Per-Site Controls**: Exclude the current hostname or customize output and navigation preferences for that specific site (`siteProfiles`).

### Sites & Skills (`Situs & Skill` tab)
- **Excluded Hosts (`excludedHosts`)**: Add domains (e.g. `example.com`, which also matches subdomains like `app.example.com`) where Answer Agent will remain inactive.
- **Skill Management**:
  - View learned site skills (`host`, `pathPattern`, success/fail counts).
  - Delete individual skills so the agent re-learns a site layout.
  - **Export / Import Skills**: Back up or share learned skills as a `.json` bundle (`SkillExportBundleSchema`).

### Clear Data (Partial / Global) (`Clear Data (Sebagian / Global)`)
Located in **Popup -> Situs & Skill** (and shortcut `Clear data...` in the **Umum** active-site card) as well as **Options -> Situs & Skill**. It uses a **2-step inline confirmation** mechanism and supports two modes:

1. **Per Situs (Sebagian)**:
   - Targets a single hostname (auto-filled with the active tab's host in the Popup, or selectable/editable in Options).
   - Independently choose which categories to remove for that host:
     - **Skill situs** (learned selectors in IndexedDB)
     - **Cache jawaban** (cached answers tagged with that host)
     - **Profil & preferensi situs** (`siteProfiles[host]`)
2. **Global (Semua Data)**:
   - Clears all skills, answer caches, and/or site profiles across every website while **keeping your API key and transport settings intact** by default.
   - Optionally check **Pengaturan global, API Key & posisi Floating UI (Factory Reset)** to perform a full factory reset to default extension settings.
