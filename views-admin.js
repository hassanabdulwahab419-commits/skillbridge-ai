// Administrator views (PRD 6.4): analytics, users, jobs, disputes, transactions, payouts, AI, reports, audit.
const pct = (x) => (x == null ? "—" : Math.round(x * 100) + "%");
const ADMIN = { roles: ["admin"] };

async function adminOverview() {
  const a = (await api("/admin/analytics", { auth: true })).analytics;
  const attention = [];
  if (a.jobs_awaiting_review) attention.push(h("li", {}, link("#/admin-jobs", `${a.jobs_awaiting_review} job(s)`), " waiting for approval"));
  if (a.open_disputes) attention.push(h("li", {}, link("#/disputes", `${a.open_disputes} dispute(s)`), " open"));
  if (a.pending_payouts.count) attention.push(h("li", {}, link("#/payouts", `${a.pending_payouts.count} withdrawal(s)`), ` to pay (${money(a.pending_payouts.amount)})`));
  return h("div", {}, title("Platform overview", "The numbers that matter most: funded jobs completed, not sign-ups."),
    h("div", { class: "grid grid-4 mb" }, stat(a.completed_projects, "Completed projects"), stat(a.funded_jobs, "Funded jobs"), stat(money(a.platform_revenue), "Platform revenue"), stat(money(a.gross_volume), "Gross volume")),
    h("div", { class: "grid grid-4 mb" }, stat(a.registered_workers, "Registered workers"), stat(a.verified_workers, "Verified workers"), stat(a.active_customers, "Active customers"), stat(a.repeat_customers, "Repeat customers")),
    h("div", { class: "grid grid-4 mb" }, stat(pct(a.completion_rate), "Completion rate"), stat(pct(a.dispute_rate), "Dispute rate"), stat(a.average_hours_to_match == null ? "—" : a.average_hours_to_match + " h", "Avg time to match"), stat(a.customer_satisfaction == null ? "—" : a.customer_satisfaction + " / 5", `Satisfaction (${a.reviews} reviews)`)),
    card(h("h3", {}, "Needs attention"), attention.length ? h("ul", {}, attention) : empty("Nothing waiting.")),
    h("h3", { class: "mt" }, "Jobs by status"), table(["Status", "Jobs"], Object.entries(a.jobs_by_status).map(([k, v]) => [pill(k), v])),
    h("h3", { class: "mt" }, "Popular departments"), table(["Department", "Jobs"], a.popular_departments.map((d) => [d.name, d.jobs])),
    h("p", { class: "muted small mt" }, `Active workers in the last 30 days: ${a.active_workers_30d}. Refunds issued: ${a.refund_count}.`));
}

route("/users", ADMIN, async ({ query }) => {
  const d = await api("/admin/users?" + new URLSearchParams({ ...query, per_page: 25 }), { auth: true });
  const form = h("form", { class: "toolbar", onsubmit: (e) => { e.preventDefault(); go("/users", formValues(form)); } },
    field({ label: "Search", name: "q", value: query.q || "", placeholder: "name or email" }),
    field({ label: "Role", name: "role", type: "select", value: query.role || "", options: opts(["worker", "customer", "admin"], "All") }),
    field({ label: "Status", name: "status", type: "select", value: query.status || "", options: opts(["active", "suspended", "deleted"], "All") }),
    h("div", { class: "field" }, h("button", { class: "btn btn-primary btn-block", type: "submit" }, "Filter")));
  return h("div", {}, title("Users", `${d.total} accounts`), form, table(["Name", "Email", "Role", "Status", "Verified", "Joined", ""], d.users.map((u) => [
    u.full_name, u.email, label(u.role), pill(u.status), u.email_verified ? "✓" : "—", when(u.created_at),
    h("div", { class: "row" },
      u.role === "worker" && u.status === "active" ? h("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: async () => { if (await act(() => api(`/admin/workers/${u.id}/verify`, { method: "POST", auth: true, body: { verified: !u.worker_verified } }), "Updated.")) render(); } }, u.worker_verified ? "Remove badge" : "Verify worker") : null,
      u.status === "active" && u.role !== "admin" ? h("button", { class: "btn btn-danger btn-sm", type: "button", onclick: async () => { if (confirm(`Suspend ${u.full_name}?`) && await act(() => api(`/admin/users/${u.id}`, { method: "PATCH", auth: true, body: { status: "suspended" } }), "Suspended.")) render(); } }, "Suspend") : null,
      u.status === "suspended" ? h("button", { class: "btn btn-ok btn-sm", type: "button", onclick: async () => { if (await act(() => api(`/admin/users/${u.id}`, { method: "PATCH", auth: true, body: { status: "active" } }), "Reactivated.")) render(); } }, "Reactivate") : null)])),
    pager(d, (p) => go("/users", { ...query, page: p })));
});

route("/admin-jobs", ADMIN, async ({ query }) => {
  const d = await api("/admin/jobs" + (query.status ? "?status=" + encodeURIComponent(query.status) : ""), { auth: true });
  const filter = h("div", { class: "row mb" }, ["", "pending_review", "open", "in_progress", "draft", "completed", "cancelled"].map((s) => h("button", { class: "btn btn-sm " + ((query.status || "") === s ? "btn-primary" : "btn-ghost"), type: "button", onclick: () => go("/admin-jobs", { status: s }) }, s ? label(s) : "All")));
  const create = onSubmit(h("form", { class: "card mt" }, h("h3", {}, "Create an AI-assisted opportunity for a customer"),
    h("p", { class: "muted small" }, "It stays hidden until the customer funds it and you approve it (PRD 7.3). Find the customer's ID on the Users page."),
    h("div", { class: "toolbar" }, field({ label: "Customer ID", name: "customer_id", type: "number", min: 1 }), field({ label: "Title", name: "title" }),
      field({ label: "Department slug", name: "department", placeholder: "programming" }), field({ label: "Level", name: "experience_level", type: "select", options: opts(LEVELS) }),
      field({ label: "Budget", name: "budget_amount", type: "number", min: 1, step: "0.01" })),
    field({ label: "Description", name: "description", type: "textarea", rows: 4 }), field({ label: "Deliverables (one per line)", name: "deliverables", type: "textarea", rows: 3 }),
    h("button", { class: "btn btn-ghost", type: "submit" }, "Create opportunity")),
    async (v) => { await api("/admin/jobs", { method: "POST", auth: true, body: { ...v, customer_id: Number(v.customer_id), deliverables: v.deliverables.split("\n").map((x) => x.trim()).filter(Boolean), skills: [] } }); toast("Created. The customer was notified to fund it."); render(); });
  return h("div", {}, title("Job moderation"), filter, table(["Job", "Department", "Customer", "Budget", "Status", "Funding", "Source", ""], d.jobs.map((j) => [
    link("#/job/" + j.id, j.title), j.department.name, j.customer.name, money(j.budget_amount), pill(j.status), pill(j.funding_status), label(j.source),
    h("div", { class: "row" },
      j.status === "pending_review" ? h("button", { class: "btn btn-ok btn-sm", type: "button", onclick: async () => { const r = await act(() => api(`/admin/jobs/${j.id}/approve`, { method: "POST", auth: true }), "Approved."); if (r) render(); } }, "Approve") : null,
      !["completed", "cancelled", "in_progress"].includes(j.status) ? h("button", { class: "btn btn-danger btn-sm", type: "button", onclick: async () => { if (confirm("Close this job and refund any funding?") && await act(() => api(`/admin/jobs/${j.id}/close`, { method: "POST", auth: true }), "Closed.")) render(); } }, "Close") : null)])), create);
});

route("/disputes", ADMIN, async () => {
  const d = await api("/admin/disputes", { auth: true });
  return h("div", {}, title("Disputes", "Review both sides, then release payment to the worker or refund the customer."), d.disputes.length ? h("div", { class: "list" }, d.disputes.map((x) => {
    const open = ["open", "under_review"].includes(x.status);
    const box = card(h("div", { class: "row-between" }, h("h3", { class: "item-title" }, link("#/project/" + x.assignment_id, x.job_title)), pill(x.status)),
      h("p", { class: "muted small" }, `Worker: ${x.worker_name} · Customer: ${x.customer_name} · Amount ${money(x.agreed_amount)} · opened by ${x.opened_by_name}, ${when(x.created_at)}`), h("p", {}, x.reason),
      x.resolution ? h("p", { class: "note" }, x.resolution) : null);
    if (open) box.append(onSubmit(h("form", {}, field({ label: "Decision", name: "decision", type: "select", options: opts([["release", "Release payment to the worker"], ["refund", "Refund the customer"]]) }),
      field({ label: "Reasoning (both parties are told)", name: "resolution", type: "textarea", rows: 3 }), h("button", { class: "btn btn-primary", type: "submit" }, "Resolve dispute")),
      async (v) => { if (!confirm("This moves money and cannot be undone. Continue?")) return; await api(`/admin/disputes/${x.id}/resolve`, { method: "POST", auth: true, body: v }); toast("Resolved."); render(); }));
    return box;
  })) : empty("No disputes."));
});

route("/transactions", ADMIN, async ({ query }) => {
  const d = await api("/admin/transactions?" + new URLSearchParams({ ...query, per_page: 50 }), { auth: true });
  const filter = h("div", { class: "row mb" }, ["", "funding", "worker_earning", "platform_commission", "refund", "payout"].map((t) => h("button", { class: "btn btn-sm " + ((query.type || "") === t ? "btn-primary" : "btn-ghost"), type: "button", onclick: () => go("/transactions", { type: t }) }, t ? label(t) : "All")));
  return h("div", {}, title("Transactions"), testNote(), filter, table(["Date", "Type", "User", "Job", "Amount", "Status", "Provider ref"], d.transactions.map((t) => [whenTime(t.created_at), label(t.type), t.user_name, t.job_title || "—", money(t.amount), pill(t.status), `${t.provider || ""} ${t.provider_ref || ""}`])));
});

route("/payouts", ADMIN, async () => {
  const d = await api("/admin/payouts", { auth: true });
  const set = (p, status) => async () => { if (confirm(`Mark this withdrawal as ${status}?`) && await act(() => api(`/admin/payouts/${p.id}/status`, { method: "POST", auth: true, body: { status } }), "Updated.")) render(); };
  return h("div", {}, title("Payouts", "Pay the worker outside the platform (bank transfer or mobile money), then mark it paid here."), table(["Requested", "Worker", "Amount", "Pay to", "Status", ""], d.payouts.map((p) => [
    when(p.requested_at), h("span", {}, p.worker_name, h("div", { class: "muted small" }, p.worker_email)), money(p.amount), p.destination || "—", pill(p.status),
    ["requested", "processing"].includes(p.status) ? h("div", { class: "row" }, p.status === "requested" ? h("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: set(p, "processing") }, "Processing") : null,
      h("button", { class: "btn btn-ok btn-sm", type: "button", onclick: set(p, "paid") }, "Paid"), h("button", { class: "btn btn-danger btn-sm", type: "button", onclick: set(p, "failed") }, "Failed")) : null])));
});

route("/ai", ADMIN, async () => {
  const [st, gen] = await Promise.all([api("/admin/ai/status", { auth: true }), api("/admin/ai/generations", { auth: true })]);
  const review = (g, status) => async () => { if (await act(() => api(`/admin/ai/generations/${g.id}/review`, { method: "POST", auth: true, body: { status } }), "Updated.")) render(); };
  return h("div", {}, title("AI Management", "Every AI output is recorded. AI recommends; people decide."),
    h("div", { class: "grid grid-3 mb" }, stat(st.engine === "anthropic" ? "Claude" : "Built-in rules", "Active engine"), stat(st.model, "Model"), stat(st.rate_limit_per_hour + " / hour", "Limit per user")),
    st.engine === "rules" ? h("p", { class: "note mb" }, "No ANTHROPIC_API_KEY is set, so the built-in rules engine is used. Add the key as an environment variable to enable Claude; any failure falls back to the rules engine.") : null,
    table(["When", "Kind", "User", "Model", "Status", ""], gen.generations.map((g) => [whenTime(g.created_at), label(g.kind), g.user_name || "—", g.model, pill(g.status),
      g.status === "pending_review" ? h("div", { class: "row" }, h("button", { class: "btn btn-ok btn-sm", type: "button", onclick: review(g, "approved") }, "Approve"), h("button", { class: "btn btn-danger btn-sm", type: "button", onclick: review(g, "rejected") }, "Reject")) : null])));
});

async function downloadCsv(type) {
  try {
    const res = await fetch(`${API}/admin/reports?type=${type}&format=csv`, { headers: { Authorization: "Bearer " + Session.token() } });
    if (!res.ok) throw new Error("Download failed.");
    const a = h("a", { href: URL.createObjectURL(await res.blob()), download: type + ".csv" });
    document.body.append(a); a.click(); a.remove();
  } catch (e) { toast(e.message, "bad"); }
}

route("/reports", ADMIN, async () => {
  const r = await api("/admin/reports?type=revenue", { auth: true });
  return h("div", {}, title("Reports"), h("div", { class: "row mb" }, h("button", { class: "btn btn-ghost", type: "button", onclick: () => downloadCsv("revenue") }, "Download revenue CSV"), h("button", { class: "btn btn-ghost", type: "button", onclick: () => downloadCsv("transactions") }, "Download all transactions CSV")),
    h("h3", {}, "Revenue by month"), table(["Month", "Gross volume", "Platform revenue", "Refunds"], r.rows.map((x) => [x.month, money(x.gross_volume), money(x.platform_revenue), money(x.refunds)])));
});

route("/audit", ADMIN, async ({ query }) => {
  const d = await api("/admin/audit-logs?" + new URLSearchParams({ ...query, per_page: 50 }), { auth: true });
  return h("div", {}, title("Audit log", "Who did what, and when."), table(["When", "User", "Action", "Entity", "IP"], d.logs.map((l) => [whenTime(l.created_at), l.user_email || "—", l.action, l.entity_type ? `${l.entity_type} #${l.entity_id}` : "—", l.ip_address || ""])),
    pager({ total: d.logs.length < 50 && d.page === 1 ? 0 : (d.page + (d.logs.length === 50 ? 1 : 0)) * 50, page: d.page, per_page: 50 }, (p) => go("/audit", { page: p })));
});
