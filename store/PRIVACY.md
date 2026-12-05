# Pluck privacy policy

_Last updated: 5 December 2026 (version 0.3)_

Pluck is a Chrome extension that saves text, tables and charts you select on web pages into
notes you keep in Chrome's side panel. This policy explains what data Pluck handles and where
it goes.

## The short version

- Your notes stay in your browser. They are never uploaded to Pluck.
- Pluck reads a page only when you turn on Capture for that tab or choose "Pluck to notes".
- Selected text leaves your computer only if you turn on Smart placement. It then goes either to
  the AI provider whose key you entered, or, with Pluck AI, to Pluck's server and Anthropic.
- An account is optional. It's only needed for Pluck AI and holds just your email address and
  your usage count.
- Pluck doesn't sell, share or analyse your data, and doesn't use analytics or ads.

## What Pluck stores, and where

Pluck stores the following in your browser's local extension storage (`chrome.storage.local`)
on your device:

- **Your notes**: the text, tables and chart screenshots you capture, the headings you add,
  and for each snippet the address and title of the page it came from and the time it was saved.
- **Your projects and settings**, including any AI provider API keys you enter.
- **Your Pluck sign-in**, if you use Pluck AI: your email and a sign-in token.

Your notes and API keys never reach the developer of Pluck. It stays until you delete it in Pluck or remove
the extension.

## When data leaves your device

Only when you turn on **Smart placement** in Pluck's settings. Each time you capture something,
Pluck then sends:

- the snippet you just selected (screenshots are replaced by the word "image"), and
- a short outline of the current note: its headings and the first part of each snippet.

Page addresses are not sent. Where it goes depends on the option you chose:

- **My own key:** straight from your browser to the provider you picked (Anthropic, OpenAI,
  Google Gemini, OpenRouter, or a server address you entered), along with your API key to
  authenticate. That provider's own terms and privacy policy apply.
- **Pluck AI:** to Pluck's server (hosted on Supabase), which passes it to Anthropic's API to
  choose a position and returns the answer. Pluck's server doesn't keep the snippet or the
  outline. Anthropic's handling of API data is covered by Anthropic's commercial terms and
  privacy policy.

With Smart placement off, which is the default, Pluck sends nothing anywhere.

## Pluck accounts and payments

You only need an account to use Pluck AI. You sign in with your email address and a one-time
code. Pluck's server (Supabase) stores:

- your email address,
- how many AI placements you've used (in total, and this month), and
- if you subscribe to Pluck Plus, your subscription's status, renewal date and the payment
  provider's customer and subscription IDs.

Payments are handled by **Dodo Payments**, which acts as the seller (merchant of record) and
processes your card and billing details under its own privacy policy. Pluck never sees or stores
card details. To cancel, change your card or see invoices, use "Manage billing" in Pluck's
settings.

To delete your account and its data, email the address below from the address you signed in with.

## Page access

Pluck installs with no access to any website. The first time you click Capture, Chrome asks
you whether Pluck may work on all websites, so that it can work on whatever you read. You can
withdraw this at any time in Chrome's extension settings. Pluck uses that access only to:

- read the text you select, after you turn on Capture for that tab or choose "Pluck to notes",
- take a screenshot of a chart or picture that is part of your selection, and
- start itself in tabs that were already open when Pluck was updated.

It doesn't read pages you don't capture from, and it doesn't track your browsing.

## Copying and exporting

When you use "Copy for Google Docs" or "Export .md", the note goes to your clipboard or to a file
on your computer. Where it goes from there is up to you.

## Children

Pluck is not directed at children under 13 and doesn't knowingly collect their data.

## Changes

If this policy changes, the new version will be posted at this address with a new date.

## Contact

Questions about privacy: guardian1265@gmail.com
