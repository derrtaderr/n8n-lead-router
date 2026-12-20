const test = require("node:test");
const assert = require("node:assert");
const { route } = require("../src/route.js");
const base = require("../src/config.example.js");
const leads = require("../sample/leads.json");

const cfg = (lead) => ({ ...base, inactive: lead.inactive || [] });

test("every sample lead routes to its expected band and owner", () => {
  for (const lead of leads) {
    const r = route(lead, cfg(lead), lead.ctx || {});
    assert.strictEqual(r.band, lead.expect.band, `${lead.id} band (reasons: ${r.reasons.join("; ")})`);
    assert.strictEqual(r.owner, lead.expect.owner, `${lead.id} owner`);
  }
});

test("free email with no company goes to review, never no_fit", () => {
  const r = route({ email: "x@gmail.com", request: "demo", pages: 9 }, base, {});
  assert.strictEqual(r.band, "review");
  assert.ok(r.fit.nulls >= 2);
});

test("students, recruiters and vendors are no_fit", () => {
  for (const id of ["L12", "L13", "L14"]) {
    const lead = leads.find((l) => l.id === id);
    assert.strictEqual(route(lead, base, {}).band, "no_fit", id);
  }
});

test("inactive owners are skipped down to the fallback", () => {
  const lead = leads.find((l) => l.id === "L19");
  assert.strictEqual(route(lead, cfg(lead), lead.ctx).owner, base.fallback);
});

test("a company that names another domain than the email goes to review with the reason", () => {
  const lead = leads.find((l) => l.id === "L15");
  const r = route(lead, base, {});
  assert.strictEqual(r.band, "review");
  assert.ok(r.reasons.some((x) => x.includes("conflicting company")));
});

test("missing fields never crash and score null", () => {
  const r = route({}, base, {});
  assert.strictEqual(r.band, "review");
  assert.strictEqual(r.fit.role, null);
});

test("fit and intent are never added into one number", () => {
  const r = route(leads[0], base, leads[0].ctx);
  assert.deepStrictEqual(Object.keys(r).sort(), ["band", "fit", "intent", "owner", "reasons", "rr_next"].sort());
});

test("fix: words match whole, so International is not intern and Microbiologist is not cro", () => {
  const lead = { email: "v@acme-saas.com", title: "VP Sales, International", company_domain: "acme-saas.com", employees: 300, industry: "SaaS", request: "demo", pages: 12, message: "budget this quarter" };
  assert.notStrictEqual(route(lead, base, {}).band, "no_fit");
  assert.strictEqual(route({ ...lead, title: "Microbiologist" }, base, {}).fit.role, 0);
});

test("fix: a review lead keeps the contact's existing owner", () => {
  const r = route({ email: "x@gmail.com", request: "demo", pages: 9 }, base, { existing_owner: "dana@yourco.com" });
  assert.strictEqual(r.band, "review");
  assert.strictEqual(r.owner, "dana@yourco.com");
});

test("fix: an email-only, low-intent signup is nurture, not review", () => {
  assert.strictEqual(route({ email: "a@acme.com", request: "newsletter" }, base, {}).band, "nurture");
});

test("fix: no email goes to review with the reason", () => {
  const r = route({ first: "A", request: "demo", pages: 9 }, base, {});
  assert.strictEqual(r.band, "review");
  assert.ok(r.reasons.some((x) => x.includes("no email")));
});

test("fix: low fit with an unknown signal is never called known low fit", () => {
  const r = route({ email: "e@acme.com", title: "Engineer", request: "pricing", pages: 12, message: "budget asap" }, base, {});
  assert.notStrictEqual(r.band, "monitor");
  assert.notStrictEqual(r.band, "no_fit");
});
