const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const { route } = require("../src/route.js");
const { routeNodeCode } = require("../src/build.js");
const config = require("../src/config.example.js");
const leads = require("../sample/leads.json");

const wf = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "workflow.json"), "utf8"));
const ORDER = ["Form webhook", "Normalize", "HubSpot: find contact", "Route", "HubSpot: upsert contact", "Build alert", "Slack: alert owner"];
const node = (name) => wf.nodes.find((n) => n.name === name);

function runCode(name, { lead, found = [], store = {}, code }) {
  code = code || node(name).parameters.jsCode;
  const sandbox = {
    $: () => ({ item: { json: lead }, all: () => [].concat(lead).map((j) => ({ json: j })) }),
    $json: name === "Route" ? { results: found } : lead,
    $input: { item: { json: lead } },
    $getWorkflowStaticData: () => store,
  };
  return vm.runInNewContext(`(function(){${code}})()`, sandbox);
}

test("workflow has the seven nodes connected in order", () => {
  for (const n of ORDER) assert.ok(node(n), `missing node ${n}`);
  for (let i = 0; i < ORDER.length - 1; i++) {
    const next = wf.connections[ORDER[i]].main[0][0].node;
    assert.strictEqual(next, ORDER[i + 1], `${ORDER[i]} -> ${next}`);
  }
});

test("workflow holds no secrets", () => {
  const text = JSON.stringify(wf);
  assert.ok(!/pat-[a-z0-9]{2}-[0-9a-f-]{20,}/i.test(text), "HubSpot token");
  assert.ok(!/hooks\.slack\.com\/services\/T[A-Z0-9]+/.test(text), "Slack webhook");
});

test("the Route node gives the same answer as route() for every sample lead", () => {
  for (const lead of leads) {
    const store = { rr: (lead.ctx && lead.ctx.rr_index) || 0 };
    const found = lead.ctx && lead.ctx.existing_owner ? [{ id: "1", properties: { email: lead.email, hubspot_owner_id: "jo-id" } }] : [];
    const cfg = { ...config, inactive: lead.inactive || [], owner_ids: { ...config.owner_ids, "jo@yourco.com": "jo-id" } };
    const out = runCode("Route", { lead, found, store, code: routeNodeCode(cfg) }).json;
    const want = route(lead, cfg, lead.ctx || {});
    assert.strictEqual(out.band, want.band, lead.id);
    assert.strictEqual(out.owner, want.owner, lead.id);
  }
});

test("the Route node in workflow.json is built from route.js and the example config", () => {
  assert.strictEqual(node("Route").parameters.jsCode, routeNodeCode(config));
});

test("round robin advances between runs through static data", () => {
  const lead = leads.find((l) => l.id === "L01");
  const store = {};
  const a = runCode("Route", { lead, store }).json.owner;
  const b = runCode("Route", { lead, store }).json.owner;
  assert.notStrictEqual(a, b);
});

test("Build alert runs once over all items and reads the routed leads from the Route node", () => {
  const b = node("Build alert");
  assert.strictEqual(b.parameters.mode, "runOnceForAllItems");
  assert.ok(b.parameters.jsCode.includes("$('Route').all()"));
});

test("Build alert drops routes that do not ping an owner", () => {
  assert.strictEqual(runCode("Build alert", { lead: { band: "nurture", owner: null, reasons: [] } }).length, 0);
  const out = runCode("Build alert", { lead: { band: "qualified", owner: "alex@yourco.com", reasons: ["fit 50, intent 45"], email: "m@b.io", company: "B", title: "RevOps" } });
  assert.strictEqual(out.length, 1);
  assert.ok(out[0].json.text.includes("alex@yourco.com"));
});

test("the webhook node has a fixed webhookId so n8n serves the clean /webhook/lead path", () => {
  const w = node("Form webhook");
  assert.match(w.webhookId || "", /^[0-9a-f-]{36}$/);
  assert.strictEqual(w.parameters.path, "lead");
});

test("fix: a failed HubSpot write does not stop the alert", () => {
  assert.strictEqual(node("HubSpot: upsert contact").onError, "continueRegularOutput");
});
