// Routes one inbound lead: scores fit and intent apart, picks a band, assigns an owner, and says why.
// Rules: fit and intent are never added; unknown is null, never zero; first match wins for bands and owners.

const lower = (s) => String(s || "").toLowerCase().trim();
const domainOf = (email) => lower(email).split("@")[1] || "";
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Whole words only, so "intern" never matches "International" and "cro" never matches "Microbiologist".
const has = (s, list) => list.some((w) => new RegExp(`\\b${esc(lower(w))}\\b`).test(lower(s)));

function scoreFit(lead, c) {
  const title = lower(lead.title);
  const role = title ? (has(title, c.buyer_titles) ? 20 : 0) : null;

  const emp = Number.isFinite(lead.employees) ? lead.employees : null;
  const ind = lower(lead.industry);
  let company = null;
  if (emp !== null || ind) {
    company = 0;
    if (emp !== null && emp >= c.size_band.min && emp <= c.size_band.max) company += 10;
    if (ind && has(ind, c.industries)) company += 10;
  }

  const dom = domainOf(lead.email);
  const identity = dom && !c.free_domains.includes(dom) ? 10 : null;

  const parts = [role, company, identity];
  return { role, company, identity, nulls: parts.filter((p) => p === null).length, total: parts.reduce((a, p) => a + (p || 0), 0) };
}

function scoreIntent(lead, c) {
  const request = c.request_points[lower(lead.request)] ?? 0;
  const pages = Number(lead.pages) || 0;
  let depth = 0;
  for (const [min, pts] of c.depth_points) if (pages >= min) depth = pts;
  const hits = c.stated_keywords.filter((k) => lower(lead.message).includes(lower(k))).length;
  const stated = hits >= 2 ? 20 : hits === 1 ? 10 : 0;
  return { request, depth, stated, total: request + depth + stated };
}

function band(lead, fit, intent, c, ctx, reasons) {
  const t = c.thresholds;
  if (has(lead.title, c.exclude_titles) || c.no_fit_requests.includes(lower(lead.request))) {
    reasons.push("student, recruiter or vendor: send what they asked for, no sales");
    return "no_fit";
  }
  const dom = domainOf(lead.email), cdom = lower(lead.company_domain);
  if (!dom) { reasons.push("no email: cannot write to HubSpot, a person should follow up"); return "review"; }
  const highIntent = intent.total >= t.intent_monitor;
  if (fit.nulls >= 2 && highIntent) reasons.push(`identity not verified (${fit.nulls} fit signals unknown)`);
  if (dom && cdom && !c.free_domains.includes(dom) && dom !== cdom) reasons.push(`conflicting company: email ${dom}, company ${cdom}`);
  if (ctx.duplicate === "unclear") reasons.push("unclear duplicate in the CRM");
  const edges = [["fit", fit.total, t.fit_qualified], ["fit", fit.total, t.fit_low], ["intent", intent.total, t.intent_qualified], ["intent", intent.total, t.intent_monitor]];
  for (const [name, v, e] of edges) if (Math.abs(v - e) < c.edge_margin) { reasons.push(`${name} ${v} is within ${c.edge_margin} of the ${e} line`); break; }
  if (reasons.length) return "review";
  if (fit.nulls >= 2) { reasons.push(`not enough known to judge (${fit.nulls} fit signals unknown) and low intent (${intent.total})`); return "nurture"; }

  if (fit.total >= t.fit_qualified && intent.total >= t.intent_qualified) { reasons.push(`fit ${fit.total}, intent ${intent.total}`); return "qualified"; }
  if (fit.total >= t.fit_low && intent.total < t.intent_qualified) { reasons.push(`fits (${fit.total}) but low intent (${intent.total})`); return "nurture"; }
  if (fit.total < t.fit_low && fit.nulls > 0) {
    if (highIntent) { reasons.push(`fit unclear (${fit.nulls} signal unknown) with high intent (${intent.total})`); return "review"; }
    reasons.push(`fit unclear (${fit.nulls} signal unknown), low intent (${intent.total})`); return "nurture";
  }
  if (fit.total < t.fit_low && intent.total >= t.intent_monitor) { reasons.push(`high intent (${intent.total}) but known low fit (${fit.total})`); return "monitor"; }
  if (fit.total < t.fit_low) { reasons.push(`known low fit (${fit.total})`); return "no_fit"; }
  reasons.push(`fit ${fit.total} with intent ${intent.total} matched no band`);
  return "review";
}

function assign(lead, c, ctx, reasons) {
  const active = (o) => o && !c.inactive.includes(o);
  if (active(ctx.existing_owner)) { reasons.push("existing owner in the CRM"); return { owner: ctx.existing_owner }; }
  const dom = lower(lead.company_domain) || domainOf(lead.email);
  if (active(c.named_accounts[dom])) { reasons.push("named account"); return { owner: c.named_accounts[dom] }; }
  for (const tr of c.territories) {
    const hit = tr.field === "employees_over" ? Number(lead.employees) > tr.values[0] : tr.values.includes(lead[tr.field]);
    if (hit && active(tr.owner)) { reasons.push(`territory: ${tr.field}`); return { owner: tr.owner }; }
  }
  const rr = c.round_robin, start = Number(ctx.rr_index) || 0;
  for (let i = 0; i < rr.length; i++) {
    const k = (start + i) % rr.length;
    if (active(rr[k])) { reasons.push("round robin"); return { owner: rr[k], rr_next: (k + 1) % rr.length }; }
  }
  reasons.push("no rule matched an active owner: fallback");
  return { owner: c.fallback };
}

function route(lead = {}, config, ctx = {}) {
  const c = { inactive: [], named_accounts: {}, territories: [], round_robin: [], no_fit_requests: [], ...config };
  const fit = scoreFit(lead, c), intent = scoreIntent(lead, c), reasons = [];
  const b = band(lead, fit, intent, c, ctx, reasons);
  let owner = null, rr_next = Number(ctx.rr_index) || 0;
  if (b === "qualified") ({ owner, rr_next = rr_next } = assign(lead, c, ctx, reasons));
  if (b === "review") owner = ctx.existing_owner && !c.inactive.includes(ctx.existing_owner) ? ctx.existing_owner : c.fallback;
  return { fit, intent, band: b, owner, reasons, rr_next };
}

module.exports = { route };
