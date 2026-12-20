// Edit this to match your team. Every rule the router uses lives here.
module.exports = {
  // Fit: who they are (0 to 50)
  buyer_titles: ["revops", "revenue operations", "sales ops", "sales operations", "marketing ops", "marketing operations",
    "head of growth", "vp sales", "vp marketing", "cro", "chief revenue", "head of sales", "head of marketing", "gtm"],
  exclude_titles: ["student", "intern", "recruiter", "talent", "account executive at", "sales rep at"],
  size_band: { min: 50, max: 2000 },          // employees
  industries: ["software", "saas", "fintech", "healthtech", "marketplace"],
  free_domains: ["gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "icloud.com", "proton.me", "aol.com"],

  // Intent: what they did (0 to 50)
  request_points: { demo: 15, pricing: 12, contact: 10, trial: 10, guide: 4, newsletter: 2, job: 0, partnership: 0 },
  depth_points: [[1, 2], [3, 6], [6, 10], [10, 15]],   // [pages at least, points]
  stated_keywords: ["this quarter", "budget", "replace", "migrate", "evaluate", "rollout", "team of", "asap", "urgent"],
  no_fit_requests: ["job", "partnership"],              // they get what they asked for, never sales

  // Bands, checked in order: review, qualified, nurture, monitor, no fit
  thresholds: { fit_qualified: 30, intent_qualified: 25, fit_low: 15, intent_monitor: 25 },
  edge_margin: 5,

  // Assignment, first match wins
  named_accounts: { "northwind.io": "dana@yourco.com" },
  territories: [
    { field: "country", values: ["United Kingdom", "Germany", "France", "Netherlands"], owner: "emea@yourco.com" },
    { field: "employees_over", values: [1000], owner: "enterprise@yourco.com" },
  ],
  round_robin: ["alex@yourco.com", "sam@yourco.com", "jo@yourco.com"],
  fallback: "lead-desk@yourco.com",
  inactive: [],                                          // owners who left or are out; skipped

  // Where the routed lead goes
  owner_ids: { "dana@yourco.com": "", "emea@yourco.com": "", "enterprise@yourco.com": "", "alex@yourco.com": "",
    "sam@yourco.com": "", "jo@yourco.com": "", "lead-desk@yourco.com": "" },   // HubSpot owner IDs (Settings > Users)
  slack_webhook_url: "PASTE_YOUR_SLACK_INCOMING_WEBHOOK_URL",
  alert_bands: ["qualified", "review"],                  // which routes ping the owner in Slack
};
