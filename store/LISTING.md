# Chrome Web Store submission: Pluck 0.3.1

Everything the Developer Dashboard asks for, in the order it asks. Copy each block into the
matching field. Upload file: `.output/pluck-0.3.1-chrome.zip` (rebuild with `npm run zip`).

---

## 1. Account (one time, under ⚙ Account)

| Field | What to enter |
|---|---|
| Publisher / developer name | The name users will see under the extension, e.g. your name or "Pluck" |
| Contact email | An address you check. It must be verified before you can publish |
| Trader / non-trader declaration (EU) | **Non-trader** while it is free and a personal project. Choose **Trader** once you charge for it or run it as a business; Google then shows your address and phone to EU users |
| 2-step verification | Must be on for the Google account |

---

## 2. Package tab

Upload `pluck-0.3.1-chrome.zip`. Name, version, icons and permissions are read from it.

---

## 3. Store listing tab

### Product details

**Title** (from the zip): `Pluck`

**Summary** (from the zip, max 132 characters):
```
Pluck the lines that matter from anything you read into notes that organise themselves.
```

**Description** (max 16,000 characters):
```
Pluck turns what you read, especially long AI chat answers, into your own notes.

Turn on Capture for a tab and select anything: a sentence, a list, a table, a formula or a chart. It's added to your project notes in the side panel straight away, with a link back to where it came from. No copying, no pasting, no switching windows.

HOW IT WORKS
1. Open the side panel from the Pluck icon and pick or create a project, e.g. "Decision trees".
2. Click Capture (or press Alt+Shift+N). It only applies to the current tab.
3. Select text. Each selection lands in your note. Changed your mind? Click Undo on the pop-up.

WHAT IT KEEPS
• Formatting: headings, bold, lists, code blocks and LaTeX formulas
• Tables stay real tables, even when you select just a few rows
• Charts and diagrams are saved as pictures
• A source link and time on every snippet

SMART PLACEMENT (OPTIONAL)
An AI model reads the outline of your note and puts each new snippet where it belongs: under the matching section, or in a new section it names. Your words are never rewritten; it only chooses the position. Two ways to use it:
• Pluck AI: sign in with your email and get 50 free placements. Then Pluck Plus is $3 a month or $24 a year, with no API key needed.
• Your own key, free forever: Anthropic (Claude), OpenAI, Google Gemini, OpenRouter (hundreds of models), or any OpenAI-compatible server, including local models with Ollama or LM Studio.

YOUR NOTES, YOUR WAY
• Edit, reorder or delete any snippet; add your own section headings
• Copy the whole note with formatting and paste it into Google Docs
• Export as Markdown for Obsidian, Notion or GitHub
• Separate projects for each topic you're learning

PRIVATE BY DESIGN
Your notes are stored only in your browser and are never uploaded. An account is optional and only needed for Pluck AI. Selected text leaves your computer only if you turn on Smart placement, and then only to the AI you chose.

SHORTCUTS
• Alt+Shift+N: turn Capture on or off for this tab
• Alt+Shift+M: add the current selection once
• Right-click a selection → "Pluck to notes"
Change them at chrome://extensions/shortcuts
```

**Category**: Productivity → **Education** (alternative: Workflow & Planning)

**Language**: English

### Graphic assets (all in `store/`)

| Field | File | Required? |
|---|---|---|
| Store icon, 128×128 | `store/icon-128.png` | Yes |
| Screenshots, 1280×800 (1 to 5) | `store/screenshot-1-capture.png`, `store/screenshot-2-tables-charts.png`, `store/screenshot-3-organised.png` | At least 1 |
| Small promo tile, 440×280 | `store/promo-small-440x280.png` | Needed to be featured |
| Marquee promo tile, 1400×560 | not made | Optional |
| Promo video (YouTube link) | add your 15-second demo later | Optional |

### Additional fields

| Field | What to enter |
|---|---|
| Official URL | Leave empty (only for a verified domain you own) |
| Homepage URL | Optional. Your landing page or LinkedIn post, once you have one |
| Support URL | Optional. A support email page or a public issues page |
| Mature content | **No** |

---

## 4. Privacy tab

**Single purpose description:**
```
Pluck saves text, tables and charts that the user selects on a web page into notes the user keeps in the browser's side panel.
```

**Permission justifications:**

| Permission | Justification to paste |
|---|---|
| `storage` | `Stores the user's projects, notes and settings locally in the browser.` |
| `unlimitedStorage` | `Notes can include screenshots of charts the user captured, which can exceed the default 10 MB local storage limit.` |
| `contextMenus` | `Adds a "Pluck to notes" item to the right-click menu so the user can save a selection without turning on capture mode.` |
| `sidePanel` | `Shows the user's notes in Chrome's side panel next to the page they are reading.` |
| `scripting` | `Starts Pluck's selection script in a tab when the user turns on capture there, and keeps it registered for pages the user has allowed Pluck on.` |
| `activeTab` | `Lets the "Pluck to notes" right-click item and the keyboard shortcuts save the user's selection from the current tab, even before the user has granted any site access.` |
| Optional host permission `<all_urls>` | `Not granted at install. The first time the user clicks Capture, Pluck asks for it with Chrome's permission prompt, so the user can capture from any site they read (AI chats, documentation, articles). It is used to read the selection the user makes while capture is on, and to screenshot a chart the user selected (chrome.tabs.captureVisibleTab requires all-site access). Nothing is read unless the user turns on capture for that tab or chooses "Pluck to notes".` |

**Are you using remote code?** → **No, I am not using remote code.**
(All code is in the package. The AI providers and Pluck's server return data, not code.)

**Data usage: what user data do you collect?** Tick:
- ☑ **Personally identifiable information**: the user's email address, only if they create a Pluck account for Pluck AI.
- ☑ **Authentication information**: the user's own AI provider API keys (kept in the browser, sent only to that provider) and the Pluck sign-in token.
- ☑ **Website content**: the text the user selects. Sent for Smart placement only, to the AI the user chose.

Leave everything else unticked. Payments go through Dodo Payments' own checkout page, so Pluck doesn't collect financial information. Also leave health, location, web history, user activity and personal communications unticked.

**Certify all three:**
- ☑ I do not sell or transfer user data to third parties, outside of the approved use cases
- ☑ I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- ☑ I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:** publish `store/PRIVACY.md` somewhere public and paste the link here (see "Hosting the privacy policy" below).

---

## 5. Distribution tab

| Field | What to choose |
|---|---|
| Payments | **Free of charge** |
| Visibility | **Unlisted** for the first friends-only round; switch to **Public** when ready |
| Regions | **All regions** |

---

## 6. Submit for review

Click **Submit for review**. Leave "Publish automatically after review" on.
Reviews usually take a few days. If it's rejected, the email
names the rule. The usual causes are a vague permission justification or a privacy policy link
that doesn't open without signing in.

---

## Hosting the privacy policy

The GitHub repo is private, so a link into it won't work for reviewers. Any of these is fine,
as long as the page opens without signing in:
- **Google Sites** or **Notion** ("Share → Publish to web"): paste the text of `PRIVACY.md`
- **GitHub Gist** set to public: paste `PRIVACY.md`, use the gist's link
- A page on your own website, later

## For every update

1. Raise `"version"` in `package.json` (0.2.0 → 0.2.1 for fixes, 0.3.0 for features)
2. `npm run zip`, upload the new zip on the Package tab, submit
3. Commit and tag the same version on GitHub
