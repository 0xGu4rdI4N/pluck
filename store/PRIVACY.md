# Pluck privacy policy

_Last updated: 5 December 2026_

Pluck is a Chrome extension that saves text, tables and charts you select on web pages into
notes you keep in Chrome's side panel. This policy explains what data Pluck handles and where
it goes.

## The short version

- Your notes stay in your browser. Pluck has no servers and no accounts.
- Pluck reads a page only when you turn on Capture for that tab or choose "Pluck to notes".
- Selected text leaves your computer only if you turn on Smart placement, and then it goes only
  to Anthropic, using your own API key.
- Pluck doesn't sell, share or analyse your data, and doesn't use analytics or ads.

## What Pluck stores, and where

Pluck stores the following in your browser's local extension storage (`chrome.storage.local`)
on your device:

- **Your notes**: the text, tables and chart screenshots you capture, the headings you add,
  and for each snippet the address and title of the page it came from and the time it was saved.
- **Your projects and settings**, including your Anthropic API key if you enter one.

This data never reaches the developer of Pluck. It stays until you delete it in Pluck or remove
the extension.

## When data leaves your device

Only when you turn on **Smart placement** in Pluck's settings and enter your own Anthropic API
key. Then, each time you capture something, Pluck sends to Anthropic's API
(`api.anthropic.com`):

- the snippet you just selected (screenshots are replaced by the words "image"), and
- a short outline of the current note: its headings and the first part of each snippet.

Page addresses are not sent. Your API key is sent to Anthropic only to authenticate these
requests. Anthropic's handling of that data is covered by Anthropic's own terms and privacy
policy. With Smart placement off, which is the default, Pluck sends nothing anywhere.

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
