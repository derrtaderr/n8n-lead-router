# Inbound lead router for n8n

A free n8n template that routes every form fill to the right owner in HubSpot and posts to your Slack channel naming that owner, with the reason it was routed that way.

It keeps who the lead is apart from what they did, sends the leads it cannot judge to a person instead of guessing, and always has a named owner at the end, even when every rule misses.

## What it does

```
form fill → clean the fields → find the contact in HubSpot → score fit and intent → pick a route → assign an owner
          → create or update the HubSpot contact (owner, route, reasons) → Slack message to the owner
```

Every lead lands in one of five routes:

| Route | When | What happens |
|---|---|---|
| Qualified | Fits your buyer and shows real intent | A named owner, set as the HubSpot owner once you add owner IDs, and a Slack alert |
| Review | High intent but two or more unknowns about who they are, a company that does not match the email, no email at all, or a score within 5 points of a line | Keeps the contact's existing owner, or goes to your fallback owner, with the reasons in the alert |
| Nurture | Fits your buyer with low intent so far, or too little known to judge and low intent (an email-only newsletter signup) | Written to HubSpot, no sales alert |
| Monitor | High intent, known poor fit (scrapers, tiny companies) | Written to HubSpot, watched, never sold to |
| No fit | Students, recruiters, vendors, partnership asks | Written to HubSpot, no sales alert |

## The rules, in plain words

- **Two scores, never added together.** Fit (0 to 50) is who they are: role, company size and industry, a real work email. Intent (0 to 50) is what they did: what they asked for, how many pages they read, and the words they used ("budget", "this quarter", "replace").
- **Unknown stays unknown.** A Gmail address with no company scores as "we don't know". Two unknowns plus real intent send the lead to a person; a lead is only called a poor fit when nothing about it is unknown.
- **Words match whole.** "Intern" never matches "International".
- **First match wins** for the route and for the owner: the existing HubSpot owner, then your named accounts, then territories, then round robin, then one named fallback owner. Owners you mark inactive are skipped.

## Proof it works

- 20 sample leads with an answer key (`sample/leads.json`) cover every route and every owner rule. All 20 route as expected.
- 21 tests, including one that runs the exact code inside the n8n Route node against the same leads.
- Three leads posted to the live webhook in n8n 2.50, against a HubSpot developer test portal: all three contacts were created with the right route and reasons, the two alerts that should fire (qualified and review) were posted, and none for the recruiter. Details: `docs/smoke-test-2026-12-20.md`.

## Set it up

1. In HubSpot, create two contact properties (single-line text): `lead_route` and `lead_route_reasons`.
2. In HubSpot, create a private app with contacts read and write, and copy its token.
3. In n8n, import `workflow.json`. Add a **HubSpot App Token** credential and select it on both HubSpot nodes.
4. Open the **Route** node and edit the `CONFIG` block at the top: your buyer titles, size band, industries, thresholds, named accounts, territories, round-robin owners, fallback owner, each owner's HubSpot owner ID, and your Slack incoming webhook URL.
   - Owner IDs ship empty. Until you fill them in, leads are routed and announced but no HubSpot owner is set.
   - Leave the Slack placeholder in and the Slack step fails on the first qualified or review lead.
   - Your form's request values must equal the keys in `request_points` (demo, pricing, contact, trial, guide, newsletter, job, partnership), or that lead scores 0 on request.
5. If your form uses other field names, change the right-hand names in the **Normalize** node.
6. Point your form at the webhook URL (`/webhook/lead`) and publish the workflow.

Round robin keeps its place between runs in the workflow's static data. Static data is not saved on manual test runs in the editor, so round robin only advances on real webhook runs, and two leads arriving at the same moment can get the same owner.

The webhook has no authentication by default. Add header auth on the **Form webhook** node, or anyone who finds the URL can post leads into your HubSpot and Slack.

## Change the rules

Edit `src/config.example.js` and run `node src/build.js` to regenerate `workflow.json`, then `node --test test/*.test.js`. The routing logic lives in `src/route.js` and is the same code the Route node runs.

## What it does not do yet

- It does not enrich leads. Fields come from your form; anything missing scores as unknown.
- It does not detect near-duplicates at the same company. An exact email match sets the existing owner.
- One Slack webhook posts to one channel; the message names the owner by email.

MIT license.
