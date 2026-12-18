// Work views: overview, projects, project workspace, messages, money, notifications, settings, profile, AI assistant.
const ACTIVE = ["active", "submitted", "revision_requested", "disputed"];
const stat = (value, lab) => card(h("div", { class: "stat" }, value), h("div", { class: "stat-label" }, lab));

// ---------------------------------------------------------------- overview
route("/overview", { roles: ["worker", "customer", "admin"] }, async () => {
  if (USER.role === "admin") return adminOverview();
  const first = USER.full_name.split(" ")[0];
  const head = h("div", { class: "mb" }, h("h1", { class: "page-title" }, "Welcome, " + first), h("span", { class: "badge" }, USER.role));
  if (USER.role === "worker") {
    const [jobs, rec, pr, wal, prof] = await Promise.all([api("/jobs?per_page=1", { auth: true }), api("/jobs/recommended", { auth: true }), api("/projects", { auth: true }), api("/wallet", { auth: true }), api("/workers/me", { auth: true })]);
    const p = pr.projects;
    return h("div", {}, head,
      h("div", { class: "grid grid-4 mb" }, stat(jobs.total, "Available Jobs"), stat(p.filter((x) => ACTIVE.includes(x.status)).length, "Active Projects"),
        stat(p.filter((x) => x.status === "completed").length, "Completed Projects"), stat(money(wal.wallet.total_earned), "Total Earnings")),
      !prof.profile.complete ? card(h("h3", {}, "Complete your profile"), h("p", {}, "Add a headline, a short bio and your skills. You need these to apply for jobs, and they help the AI match you."), link("#/portfolio", "Complete profile", { class: "btn btn-primary" }))
        : card(h("div", { class: "row-between" }, h("h3", {}, "Recommended for you"), link("#/jobs", "See all jobs", { class: "btn btn-ghost btn-sm" })),
            h("p", { class: "muted small" }, rec.note),
            rec.jobs.length ? h("div", { class: "list" }, rec.jobs.slice(0, 5).map(jobCard)) : empty("No funded jobs to recommend yet. We will notify you when work is posted.")));
  }
  const [jobs, pr, wal] = await Promise.all([api("/jobs/mine", { auth: true }), api("/projects", { auth: true }), api("/wallet", { auth: true })]);
  const j = jobs.jobs, drafts = j.filter((x) => x.status === "draft"), waiting = j.reduce((n, x) => n + x.pending_applications, 0);
  const steps = [];
  if (!j.length) steps.push(h("li", {}, link("#/post-job", "Post your first job"), " — describe it and let AI structure it for you."));
  if (drafts.length) steps.push(h("li", {}, link("#/my-jobs", `${drafts.length} draft job(s)`), " are waiting to be funded."));
  if (waiting) steps.push(h("li", {}, link("#/applications", `${waiting} application(s)`), " are waiting for your review."));
  const toReview = pr.projects.filter((x) => x.status === "submitted").length;
  if (toReview) steps.push(h("li", {}, link("#/projects", `${toReview} project(s)`), " have submitted work to review."));
  return h("div", {}, head,
    h("div", { class: "grid grid-4 mb" }, stat(j.filter((x) => ["open", "in_progress", "pending_review"].includes(x.status)).length, "Active Jobs"),
      stat(new Set(pr.projects.filter((x) => x.status !== "cancelled").map((x) => x.worker_id)).size, "Hired Workers"),
      stat(pr.projects.filter((x) => x.status === "completed").length, "Completed Projects"), stat(money(wal.wallet.total_spent), "Total Spending")),
    card(h("h3", {}, "Your next steps"), steps.length ? h("ul", {}, steps) : empty("You are all caught up.")));
});

// ---------------------------------------------------------------- projects
route("/projects", { roles: ["worker", "customer"] }, async () => {
  const d = await api("/projects", { auth: true });
  const worker = USER.role === "worker";
  return h("div", {}, title(worker ? "My Projects" : "Projects", worker ? "Work you have been hired for." : "Work in progress with your hired workers."),
    d.projects.length ? h("div", { class: "list" }, d.projects.map((p) => card(
      h("div", { class: "row-between" }, h("h3", { class: "item-title" }, link("#/project/" + p.id, p.job_title)), pill(p.status)),
      h("p", { class: "muted small", style: "margin:0" }, `${worker ? "Customer: " + p.customer_display : "Worker: " + p.worker_name} · ${worker ? "You receive " + money(p.worker_receives) : "Agreed " + money(p.agreed_amount)} · started ${when(p.started_at)}`)))) :
      empty(worker ? "No projects yet. Apply for jobs and you will see accepted work here." : "No projects yet. Hire a worker from your job's applications."));
});

function aiReviewBox(r) {
  if (!r) return null;
  return h("div", { class: "note mt" }, h("b", {}, "AI check (advisory) — "), r.summary,
    r.issues?.length ? h("ul", {}, r.issues.map((x) => h("li", {}, x))) : null,
    r.coverage?.length ? h("ul", {}, r.coverage.map((c) => h("li", {}, (c.mentioned ? "✓ " : "✗ ") + c.deliverable))) : null,
    h("div", { class: "small" }, r.note || "A person decides on approval."));
}

route("/project/:id", { roles: ["worker", "customer", "admin"] }, async ({ params }) => {
  const p = (await api(`/projects/${params.id}`, { auth: true })).project;
  const isWorker = USER.id === p.worker.id, isCustomer = USER.id === p.customer.id;
  const working = ["active", "submitted", "revision_requested"].includes(p.status);
  const reload = () => render();
  const latestSubmitted = p.submissions.find((s) => s.status === "submitted");
  const reviewedByMe = p.reviews.some((r) => r.reviewer_id === USER.id);
  const kids = [h("p", { class: "muted small" }, link("#/projects", "← Projects")),
    h("div", { class: "row-between" }, h("h1", { class: "page-title" }, p.job.title), pill(p.status)),
    h("p", { class: "muted" }, isWorker ? `Customer: ${p.customer.name}` : `Worker: ${p.worker.full_name}`, " · ",
      isWorker ? `You receive ${money(p.worker_receives)} (after the ${money(p.platform_fee)} platform fee)` : `Agreed amount ${money(p.agreed_amount)}`)];

  kids.push(card(h("h3", {}, "Brief"), h("p", { style: "white-space:pre-wrap;color:var(--text)" }, p.job.description),
    p.job.deliverables.length ? [h("h3", {}, "Deliverables"), h("ul", {}, p.job.deliverables.map((x) => h("li", {}, x)))] : null,
    p.job.acceptance_criteria ? [h("h3", {}, "Acceptance criteria"), h("p", {}, p.job.acceptance_criteria)] : null,
    h("div", { class: "row" }, p.conversation_id ? link("#/messages/" + p.conversation_id, "Open messages", { class: "btn btn-ghost btn-sm" }) : null, link("#/job/" + p.job.id, "View job", { class: "btn btn-ghost btn-sm" }))));

  // milestones
  const ms = card(h("h3", {}, "Milestones"), p.milestones.length ? table(["Milestone", "Amount", "Due", "Status", ""], p.milestones.map((m) => [
    h("span", {}, m.title, m.description ? h("div", { class: "muted small" }, m.description) : null), m.amount ? money(m.amount) : "—", m.due_date || "—", pill(m.status),
    isWorker && m.status === "pending" && working ? h("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: async () => { if (await act(() => api(`/projects/${p.id}/milestones/${m.id}/start`, { method: "POST", auth: true }), "Started.")) reload(); } }, "Start") : null]))
    : h("p", { class: "muted" }, "No milestones. The work is delivered in one go."));
  if (isCustomer && working) ms.append(onSubmit(h("form", { class: "mt" }, h("h3", {}, "Add a milestone"),
    h("div", { class: "toolbar" }, field({ label: "Title", name: "title" }), field({ label: "Amount (optional)", name: "amount", type: "number", min: 0, step: "0.01" }), field({ label: "Due date", name: "due_date", type: "date" })),
    h("button", { class: "btn btn-ghost", type: "submit" }, "Add milestone")),
    async (v) => { await api(`/projects/${p.id}/milestones`, { method: "POST", auth: true, body: v }); toast("Milestone added."); reload(); }));
  kids.push(ms);

  // submissions
  const subs = card(h("h3", {}, "Submitted work"));
  if (!p.submissions.length) subs.append(h("p", { class: "muted" }, "Nothing submitted yet."));
  p.submissions.forEach((s) => {
    const box = h("div", { class: "card mt", style: "background:var(--bg)" },
      h("div", { class: "row-between" }, h("span", { class: "muted small" }, whenTime(s.created_at)), pill(s.status)),
      h("p", { style: "white-space:pre-wrap;color:var(--text)" }, s.notes), s.file_url ? h("p", {}, "Link: ", extLink(s.file_url, s.file_url)) : null, aiReviewBox(s.ai_review));
    const canDecide = isCustomer && s === latestSubmitted && p.status === "submitted";
    const row = h("div", { class: "row mt" }, h("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: async () => { if (await act(() => api("/ai/review-submission", { method: "POST", auth: true, body: { submission_id: s.id } }), "AI check done.")) reload(); } }, "Run AI check"));
    if (canDecide) {
      row.append(h("button", { class: "btn btn-ok btn-sm", type: "button", onclick: async () => {
        if (!confirm(`Approve this work? ${money(p.agreed_amount)} will be released (worker receives ${money(p.worker_receives)}).`)) return;
        const r = await act(() => api(`/projects/${p.id}/approve`, { method: "POST", auth: true }), "Approved.");
        if (r) reload();
      } }, "Approve"));
    }
    box.append(row);
    if (canDecide) {
      box.append(onSubmit(h("form", { class: "mt" }, field({ label: "Ask for a revision", name: "note", type: "textarea", rows: 2, placeholder: "What should be changed?" }), h("button", { class: "btn btn-ghost btn-sm", type: "submit" }, "Request revision")),
        async (v) => { await api(`/projects/${p.id}/request-revision`, { method: "POST", auth: true, body: v }); toast("Revision requested."); reload(); }));
    }
    subs.append(box);
  });
  kids.push(subs);

  // worker: submit and assistant
  if (isWorker && ["active", "revision_requested"].includes(p.status)) {
    const open = p.milestones.filter((m) => m.status !== "approved");
    kids.push(onSubmit(h("form", { class: "card mt" }, h("h3", {}, p.status === "revision_requested" ? "Submit your revised work" : "Submit your work"),
      field({ label: "Notes for the customer", name: "notes", type: "textarea", rows: 4, hint: "Say what you delivered and mention each deliverable." }),
      field({ label: "Link to the work", name: "file_url", type: "url", placeholder: "https://…", hint: "Google Drive, GitHub, Figma, a live site, etc. File uploads are not available yet." }),
      open.length ? field({ label: "Which milestone is this for?", name: "milestone_id", type: "select", options: opts(open.map((m) => [m.id, m.title]), "Whole project") }) : null,
      h("button", { class: "btn btn-primary", type: "submit" }, "Submit work")),
      async (v) => { await api(`/projects/${p.id}/submit`, { method: "POST", auth: true, body: v }); toast("Work submitted."); reload(); }));
    const reply = h("div", {});
    kids.push(onSubmit(h("form", { class: "card mt" }, h("h3", {}, "AI work assistant"), h("p", { class: "muted small" }, "Ask for help understanding the brief or planning the steps."),
      field({ name: "message", type: "textarea", rows: 2, placeholder: "e.g. How should I break this down?" }), h("button", { class: "btn btn-ghost", type: "submit" }, "Ask the assistant"), reply),
      async (v) => { const r = await api("/ai/assistant", { method: "POST", auth: true, body: { assignment_id: p.id, message: v.message } }); reply.replaceChildren(h("div", { class: "note mt", style: "white-space:pre-wrap" }, r.reply)); }));
  }

  // dispute
  if (p.dispute) kids.push(card(h("div", { class: "row-between" }, h("h3", {}, "Dispute"), pill(p.dispute.status)), h("p", {}, p.dispute.reason), p.dispute.resolution ? h("p", { class: "note" }, "Decision: " + p.dispute.resolution) : null));
  else if ((isWorker || isCustomer) && working) {
    kids.push(h("details", { class: "card mt" }, h("summary", {}, "Something wrong? Open a dispute"),
      onSubmit(h("form", { class: "mt" }, h("p", { class: "muted small" }, "An administrator will review the project and decide whether to release payment or refund the customer."),
        field({ label: "What happened?", name: "reason", type: "textarea", rows: 4, hint: "At least 20 characters." }), h("button", { class: "btn btn-danger", type: "submit" }, "Open dispute")),
        async (v) => { if (!confirm("Open a dispute? Work and payment will be paused until an administrator decides.")) return; await api(`/projects/${p.id}/dispute`, { method: "POST", auth: true, body: v }); toast("Dispute opened."); reload(); })));
  }

  // review
  if (p.status === "completed" && (isWorker || isCustomer)) {
    kids.push(reviewedByMe ? card(h("p", { class: "muted" }, "You have reviewed this project. Thank you.")) :
      onSubmit(h("form", { class: "card mt" }, h("h3", {}, `Review ${isWorker ? "the customer" : "the worker"}`),
        field({ label: "Rating", name: "rating", type: "select", value: "5", options: opts([[5, "5 — Excellent"], [4, "4 — Good"], [3, "3 — Okay"], [2, "2 — Poor"], [1, "1 — Bad"]]) }),
        field({ label: "Comment (optional)", name: "comment", type: "textarea", rows: 3 }), h("button", { class: "btn btn-primary", type: "submit" }, "Submit review")),
        async (v) => { await api(`/projects/${p.id}/review`, { method: "POST", auth: true, body: v }); toast("Review saved."); reload(); }));
  }
  return h("div", {}, kids);
});

// ---------------------------------------------------------------- AI assistant page (worker)
route("/assistant", { roles: ["worker"] }, async () => {
  const d = await api("/projects", { auth: true });
  const active = d.projects.filter((x) => ["active", "revision_requested", "submitted"].includes(x.status));
  if (!active.length) return h("div", {}, title("AI Assistant"), empty("The assistant helps with projects you are working on. Once you are hired, ask it questions here or inside the project."));
  const log = h("div", {});
  const form = onSubmit(h("form", { class: "card" }, field({ label: "Project", name: "assignment_id", type: "select", options: opts(active.map((x) => [x.id, x.job_title])) }),
    field({ label: "Your question", name: "message", type: "textarea", rows: 3, placeholder: "Help me understand the requirements, plan the steps, or fix a problem…" }), h("button", { class: "btn btn-primary", type: "submit" }, "Ask")),
    async (v) => {
      const r = await api("/ai/assistant", { method: "POST", auth: true, body: { assignment_id: Number(v.assignment_id), message: v.message } });
      log.prepend(card(h("p", { class: "muted small" }, "You: " + v.message), h("p", { style: "white-space:pre-wrap;color:var(--text)" }, r.reply), h("span", { class: "chip" }, r.engine === "rules" ? "Built-in AI mode" : "Claude")));
      form.elements.message.value = "";
    });
  return h("div", {}, title("AI Assistant", "Help with understanding assignments, planning steps and preparing submissions."), form, h("div", { class: "list mt" }, log));
});

// ---------------------------------------------------------------- messages
route("/messages", { roles: ["worker", "customer"] }, async () => {
  const d = await api("/conversations", { auth: true });
  return h("div", {}, title("Messages"), d.conversations.length ? h("div", { class: "list" }, d.conversations.map((c) => card(
    h("div", { class: "row-between" }, h("h3", { class: "item-title" }, link("#/messages/" + c.id, c.other_name)), c.unread ? h("span", { class: "pill info" }, c.unread + " new") : null),
    h("p", { class: "muted small", style: "margin:0" }, c.job_title), h("p", { style: "margin:4px 0 0" }, (c.last_message || "No messages yet").slice(0, 120))))) :
    empty("No conversations yet. They start when you message an applicant or get hired."));
});

route("/messages/:id", { roles: ["worker", "customer"] }, async ({ params }) => {
  const thread = h("div", { class: "thread", "aria-live": "polite" });
  const draw = async () => {
    const d = await api(`/conversations/${params.id}/messages`, { auth: true });
    thread.replaceChildren(...d.messages.map((m) => h("div", { class: "bubble" + (m.sender_id === USER.id ? " me" : "") }, m.body, h("small", {}, `${m.sender_id === USER.id ? "You" : m.sender_name} · ${whenTime(m.created_at)}`))));
    thread.scrollTop = thread.scrollHeight;
  };
  await draw();
  const timer = setInterval(() => draw().catch(() => {}), 12000);
  onLeave(() => clearInterval(timer));
  const form = onSubmit(h("form", { class: "row", style: "align-items:flex-start" }, h("div", { style: "flex:1;min-width:200px" }, field({ name: "body", placeholder: "Write a message…", maxlength: 2000 })), h("button", { class: "btn btn-primary", type: "submit" }, "Send")),
    async (v, f) => { if (!v.body) return; await api(`/conversations/${params.id}/messages`, { method: "POST", auth: true, body: { body: v.body } }); f.elements.body.value = ""; await draw(); });
  return h("div", {}, h("p", { class: "muted small" }, link("#/messages", "← All messages")), card(thread, form));
});

// ---------------------------------------------------------------- money
const TX_LABEL = { funding: "Project funding", worker_earning: "Earnings", platform_commission: "Platform fee", refund: "Refund", payout: "Withdrawal" };
const txTable = (rows) => table(["Date", "Type", "Job", "Amount", "Status"], rows.map((t) => [when(t.created_at), TX_LABEL[t.type] || label(t.type), t.job_title || "—", money(t.amount), pill(t.status)]));

route("/earnings", { roles: ["worker"] }, async () => {
  const [w, p, tx] = await Promise.all([api("/wallet", { auth: true }), api("/payouts", { auth: true }), api("/payments/history", { auth: true })]);
  const x = w.wallet;
  const form = onSubmit(h("form", { class: "card mt" }, h("h3", {}, "Request a withdrawal"),
    h("p", { class: "muted small" }, `Minimum ${money(x.min_payout)}. Withdrawals are reviewed and paid by our team to the account you give below.`),
    field({ label: `Amount (${CONFIG.currency})`, name: "amount", type: "number", min: x.min_payout, step: "0.01", max: x.available }),
    field({ label: "Where should we pay you?", name: "destination", placeholder: "e.g. Bank name, account holder name", hint: "Do not enter your full card number or PIN. We will confirm payment details with you if needed." }),
    h("button", { class: "btn btn-primary", type: "submit" }, "Request withdrawal")),
    async (v) => { await api("/payouts/request", { method: "POST", auth: true, body: v }); toast("Withdrawal requested."); render(); });
  return h("div", {}, title("My Earnings"), testNote(),
    h("div", { class: "grid grid-4 mb" }, stat(money(x.available), "Available to withdraw"), stat(money(x.in_progress), "In progress (after fees)"), stat(money(x.total_earned), "Total earned"), stat(money(x.withdrawn), "Withdrawn")),
    x.pending_payout_requests ? h("p", { class: "note" }, `${money(x.pending_payout_requests)} is in withdrawal requests being processed.`) : null,
    form, h("h3", { class: "mt" }, "Withdrawals"),
    table(["Requested", "Amount", "Status", "Paid to"], p.payouts.map((r) => [when(r.requested_at), money(r.amount), pill(r.status), r.destination || "—"])),
    h("h3", { class: "mt" }, "Transaction history"), txTable(tx.transactions));
});

route("/payments", { roles: ["customer"] }, async () => {
  const [w, tx] = await Promise.all([api("/wallet", { auth: true }), api("/payments/history", { auth: true })]);
  const x = w.wallet;
  return h("div", {}, title("Payments", "Money you have put into projects."), testNote(),
    h("div", { class: "grid grid-4 mb" }, stat(money(x.held_for_projects), "Held for projects"), stat(money(x.total_funded), "Total funded"), stat(money(x.total_spent), "Total spent"), stat(money(x.total_refunded), "Refunded")),
    h("h3", {}, "Transaction history"), txTable(tx.transactions));
});

// ---------------------------------------------------------------- notifications
route("/notifications", { roles: ["worker", "customer", "admin"] }, async () => {
  const d = await api("/notifications", { auth: true });
  api("/notifications/read", { method: "POST", auth: true, body: {} }).then(refreshBell).catch(() => {});
  return h("div", {}, title("Notifications"), d.notifications.length ? h("div", { class: "list" }, d.notifications.map((n) => card(
    h("div", { class: "row-between" }, h("b", {}, n.link ? link(n.link, n.title) : n.title), h("span", { class: "muted small" }, whenTime(n.created_at), !n.read_at ? " · new" : "")),
    n.body ? h("p", { class: "muted", style: "margin:4px 0 0" }, n.body) : null))) : empty("No notifications yet."));
});

// ---------------------------------------------------------------- worker profile and portfolio
route("/portfolio", { roles: ["worker"] }, async () => {
  const [pr, sk] = await Promise.all([api("/workers/me", { auth: true }), api("/skills")]);
  const p = pr.profile, mine = Object.fromEntries(p.skills.map((s) => [s.id, s.level]));
  const groups = {};
  sk.skills.forEach((s) => (groups[s.department] = groups[s.department] || []).push(s));
  const skillBox = h("div", {}, h("label", { class: "small muted" }, "Your skills"), Object.entries(groups).map(([dept, items]) => h("div", { class: "skill-group" }, h("div", { class: "small", style: "font-weight:600;margin:6px 0" }, label(dept.replace(/-/g, " "))),
    items.map((s) => h("div", { class: "skill-pick" }, h("label", { class: "check" }, h("input", { type: "checkbox", name: "skill", value: s.id, checked: s.id in mine }), s.name),
      h("select", { class: "input", "data-level-for": s.id }, LEVELS.map((l) => h("option", { value: l, selected: (mine[s.id] || "beginner") === l }, label(l)))))))));
  const form = onSubmit(h("form", { class: "card" }, h("h3", {}, "Your profile"),
    field({ label: "Headline", name: "headline", value: p.headline, maxlength: 120, placeholder: "e.g. Web developer and designer" }),
    field({ label: "About you", name: "bio", type: "textarea", rows: 5, value: p.bio, hint: "Your experience, what you are good at, how you work." }),
    h("div", { class: "toolbar" }, field({ label: "Experience level", name: "experience_level", type: "select", value: p.experience_level, options: opts(LEVELS) }),
      field({ label: "Availability", name: "availability", type: "select", value: p.availability, options: opts(["available", "busy", "away"]) }),
      field({ label: "Languages", name: "languages", value: p.languages, placeholder: "English, Hausa" }), field({ label: "Time zone", name: "timezone", value: p.timezone, placeholder: "Africa/Lagos" }),
      field({ label: "Country", name: "country", value: p.country })),
    field({ label: "Portfolio website", name: "portfolio_url", type: "url", value: p.portfolio_url, placeholder: "https://…" }),
    skillBox, h("button", { class: "btn btn-primary", type: "submit" }, "Save profile")),
    async (v, f) => {
      const skills = [...f.querySelectorAll("input[name=skill]:checked")].map((c) => ({ skill_id: Number(c.value), level: f.querySelector(`[data-level-for="${c.value}"]`).value }));
      await api("/workers/me", { method: "PATCH", auth: true, body: { headline: v.headline, bio: v.bio, experience_level: v.experience_level, availability: v.availability, languages: v.languages, timezone: v.timezone, country: v.country, portfolio_url: v.portfolio_url, skills } });
      toast("Profile saved."); render();
    });
  const add = onSubmit(h("form", { class: "card mt" }, h("h3", {}, "Portfolio"),
    p.portfolio.length ? h("ul", {}, p.portfolio.map((it) => h("li", {}, extLink(it.url, it.title), it.description ? " — " + it.description : "", " ",
      h("button", { class: "btn btn-danger btn-sm", type: "button", onclick: async () => { if (await act(() => api(`/workers/me/portfolio/${it.id}`, { method: "DELETE", auth: true }), "Removed.")) render(); } }, "Remove")))) : h("p", { class: "muted" }, "Add links to your best work."),
    h("div", { class: "toolbar" }, field({ label: "Title", name: "title" }), field({ label: "Link", name: "url", type: "url", placeholder: "https://…" }), field({ label: "Short description", name: "description" })),
    h("button", { class: "btn btn-ghost", type: "submit" }, "Add to portfolio")),
    async (v) => { await api("/workers/me/portfolio", { method: "POST", auth: true, body: v }); toast("Added."); render(); });
  return h("div", {}, title("Profile & Portfolio", p.verified ? "Your profile is verified." : "Complete profiles are shown to customers and used for matching."), form, add,
    h("p", { class: "muted small mt" }, link("#/worker/" + p.id, "See how customers see your profile")));
});

// ---------------------------------------------------------------- settings and account data
route("/settings", { roles: ["worker", "customer", "admin"] }, async () => {
  const kids = [title("Settings"), card(h("h3", {}, "Account"), h("dl", { class: "kv" }, h("dt", {}, "Name"), h("dd", {}, USER.full_name), h("dt", {}, "Email"), h("dd", {}, USER.email, " ", USER.email_verified ? pill("verified") : pill("pending")),
    h("dt", {}, "Account type"), h("dd", {}, label(USER.role)), h("dt", {}, "Member since"), h("dd", {}, when(USER.created_at))))];
  if (USER.role === "customer") {
    const c = (await api("/customers/me", { auth: true })).profile;
    kids.push(onSubmit(h("form", { class: "card mt" }, h("h3", {}, "Business profile"),
      field({ label: "Company name", name: "company_name", value: c.company_name }), field({ label: "About your business", name: "company_description", type: "textarea", rows: 4, value: c.company_description }),
      field({ label: "Website", name: "website", type: "url", value: c.website, placeholder: "https://…" }), field({ label: "Logo link", name: "logo_url", type: "url", value: c.logo_url, placeholder: "https://…" }),
      h("button", { class: "btn btn-primary", type: "submit" }, "Save")), async (v) => { await api("/customers/me", { method: "PATCH", auth: true, body: v }); toast("Saved."); }));
  }
  kids.push(card(h("h3", {}, "Your data"), h("p", { class: "muted small" }, "Download a copy of the personal data we hold about you."),
    h("button", { class: "btn btn-ghost", type: "button", onclick: async () => {
      const d = await act(() => api("/account/export", { auth: true }));
      if (!d) return;
      const a = h("a", { href: URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: "application/json" })), download: "skillbridge-my-data.json" });
      document.body.append(a); a.click(); a.remove();
    } }, "Download my data")));
  if (USER.role !== "admin") kids.push(onSubmit(h("form", { class: "card mt" }, h("h3", {}, "Delete account"),
    h("p", { class: "muted small" }, "This removes your personal details. Payment records are kept for accounting. You must finish or cancel active projects and jobs first."),
    field({ label: "Confirm with your password", name: "password", type: "password" }), h("button", { class: "btn btn-danger", type: "submit" }, "Delete my account")),
    async (v) => { if (!confirm("Delete your account permanently?")) return; await api("/account/delete", { method: "POST", auth: true, body: v }); Session.clear(); location.href = "/"; }));
  return h("div", {}, kids);
});
