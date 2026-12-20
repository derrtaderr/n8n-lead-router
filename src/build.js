// Writes workflow.json: the n8n template, with route.js and the config inlined into the Route node.
// Run: node src/build.js   (edit src/config.example.js first, or edit the CONFIG block in the Route node after import)
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const routeSource = () => fs.readFileSync(path.join(__dirname, "route.js"), "utf8").replace(/module\.exports\s*=\s*\{\s*route\s*\};?\s*$/m, "");

function routeNodeCode(config) {
  return [
    "// CONFIG: edit your rules here (titles, size, thresholds, owners, HubSpot owner IDs, Slack URL).",
    `const CONFIG = ${JSON.stringify(config, null, 2)};`,
    "",
    routeSource().trim(),
    "",
    "const lead = $('Normalize').item.json;",
    "const found = ($json.results || []);",
    "const store = $getWorkflowStaticData('global');",
    "const reverse = Object.fromEntries(Object.entries(CONFIG.owner_ids || {}).filter(([, id]) => id).map(([e, id]) => [id, e]));",
    "const match = found.find((r) => (r.properties.email || '').toLowerCase() === (lead.email || '').toLowerCase()) || found[0];",
    "const ownerId = match && match.properties.hubspot_owner_id;",
    "const ctx = { ...(lead.ctx || {}), rr_index: store.rr || 0 };",
    "if (ownerId) ctx.existing_owner = reverse[ownerId] || `hubspot:${ownerId}`;",
    "const r = route(lead, CONFIG, ctx);",
    "store.rr = r.rr_next;",
    "const owner_id = r.owner && r.owner.startsWith('hubspot:') ? r.owner.slice(8) : (CONFIG.owner_ids || {})[r.owner] || null;",
    "return { json: { ...lead, ...r, owner_id, contact_id: match ? match.id : null, slack_webhook_url: CONFIG.slack_webhook_url, alert_bands: CONFIG.alert_bands } };",
  ].join("\n");
}

const NORMALIZE = `// Maps your form's field names to the router's. Change the right-hand names to match your form.
const b = $json.body || $json;
const pick = (...keys) => { for (const k of keys) if (b[k] !== undefined && b[k] !== '') return b[k]; return ''; };
const email = String(pick('email', 'work_email', 'Email')).trim().toLowerCase();
const employees = Number(pick('employees', 'company_size', 'numberofemployees'));
return { json: {
  email,
  first: pick('first', 'firstname', 'first_name'),
  last: pick('last', 'lastname', 'last_name'),
  title: pick('title', 'jobtitle', 'job_title'),
  company: pick('company', 'company_name'),
  company_domain: String(pick('company_domain', 'website', 'domain')).replace(/^https?:\\/\\//, '').replace(/^www\\./, '').split('/')[0].toLowerCase(),
  employees: Number.isFinite(employees) && employees > 0 ? employees : null,
  industry: pick('industry'),
  country: pick('country'),
  request: String(pick('request', 'form_type', 'interest')).toLowerCase(),
  pages: Number(pick('pages', 'page_views')) || 0,
  message: pick('message', 'comments', 'notes'),
} };`;

const ALERT = `// Only routes in alert_bands ping an owner; everything else stops here.
// Reads the routed leads from the Route node, because the HubSpot step replaces each item with HubSpot's reply.
const out = [];
for (const { json: l } of $('Route').all()) {
  if (!l.owner || !(l.alert_bands || ['qualified', 'review']).includes(l.band)) continue;
  const who = [l.first, l.last].filter(Boolean).join(' ') || l.email;
  const text = \`New \${l.band} lead for \${l.owner}: \${who}\${l.title ? ', ' + l.title : ''}\${l.company ? ' at ' + l.company : ''} (\${l.email}). Why: \${l.reasons.join('; ')}\`;
  out.push({ json: { text, url: l.slack_webhook_url } });
}
return out;`;

const UPSERT_BODY = `={{ JSON.stringify({ inputs: [{ idProperty: 'email', id: $json.email, properties: Object.fromEntries(Object.entries({ email: $json.email, firstname: $json.first, lastname: $json.last, jobtitle: $json.title, company: $json.company, lead_route: $json.band, lead_route_reasons: $json.reasons.join('; '), hubspot_owner_id: $json.owner_id }).filter(([, v]) => v !== null && v !== '')) }] }) }}`;

const SEARCH_BODY = `={{ JSON.stringify({ filterGroups: [{ filters: [{ propertyName: 'email', operator: 'EQ', value: $json.email || 'none@invalid' }] }], properties: ['email', 'hubspot_owner_id'], limit: 5 }) }}`;

const hubspot = { authentication: "predefinedCredentialType", nodeCredentialType: "hubspotAppToken", sendBody: true, specifyBody: "json" };

function workflow(config) {
  const nodes = [
    { name: "Form webhook", type: "n8n-nodes-base.webhook", typeVersion: 2, position: [0, 0], webhookId: "4f1d2c6e-8a3b-4e5f-9c7d-2b1a0e9f6d35", parameters: { httpMethod: "POST", path: "lead", responseMode: "onReceived" } },
    { name: "Normalize", type: "n8n-nodes-base.code", typeVersion: 2, position: [220, 0], parameters: { mode: "runOnceForEachItem", jsCode: NORMALIZE } },
    { name: "HubSpot: find contact", type: "n8n-nodes-base.httpRequest", typeVersion: 4.2, position: [440, 0], parameters: { method: "POST", url: "https://api.hubapi.com/crm/v3/objects/contacts/search", ...hubspot, jsonBody: SEARCH_BODY } },
    { name: "Route", type: "n8n-nodes-base.code", typeVersion: 2, position: [660, 0], parameters: { mode: "runOnceForEachItem", jsCode: routeNodeCode(config) } },
    { name: "HubSpot: upsert contact", type: "n8n-nodes-base.httpRequest", typeVersion: 4.2, position: [880, 0], onError: "continueRegularOutput", parameters: { method: "POST", url: "https://api.hubapi.com/crm/v3/objects/contacts/batch/upsert", ...hubspot, jsonBody: UPSERT_BODY, options: { response: { response: { neverError: false } } } } },
    { name: "Build alert", type: "n8n-nodes-base.code", typeVersion: 2, position: [1100, 0], parameters: { mode: "runOnceForAllItems", jsCode: ALERT } },
    { name: "Slack: alert owner", type: "n8n-nodes-base.httpRequest", typeVersion: 4.2, position: [1320, 0], parameters: { method: "POST", url: "={{ $json.url }}", sendBody: true, specifyBody: "json", jsonBody: "={{ JSON.stringify({ text: $json.text }) }}" } },
  ];
  const connections = {};
  for (let i = 0; i < nodes.length - 1; i++) connections[nodes[i].name] = { main: [[{ node: nodes[i + 1].name, type: "main", index: 0 }]] };
  return { name: "Inbound lead router", nodes, connections, settings: { executionOrder: "v1" }, pinData: {} };
}

if (require.main === module) {
  const config = require("./config.example.js");
  fs.writeFileSync(path.join(ROOT, "workflow.json"), JSON.stringify(workflow(config), null, 2) + "\n");
  console.log("wrote workflow.json");
}

module.exports = { routeNodeCode, workflow };
