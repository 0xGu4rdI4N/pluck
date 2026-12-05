# Pluck

A Chrome extension that turns what you read (ChatGPT answers, articles, docs) into your own notes.
Turn on **Capture**, select text, and it lands in the current project's note. With **Smart placement**
on, a small AI model decides *where* in the note each snippet belongs.

## Try it (5 minutes)

1. In this folder, run once:
   ```bash
   npm install
   ```
   ```bash
   npm run build
   ```
2. Open `chrome://extensions`, switch on **Developer mode** (top right), click **Load unpacked**, and pick the
   `.output/chrome-mv3` folder.
3. Pin the extension and click its icon: the notes side panel opens.
4. **Reload any tabs that were already open** (content scripts only attach to pages loaded after install).
5. Click **Capture** in the side panel, or press **Alt+Shift+N** (Option+Shift+N on Mac). The first time, Chrome asks
   whether Pluck may work on all websites (Pluck installs with no site access). The icon shows a yellow **ON** badge.
   Capture is per tab: only selections in that tab are added, and new tabs start with it off. A toast confirms each one and offers **Undo**.
   - **Alt+Shift+M** adds just the current selection, without turning on Capture mode.
   - Right-click a selection → **Pluck to notes** works too.
   - Change shortcuts at `chrome://extensions/shortcuts`.

**Smart placement:** in the side panel, click ⚙︎ and tick "Let AI decide…", then paste an Anthropic API key
(console.anthropic.com). Default model: `claude-haiku-5-5` (fast and cheap: well under a tenth of a cent per snippet).

**Getting notes out:** "Copy for Google Docs" puts formatted text on the clipboard: paste it into a Doc
and headings, bold, lists and code survive. "Export .md" downloads a Markdown file (works with Obsidian, Notion, GitHub).

While developing, `npm run dev` opens a Chrome window with the extension loaded and auto-reloads on every save.

## How it's built

| Piece | File | Job |
|---|---|---|
| Framework | [WXT](https://wxt.dev) + TypeScript + Vite | Modern extension tooling: hot reload, builds for Chrome/Edge/Firefox from one codebase |
| Content script | `entrypoints/content.ts` | Watches selections, converts the selected HTML to Markdown (Turndown), shows toasts |
| Background worker | `entrypoints/background.ts` | Single writer of notes: shortcuts, context menu, capture queue, undo |
| AI placement | `utils/placement.ts` | Sends the note's *outline* + the snippet to the chosen AI (Pluck AI, or the user's own Anthropic / OpenAI / Gemini / OpenRouter / OpenAI-compatible key); gets back `append` / `insert_after` / `new_section` |
| Accounts | `utils/account.ts` | Email-code sign-in, plan and usage, checkout and billing links, Pluck AI calls |
| Server | `supabase/` | Supabase: `accounts` table + quota functions, and Edge Functions `place` (Claude Haiku), `account` (plan, Dodo checkout and portal), `dodo-webhook` (subscription updates). Setup: [docs/PAID-SETUP.md](docs/PAID-SETUP.md) |
| Storage | `utils/store.ts` | Projects and blocks in `chrome.storage.local` (private, offline) |
| Side panel | `entrypoints/sidepanel/` | Read, edit, reorder, delete, switch projects, export |

A note is a list of **blocks** (headings and text), not one long string. That's the key design choice:
the AI only has to pick a position ("after block 7"), never rewrite your text, so it's fast and can't
garble what you captured.

## Review of the idea

The core idea is good: one gesture to save what you're reading, with the note organised for you. Things I changed or would push on:

1. **Don't make Google Docs the source of truth.** The Docs API edits by character index, which makes "insert
   under section X" slow and fragile, and it needs Google sign-in setup before anything works. Better: keep the note
   in the extension as structured blocks (done here) and *sync out* to Google Docs / Notion / Obsidian. You get
   instant saves, offline use, and placement that works, and Google Docs becomes one export option.
2. **"Every selection is captured" needs guard rails.** People select text to re-read it or to copy it. The build has:
   a visible ON badge, a toast on every capture, one-click Undo, double-click (single-word) selections ignored, and
   duplicates skipped. Worth considering later: a short grace period before saving, or a hold-key (capture only while Alt is held).
3. **Save context, not just text.** Each snippet keeps its source link. Next step: also store the *question you
   asked ChatGPT*. A snippet without its question loses half its meaning when you revise.
4. **AI should place, not paraphrase (by default).** Your words, or ChatGPT's, stay verbatim. A later, opt-in
   "tidy this section" action can merge duplicates or summarise, with a preview before it changes anything.
5. **The bigger product is revision, not capture.** Once notes exist: "quiz me on this project", flashcards
   (Anki export), "what did I learn this week". That's where this beats ChatGPT's own history.
6. **Privacy story matters.** You're reading people's ChatGPT pages. Local-first storage + "the API key never
   leaves your browser" is a selling point; keep it.

## Roadmap

- **v0.1:** capture mode, projects, side panel, Undo, Markdown + Google-Docs copy, optional AI placement.
- **v0.2:** tables, charts as pictures, per-tab capture, site access asked on first use.
- **v0.3 (this build):** smart placement with any provider (own key, free) or **Pluck AI** (50 free, then
  Pluck Plus at $3/month or $24/year via Dodo Payments). Server setup: [docs/PAID-SETUP.md](docs/PAID-SETUP.md).
- **Next:** sync (Google Docs, Notion, Obsidian) and revision features (quiz me, flashcards) as Plus perks.

## Limitations right now

- Tested by build and type-check, **not yet clicked through in a real browser**: expect small fixes on first run.
- Pages Chrome protects (Chrome Web Store, `chrome://` pages, the PDF viewer) can't be captured.
- Calling the API straight from the browser is fine for personal use; for a public release, move it behind a server (v0.4).
