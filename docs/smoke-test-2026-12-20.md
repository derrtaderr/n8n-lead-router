# Smoke test, 2026-12-20

n8n 2.50.16 installed locally (`npm install n8n@2.50.16`), a HubSpot developer test portal, a local HTTP catcher standing in for Slack.

## Run

The workflow was imported and published as shipped, and three sample form bodies were posted to the live webhook (`POST /webhook/lead`), each answered 200 and each run finished with status success. Every node ran: webhook, Normalize, HubSpot search, Route, HubSpot batch upsert, Build alert, the Slack HTTP call.

| Lead | Route | HubSpot contact | Slack |
|---|---|---|---|
| Head of RevOps, 220 employees, SaaS, demo, 7 pages, "replace... this quarter" | qualified (fit 50, intent 45), round robin owner | created, `lead_route` = qualified, reasons written | alert posted |
| Gmail address, no title or company, demo, 9 pages | review (3 fit signals unknown), fallback owner | created, `lead_route` = review | alert posted |
| Technical recruiter asking about jobs | no fit | created, `lead_route` = no_fit | no alert |

The three test contacts were deleted afterwards.

## What broke and was fixed

1. **The webhook registered under a long generated path** (`<workflow id>/form%20webhook/lead`) because the template's webhook node had no `webhookId`. Fixed: a fixed `webhookId`, with a test.
2. **The alert node failed in n8n** ("A 'json' property isn't an object"): it ran once per item but returned a list. Fixed: it runs once over all items.
3. **The alert read the wrong data:** after the HubSpot upsert, each item holds HubSpot's reply in place of the lead. Fixed: the alert reads the routed leads from the Route node, with a test.
4. **The local webhook first answered 404.** The test server had been started on port 5679, which is n8n's internal task runner port, so requests to 127.0.0.1:5679 reached the runner. On n8n's default port (5678) the webhook answered on the first try. This was a test setup error; the template was not changed for it.
