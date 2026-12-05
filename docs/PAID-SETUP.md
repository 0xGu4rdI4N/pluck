# Turning on Pluck AI and Pluck Plus

Pluck 0.3 works without any of this. Smart placement with the user's own key (Anthropic, OpenAI,
Gemini, OpenRouter or a local model) needs no server. **Pluck AI** (50 free placements, then
**$3/month or $24/year**) needs three accounts that only you can open. They hold your money and
your keys, so plan on about an hour.

| Service | What it does for Pluck | Cost to you |
|---|---|---|
| **Supabase** | Sign-in by email code, the accounts table, and the three server functions in `supabase/functions` | Free tier is enough to start |
| **Anthropic** | The AI behind Pluck AI (Claude Haiku 5.5, about $0.0003 per placement) | Pay as you go; add $10 of credit |
| **Dodo Payments** | Sells Pluck Plus for you (merchant of record: handles card payments, tax/VAT, invoices, refunds) and pays you out | A percentage per sale, no monthly fee. Check their pricing page |
| **Resend** (or any SMTP) | Sends the sign-in code emails. Supabase's built-in mailer allows only 2 emails an hour | Free tier: 3,000 emails/month |

Everything below happens in a terminal in the `insight` folder, plus the websites above.

---

## 1. Supabase project

1. Sign up at **supabase.com** and create a **New project**. Name it `pluck`, pick the region
   closest to your users, and save the database password in your password manager.
2. In **Project Settings → API**, copy the **Project URL** (`https://xxxx.supabase.co`) and the
   **anon / publishable key**. Both are public by design, because they ship inside the extension.
3. Connect this folder to it and create the tables:
   ```bash
   npx supabase login
   ```
   ```bash
   npx supabase link --project-ref xxxx
   ```
   ```bash
   npx supabase db push
   ```
   (`xxxx` is the part of your Project URL before `.supabase.co`.)

## 2. Sign-in emails

1. **Resend:** sign up at resend.com, add and verify a domain you own (or use their test
   domain while trying it), and create an SMTP key.
2. **Supabase → Authentication → Emails → SMTP settings:** turn on custom SMTP. Use host
   `smtp.resend.com`, port `465`, user `resend`, password `<your Resend key>`, and a sender
   such as `Pluck <signin@yourdomain.com>`.
3. **Authentication → Emails → Templates:** for both **Magic link** and **Confirm signup**,
   set the subject to `Your Pluck sign-in code` and paste in the body from
   `supabase/templates/sign-in-code.html`. It shows `{{ .Token }}`, the 6-digit code people type
   into Pluck.
4. **Authentication → Rate limits:** raise "emails sent per hour" from the default to something
   like 100.

## 3. Anthropic key for Pluck AI

At **platform.claude.com**, create an organisation for Pluck, add billing and some credit, and
create an API key. A dedicated key keeps Pluck's usage separate. Set a monthly spend limit there
as a safety net.

## 4. Dodo Payments

1. Sign up at **dodopayments.com** and complete the business verification. Payouts need it;
   test mode works before it's done.
2. In **test mode**, create two **subscription** products:
   - **Pluck Plus – Monthly**: $3.00, billed every 1 month.
   - **Pluck Plus – Yearly**: $24.00, billed every 1 year.
   Dodo's docs warn that if the subscription period equals the billing frequency, the
   subscription ends after one charge. Set a long subscription period (e.g. 10 years) with
   the monthly or yearly billing frequency. Copy both **product IDs** (`pdt_…`).
3. **Developer → API Keys:** create a key (`dodo_test_…` in test mode).
4. **Developer → Webhooks:** add an endpoint
   `https://xxxx.supabase.co/functions/v1/dodo-webhook`, subscribe it to all
   `subscription.*` events, and copy the **signing secret** (`whsec_…`).
5. If Dodo's settings have a customer-portal option, make sure it's on. Pluck's
   "Manage billing" button opens that portal so customers can cancel or change cards.

## 5. Server settings and functions

1. Copy the template and fill it in:
   ```bash
   cp supabase/functions/.env.example supabase/functions/.env
   ```
   Add the Anthropic key, `DODO_API_KEY`, `DODO_WEBHOOK_SECRET`, the two product IDs, and
   `CHECKOUT_RETURN_URL` (where people land after paying, e.g. the GitHub page or a thank-you
   page). Keep `DODO_MODE=test` for now. The `.env` file is ignored by git; never commit it.
2. Upload the settings and deploy:
   ```bash
   npx supabase secrets set --env-file supabase/functions/.env
   ```
   ```bash
   npx supabase functions deploy
   ```
   `supabase/config.jsonc` already tells Supabase that `dodo-webhook` takes calls without a
   Pluck login; it checks Dodo's signature instead.

## 6. Build the extension with Pluck AI

1. Create the extension settings file:
   ```bash
   cp .env.example .env
   ```
   Set `WXT_PLUCK_API_URL` to your Project URL and `WXT_PLUCK_ANON_KEY` to the anon key.
2. Build:
   ```bash
   npm run zip
   ```
   Builds made without these two values show Pluck AI as "coming soon", which is what the store
   gets until you're ready.

## 7. Try the whole thing in test mode

1. Load `.output/chrome-mv3` at `chrome://extensions` (Developer mode → Load unpacked).
2. Open settings → **Pluck AI**, then sign in with your email and the code. It should show
   "50 of 50 free placements left". Capture something and check that the count goes down.
3. Click **Upgrade · $3/month** and pay with Dodo's test card (listed in their docs under
   Testing). Back in Pluck, the badge should switch to **PLUS** within a few seconds.
4. Click **Manage billing**, cancel, and check that Pluck says "Plus until <date>".

## 8. Go live

1. In Dodo's **live mode**, create the same two products, a live API key, and the same
   webhook endpoint. Live mode has its own secret.
2. Update `supabase/functions/.env`: set `DODO_MODE=live`, then add the live API key, the live
   webhook secret and the live product IDs. Then run `npx supabase secrets set --env-file supabase/functions/.env` again.
   No redeploy is needed.
3. Raise the version in `package.json`, then run `npm run zip` and submit to the Chrome Web Store.
   On the Privacy tab, use the updated data answers in `store/LISTING.md`.

## Knobs

These live in `supabase/functions/.env`; re-run `secrets set` after changing them.

- `FREE_PLACEMENTS` (default 50): the free allowance per account, counted once and never reset.
- `MONTHLY_PLACEMENTS` (default 3000): the Plus fair-use cap per calendar month.
- `PLACEMENT_MODEL` (default `claude-haiku-5-5`): the model behind Pluck AI.

## Where to look when something's off

- **Supabase → Edge Functions → Logs:** errors from `place`, `account` and `dodo-webhook`.
- **Supabase → Table editor → accounts:** each user's plan, status and usage. You can fix a
  row by hand, e.g. give a friend Plus by setting `sub_status` to `active`.
- **Dodo → Developer → Webhooks:** delivery attempts and responses. Failed ones retry
  automatically, and you can resend them.
- To delete a user who asks (see the privacy policy), delete them under **Authentication → Users**.
  Their `accounts` row is removed with them.
