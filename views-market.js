// Marketplace views: browse jobs, job detail, post a job, my jobs, applications, worker directory and profiles.
const LEVELS = ["beginner", "intermediate", "expert"];

function payLine(j) {
  return `Budget ${money(j.budget_amount)}. After the ${j.commission_percent}% platform fee, the worker receives ${money(j.worker_receives)}.`;
}

function jobCard(j) {
  const save = USER && USER.role === "worker" && j.status === "open"
    ? h("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: async (e) => {
        const b = e.currentTarget;
        const r = await act(() => api(`/jobs/${j.id}/save`, { method: j.saved ? "DELETE" : "POST", auth: true }));
        if (r) { j.saved = !j.saved; b.textContent = j.saved ? "Saved ✓" : "Save"; }
      } }, j.saved ? "Saved ✓" : "Save") : null;
  return card(
    h("div", { class: "row-between" }, h("h3", { class: "item-title" }, link("#/job/" + j.id, j.title)), h("div", { class: "row" }, j.match_score != null ? h("span", { class: "score", title: (j.match_reasons || []).join(". ") }, Math.round(j.match_score) + "% match") : null, pill(j.funding_status === "funded" ? "funded" : j.status), j.applied ? pill("applied") : null)),
    h("p", { class: "muted small", style: "margin:0 0 6px" }, `${j.department.name} · ${label(j.experience_level)} · ${j.customer.name}`),
    h("p", {}, j.summary),
    chips(j.skills),
    h("div", { class: "row-between" },
      h("div", { class: "small" }, h("b", {}, money(j.budget_amount)), h("span", { class: "muted" }, ` · you receive ${money(j.worker_receives)}`),
        j.deadline ? h("span", { class: "muted" }, ` · due ${when(j.deadline + " 00:00:00")}`) : null,
        h("span", { class: "muted" }, ` · ${Math.max(0, j.positions_available - j.positions_filled)} of ${j.positions_available} open`)),
      h("div", { class: "row" }, save, h("a", { class: "btn btn-primary btn-sm", href: "#/job/" + j.id }, "View"))));
}

// ---------------------------------------------------------------- Find Work (public)
route("/jobs", { public: true }, async ({ query }) => {
  const depts = (await api("/departments")).departments;
  const qs = new URLSearchParams({ ...query, per_page: 10 });
  const d = await api("/jobs?" + qs, { auth: !!USER });
  const form = h("form", { class: "toolbar", onsubmit: (e) => { e.preventDefault(); go("/jobs", formValues(form)); } },
    field({ label: "Search", name: "q", value: query.q || "", placeholder: "e.g. logo, website" }),
    field({ label: "Department", name: "department", type: "select", value: query.department || "", options: opts(depts.map((x) => [x.slug, x.name]), "All") }),
    field({ label: "Level", name: "experience_level", type: "select", value: query.experience_level || "", options: opts(LEVELS, "Any") }),
    field({ label: "Min budget", name: "budget_min", type: "number", value: query.budget_min || "", min: 0 }),
    field({ label: "Max budget", name: "budget_max", type: "number", value: query.budget_max || "", min: 0 }),
    field({ label: "Sort", name: "sort", type: "select", value: query.sort || "", options: opts([["", "Newest"], ["budget_high", "Highest budget"], ["budget_low", "Lowest budget"], ["deadline", "Soonest deadline"]]) }),
    h("div", { class: "field" }, h("button", { class: "btn btn-primary btn-block", type: "submit" }, "Search")));
  return h("div", {}, title("Find Work", "Only funded jobs are shown, so the pay is real once the work is approved."),
    form, d.jobs.length ? h("div", { class: "list" }, d.jobs.map(jobCard)) : empty("No funded jobs match yet. Check back soon."),
    pager(d, (p) => go("/jobs", { ...query, page: p })));
});

route("/saved", { roles: ["worker"] }, async () => {
  const d = await api("/jobs/saved", { auth: true });
  return h("div", {}, title("Saved Jobs"), d.jobs.length ? h("div", { class: "list" }, d.jobs.map(jobCard)) : empty("You have not saved any jobs."));
});

// ---------------------------------------------------------------- Job detail
route("/job/:id", { public: true }, async ({ params }) => {
  const j = (await api(`/jobs/${params.id}`, { auth: true })).job;
  const owner = USER && USER.id === j.customer.id;
  const live = j.status === "open" && j.funding_status === "funded";
  const kids = [
    h("p", { class: "muted small" }, link("#/jobs", "← All jobs")),
    h("div", { class: "row-between" }, h("h1", { class: "page-title" }, j.title), h("div", { class: "row" }, pill(j.status), pill(j.funding_status))),
    h("p", { class: "muted" }, `${j.department.name} · ${label(j.experience_level)} · posted by ${j.customer.name} · ${when(j.created_at)}`),
    card(h("h3", {}, "Description"), h("p", { style: "white-space:pre-wrap;color:var(--text)" }, j.description),
      j.deliverables?.length ? [h("h3", {}, "Deliverables"), h("ul", {}, j.deliverables.map((x) => h("li", {}, x)))] : null,
      j.acceptance_criteria ? [h("h3", {}, "Acceptance criteria"), h("p", {}, j.acceptance_criteria)] : null,
      chips(j.skills)),
    h("div", { class: "card mt" }, h("h3", {}, "Pay and terms"),
      h("dl", { class: "kv" },
        h("dt", {}, "Budget"), h("dd", {}, money(j.budget_amount) + " per worker"),
        h("dt", {}, "Worker receives"), h("dd", {}, `${money(j.worker_receives)} (after ${j.commission_percent}% platform fee)`),
        h("dt", {}, "Funding"), h("dd", {}, label(j.funding_status) + (j.funding_status === "funded" ? " — the customer has paid in" : " — not yet funded")),
        h("dt", {}, "Duration"), h("dd", {}, j.estimated_duration_days ? j.estimated_duration_days + " days" : "Not specified"),
        h("dt", {}, "Deadline"), h("dd", {}, j.deadline ? when(j.deadline + " 00:00:00") : "None"),
        h("dt", {}, "Positions"), h("dd", {}, `${j.positions_available - j.positions_filled} open of ${j.positions_available}`),
        h("dt", {}, "Payment terms"), h("dd", {}, j.payment_terms || "Paid after the customer approves the deliverables."))),
  ];
  if (!USER) kids.push(card(h("p", {}, "Create a free worker account to apply."), h("div", { class: "row" }, h("a", { class: "btn btn-primary", href: "/register.html?role=worker" }, "Sign up to apply"), h("a", { class: "btn btn-ghost", href: "/login.html" }, "Log in"))));
  else if (USER.role === "worker") {
    if (j.applied) kids.push(card(pill("applied"), h("span", { class: "muted" }, " You have applied. "), link("#/applications", "Track your applications")));
    else if (live) {
      const form = onSubmit(h("form", { class: "card mt" }, h("h3", {}, "Apply for this job"),
        field({ label: "Cover message", name: "cover_message", type: "textarea", rows: 5, placeholder: "Why are you a good fit? Mention relevant work.", hint: "At least 20 characters." }),
        field({ label: "Your proposed price (optional)", name: "proposed_amount", type: "number", min: 0, step: "0.01", hint: "The customer pays the fixed budget above. This only tells them what you expect." }),
        h("button", { class: "btn btn-primary", type: "submit" }, "Send application")),
        async (v) => { const r = await api(`/jobs/${j.id}/apply`, { method: "POST", auth: true, body: v }); toast(`Application sent. Your match score is ${r.match_score}%.`); go("/applications"); });
      kids.push(form);
    } else kids.push(card(h("p", { class: "muted" }, "This job is not open for applications.")));
  } else if (owner) {
    const actions = [];
    if (j.status === "draft") actions.push(h("button", { class: "btn btn-primary", type: "button", onclick: () => fundJob(j.id, j.funding_total, j.title) }, `Fund ${money(j.funding_total)} and publish`), link("#/post-job?edit=" + j.id, "Edit draft", { class: "btn btn-ghost" }));
    actions.push(link(`#/job/${j.id}/applications`, "View applications", { class: "btn btn-ghost" }));
    if (!["completed", "cancelled", "in_progress"].includes(j.status)) actions.push(h("button", { class: "btn btn-danger", type: "button", onclick: () => cancelJob(j.id) }, "Cancel job"));
    kids.push(card(h("h3", {}, "Manage this job"), testNote(), h("div", { class: "row" }, actions)));
  } else if (USER.role === "admin") {
    kids.push(card(h("p", { class: "muted" }, "Administrators moderate jobs from the Jobs page.")));
  }
  return h("div", {}, kids);
});

async function fundJob(id, total, jobTitle) {
  if (!confirm(`Fund "${jobTitle}" with ${money(total)}?\n${CONFIG.test_mode ? "TEST MODE: no real money moves." : "This amount is held for the project until the work is approved."}`)) return false;
  const r = await act(() => api("/payments/fund-project", { method: "POST", auth: true, body: { job_id: id } }), "Funded. Your job is now live for workers.");
  if (r) go("/my-jobs");
  return !!r;
}

async function cancelJob(id) {
  if (!confirm("Cancel this job? Any funding is returned to you.")) return;
  const r = await act(() => api(`/jobs/${id}/cancel`, { method: "POST", auth: true }), "Job cancelled.");
  if (r) go("/my-jobs");
}

// ---------------------------------------------------------------- Post a job (with AI generator)
route("/post-job", { roles: ["customer"] }, async ({ query }) => {
  const [depts, skills] = await Promise.all([api("/departments"), api("/skills")]);
  const existing = query.edit ? (await api(`/jobs/${query.edit}`, { auth: true })).job : null;
  if (existing && existing.status !== "draft") throw { message: "Only draft jobs can be edited." };
  let generationId = null, mode = "draft";
  const E = existing || {};

  const aiBox = onSubmit(h("form", { class: "card mb" }, h("h3", {}, "1. Describe your project (optional)"),
    h("p", { class: "muted small" }, "Write what you need in plain words. SkillBridge AI turns it into a structured job you can edit. It only suggests: you decide everything, including the budget."),
    field({ name: "ai_description", type: "textarea", rows: 5, placeholder: "e.g. I need a website for my bakery with an order form and photo gallery…" }),
    h("button", { class: "btn btn-ghost", type: "submit" }, "Generate a draft with AI")),
    async (v) => {
      const r = await api("/ai/generate-job", { method: "POST", auth: true, body: { description: v.ai_description } });
      generationId = r.generation_id;
      const d = r.draft, f = form.elements;
      f.title.value = d.title; f.department.value = d.department; f.experience_level.value = d.experience_level;
      f.budget_amount.value = d.suggested_budget; f.estimated_duration_days.value = d.estimated_duration_days;
      f.deliverables.value = d.deliverables.join("\n"); f.acceptance_criteria.value = d.acceptance_criteria; f.description.value = d.description;
      form.querySelectorAll("input[name=skill]").forEach((c) => (c.checked = d.skills.includes(c.value)));
      updateTotal();
      toast(`Draft ready (${r.draft.engine === "rules" ? "built-in AI" : "Claude"}). Review every field below.`);
      form.scrollIntoView({ behavior: "smooth" });
    });

  const total = h("div", { class: "note mb" });
  const skillBox = h("div", { class: "skill-group" }, h("label", { class: "small muted" }, "Skills needed (up to 15)"),
    h("div", { class: "chips" }, skills.skills.map((s) => h("label", { class: "check chip" },
      h("input", { type: "checkbox", name: "skill", value: s.name, checked: (E.skills || []).some((x) => x.name === s.name) }), s.name))));
  const form = onSubmit(h("form", { class: "card" }, h("h3", {}, existing ? "Edit draft" : "2. Job details"),
    field({ label: "Title", name: "title", value: E.title, maxlength: 120 }),
    field({ label: "Description", name: "description", type: "textarea", rows: 6, value: E.description, hint: "At least 30 characters. Be specific." }),
    field({ label: "Department", name: "department", type: "select", value: E.department?.slug || "", options: opts(depts.departments.map((x) => [x.slug, x.name]), "Choose…") }),
    field({ label: "Experience level needed", name: "experience_level", type: "select", value: E.experience_level || "intermediate", options: opts(LEVELS) }),
    skillBox,
    field({ label: "Deliverables (one per line)", name: "deliverables", type: "textarea", rows: 4, value: (E.deliverables || []).join("\n") }),
    field({ label: "Acceptance criteria", name: "acceptance_criteria", type: "textarea", rows: 3, value: E.acceptance_criteria, hint: "What will you check before approving?" }),
    h("div", { class: "toolbar" },
      field({ label: `Budget per worker (${CONFIG.currency})`, name: "budget_amount", type: "number", min: 1, step: "0.01", value: E.budget_amount }),
      field({ label: "Workers needed", name: "positions_available", type: "number", min: 1, max: 20, value: E.positions_available || 1 }),
      field({ label: "Duration (days)", name: "estimated_duration_days", type: "number", min: 1, value: E.estimated_duration_days }),
      field({ label: "Deadline", name: "deadline", type: "date", value: E.deadline })),
    field({ label: "Payment terms", name: "payment_terms", value: E.payment_terms, placeholder: "Paid in full after the customer approves the deliverables." }),
    total, testNote(),
    h("div", { class: "row" },
      h("button", { class: "btn btn-primary", type: "submit", onclick: () => (mode = "fund") }, "Save and fund"),
      h("button", { class: "btn btn-ghost", type: "submit", onclick: () => (mode = "draft") }, "Save as draft"))),
    async (v) => {
      const body = { title: v.title, description: v.description, department: v.department, experience_level: v.experience_level,
        skills: [...form.querySelectorAll("input[name=skill]:checked")].map((c) => c.value),
        deliverables: v.deliverables.split("\n").map((x) => x.trim()).filter(Boolean), acceptance_criteria: v.acceptance_criteria,
        budget_amount: v.budget_amount, positions_available: v.positions_available || 1, estimated_duration_days: v.estimated_duration_days,
        deadline: v.deadline, payment_terms: v.payment_terms };
      if (generationId && !existing) body.ai_generation_id = generationId;
      const saved = existing ? await api(`/jobs/${existing.id}`, { method: "PATCH", auth: true, body })
                             : await api("/jobs", { method: "POST", auth: true, body });
      const job = saved.job;
      if (mode === "fund") {
        const ok = await fundJob(job.id, job.budget_amount * job.positions_available, job.title);
        if (!ok) { toast("Saved as a draft. You can fund it from My Jobs.", "ok"); go("/my-jobs"); }
      } else { toast("Draft saved."); go("/my-jobs"); }
    });
  function updateTotal() {
    const b = parseFloat(form.elements.budget_amount.value) || 0, n = parseInt(form.elements.positions_available.value, 10) || 1;
    total.textContent = b ? `Total to fund: ${money(b * n)}. Workers receive ${money(b * (1 - CONFIG.commission_percent / 100))} each after the ${CONFIG.commission_percent}% platform fee.` : "Enter a budget to see the funding total.";
  }
  form.addEventListener("input", updateTotal);
  updateTotal();
  return h("div", {}, title(existing ? "Edit Job" : "Post a Job", "Your job goes live to workers once it is funded."), existing ? null : aiBox, form);
});

// ---------------------------------------------------------------- My jobs and applications (customer)
route("/my-jobs", { roles: ["customer"] }, async () => {
  const d = await api("/jobs/mine", { auth: true });
  const items = d.jobs.map((j) => card(
    h("div", { class: "row-between" }, h("h3", { class: "item-title" }, link("#/job/" + j.id, j.title)), h("div", { class: "row" }, pill(j.status), pill(j.funding_status))),
    h("p", { class: "muted small" }, `${j.department.name} · ${money(j.budget_amount)} × ${j.positions_available} = ${money(j.funding_total)} · ${j.applications_count} applications (${j.pending_applications} waiting)`),
    h("div", { class: "row" },
      j.status === "draft" ? [h("button", { class: "btn btn-primary btn-sm", type: "button", onclick: () => fundJob(j.id, j.funding_total, j.title) }, "Fund and publish"), link("#/post-job?edit=" + j.id, "Edit", { class: "btn btn-ghost btn-sm" })] : null,
      link(`#/job/${j.id}/applications`, "Applications", { class: "btn btn-ghost btn-sm" }),
      !["completed", "cancelled", "in_progress"].includes(j.status) ? h("button", { class: "btn btn-danger btn-sm", type: "button", onclick: () => cancelJob(j.id) }, "Cancel") : null)));
  return h("div", {}, h("div", { class: "row-between" }, title("My Jobs"), link("#/post-job", "Post a job", { class: "btn btn-primary" })), testNote(),
    items.length ? h("div", { class: "list" }, items) : empty("You have not posted any jobs yet."));
});

route("/applications", { roles: ["customer", "worker"] }, async () => {
  if (USER.role === "customer") {
    const d = await api("/jobs/mine", { auth: true });
    const waiting = d.jobs.filter((j) => j.applications_count > 0);
    return h("div", {}, title("Applications", "Review applications for your jobs."),
      waiting.length ? h("div", { class: "list" }, waiting.map((j) => card(h("div", { class: "row-between" }, h("div", {}, h("h3", { class: "item-title" }, j.title),
        h("span", { class: "muted small" }, `${j.applications_count} total · ${j.pending_applications} waiting for you`)), link(`#/job/${j.id}/applications`, "Review", { class: "btn btn-primary btn-sm" }))))) : empty("No applications yet. They appear here once workers apply to your funded jobs."));
  }
  const d = await api("/applications/mine", { auth: true });
  return h("div", {}, title("My Applications"), table(["Job", "Status", "Match", "Budget", "Applied", ""], d.applications.map((a) => [
    link("#/job/" + a.job_id, a.job_title), pill(a.status), h("span", { class: "score" }, a.match_score != null ? Math.round(a.match_score) + "%" : "—"), money(a.budget_amount), when(a.created_at),
    ["pending", "shortlisted"].includes(a.status) ? h("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: async () => { if (confirm("Withdraw this application?") && await act(() => api(`/applications/${a.id}/withdraw`, { method: "POST", auth: true }), "Withdrawn.")) render(); } }, "Withdraw") : null])));
});

route("/job/:id/applications", { roles: ["customer", "admin"] }, async ({ params }) => {
  const [jr, ar] = await Promise.all([api(`/jobs/${params.id}`, { auth: true }), api(`/jobs/${params.id}/applications`, { auth: true })]);
  const j = jr.job, canDecide = USER.role === "customer" && j.status === "open";
  const matchBox = h("div", {});
  const decide = (a, path, okMsg, ask) => async () => { if (ask && !confirm(ask)) return; if (await act(() => api(`/applications/${a.id}/${path}`, { method: "POST", auth: true }), okMsg)) render(); };
  const cards = ar.applications.map((a) => card(
    h("div", { class: "row-between" }, h("div", {}, h("h3", { class: "item-title" }, link("#/worker/" + a.worker_id, a.full_name), a.verified ? h("span", { class: "pill ok", style: "margin-left:8px" }, "Verified") : null),
      h("span", { class: "muted small" }, `${a.headline || ""} · ${label(a.experience_level)}${a.rating_avg ? ` · ★ ${a.rating_avg.toFixed(1)} (${a.rating_count})` : ""} · ${a.completed_projects} projects done`)),
      h("div", { class: "row" }, h("span", { class: "score", title: "AI match score" }, `${Math.round(a.match_score || 0)}% match`), pill(a.status))),
    chips(a.skills), h("p", { style: "white-space:pre-wrap;color:var(--text)" }, a.cover_message),
    a.proposed_amount ? h("p", { class: "muted small" }, `Worker's expected price: ${money(a.proposed_amount)}`) : null,
    h("div", { class: "row" },
      canDecide && ["pending", "shortlisted"].includes(a.status) ? [
        h("button", { class: "btn btn-ok btn-sm", type: "button", onclick: decide(a, "accept", "Worker hired.", `Hire ${a.full_name}?\nFixed pay: ${money(j.budget_amount)}. They receive ${money(j.worker_receives)} after the ${j.commission_percent}% fee, once you approve their work.`) }, "Hire"),
        a.status === "pending" ? h("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: decide(a, "shortlist", "Shortlisted.") }, "Shortlist") : null,
        h("button", { class: "btn btn-danger btn-sm", type: "button", onclick: decide(a, "reject", "Rejected.", "Reject this application?") }, "Reject")] : null,
      USER.role === "customer" ? h("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: async () => { const r = await act(() => api("/conversations", { method: "POST", auth: true, body: { job_id: j.id, user_id: a.worker_id } })); if (r) go("/messages/" + r.conversation_id); } }, "Message") : null)));
  const aiBtn = USER.role === "customer" ? h("button", { class: "btn btn-ghost", type: "button", onclick: async () => {
    const r = await act(() => api("/ai/match-workers", { method: "POST", auth: true, body: { job_id: j.id } }));
    if (!r) return;
    matchBox.replaceChildren(card(h("h3", {}, "AI recommended workers"), h("p", { class: "muted small" }, r.note),
      table(["Worker", "Match", "Why", ""], r.matches.slice(0, 8).map((m) => [link("#/worker/" + m.id, m.full_name), h("span", { class: "score" }, Math.round(m.score) + "%"), m.reasons.join(". "), ""]))));
  } }, "Find matching workers with AI") : null;
  return h("div", {}, h("p", { class: "muted small" }, link("#/job/" + j.id, "← " + j.title)), title("Applications", j.title), h("div", { class: "row mb" }, aiBtn), matchBox,
    cards.length ? h("div", { class: "list" }, cards) : empty("No applications yet."));
});

// ---------------------------------------------------------------- Workers directory and profile
function workerCard(w) {
  return card(h("div", { class: "row-between" }, h("div", {}, h("h3", { class: "item-title" }, link("#/worker/" + w.id, w.full_name), w.verified ? h("span", { class: "pill ok", style: "margin-left:8px" }, "Verified") : null),
    h("span", { class: "muted small" }, `${w.headline} · ${label(w.experience_level)}${w.country ? " · " + w.country : ""}`)), pill(w.availability)),
    chips(w.skills), h("p", { class: "muted small", style: "margin:0" }, w.rating_avg ? `★ ${w.rating_avg.toFixed(1)} from ${w.rating_count} reviews · ` : "No reviews yet · ", `${w.completed_projects} projects completed`));
}

route("/workers", { public: true }, async ({ query }) => {
  const depts = (await api("/departments")).departments;
  const d = await api("/workers?" + new URLSearchParams({ ...query, per_page: 10 }));
  const form = h("form", { class: "toolbar", onsubmit: (e) => { e.preventDefault(); go("/workers", formValues(form)); } },
    field({ label: "Search", name: "q", value: query.q || "", placeholder: "name or skill" }),
    field({ label: "Department", name: "department", type: "select", value: query.department || "", options: opts(depts.map((x) => [x.slug, x.name]), "All") }),
    field({ label: "Level", name: "experience_level", type: "select", value: query.experience_level || "", options: opts(LEVELS, "Any") }),
    field({ label: "Availability", name: "availability", type: "select", value: query.availability || "", options: opts(["available", "busy", "away"], "Any") }),
    h("div", { class: "field" }, h("button", { class: "btn btn-primary btn-block", type: "submit" }, "Search")));
  return h("div", {}, title(USER?.role === "customer" ? "Find Workers" : "Hire Talent", "Workers who have completed their profile."), form,
    d.workers.length ? h("div", { class: "list" }, d.workers.map(workerCard)) : empty("No workers match yet."), pager(d, (p) => go("/workers", { ...query, page: p })));
});

route("/worker/:id", { public: true }, async ({ params }) => {
  const w = (await api(`/workers/${params.id}`)).worker;
  return h("div", {}, h("p", { class: "muted small" }, link("#/workers", "← All workers")),
    h("div", { class: "row-between" }, h("h1", { class: "page-title" }, w.full_name, w.verified ? h("span", { class: "pill ok", style: "margin-left:10px" }, "Verified") : null), pill(w.availability)),
    h("p", { class: "muted" }, `${w.headline || ""} · ${label(w.experience_level)}${w.country ? " · " + w.country : ""}${w.languages ? " · Speaks " + w.languages : ""}`),
    card(h("h3", {}, "About"), h("p", { style: "white-space:pre-wrap;color:var(--text)" }, w.bio || "No biography yet."), chips(w.skills.map((s) => `${s.name} (${s.level})`)),
      h("p", { class: "muted small" }, `${w.completed_projects} projects completed · ${w.rating_avg ? `★ ${w.rating_avg.toFixed(1)} from ${w.rating_count} reviews` : "No reviews yet"}`)),
    h("div", { class: "card mt" }, h("h3", {}, "Portfolio"), w.portfolio.length ? h("ul", {}, w.portfolio.map((p) => h("li", {}, extLink(p.url, p.title), p.description ? " — " + p.description : ""))) : h("p", { class: "muted" }, "No portfolio items yet.")),
    h("div", { class: "card mt" }, h("h3", {}, "Reviews"), w.reviews.length ? w.reviews.map((r) => h("p", {}, h("b", {}, "★".repeat(r.rating)), " ", r.comment || "", h("span", { class: "muted small" }, ` — ${r.reviewer}, ${when(r.created_at)}`))) : h("p", { class: "muted" }, "No reviews yet.")));
});
