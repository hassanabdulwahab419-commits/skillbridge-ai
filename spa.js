// Single-page shell: hash router, navigation per role (PRD 8.5 / 8.6 / 6.4), notification bell.
const ROUTES = [];
const cleanups = [];          // functions to run when leaving a page (timers etc.)
let USER = null;
let renderId = 0;

function route(path, o, fn) {
  const keys = [];
  const re = new RegExp("^" + path.replace(/:([a-z]+)/g, (_, k) => { keys.push(k); return "([^/]+)"; }) + "$");
  ROUTES.push({ path, re, keys, o: o || {}, fn });
}

const NAV = {
  worker: [["/overview", "Overview"], ["/jobs", "Find Work"], ["/applications", "My Applications"], ["/projects", "My Projects"], ["/messages", "Messages"],
           ["/assistant", "AI Assistant"], ["/portfolio", "Profile & Portfolio"], ["/saved", "Saved Jobs"], ["/earnings", "Earnings"], ["/settings", "Settings"]],
  customer: [["/overview", "Overview"], ["/post-job", "Post a Job"], ["/my-jobs", "My Jobs"], ["/workers", "Find Workers"], ["/applications", "Applications"],
             ["/projects", "Projects"], ["/messages", "Messages"], ["/payments", "Payments"], ["/settings", "Settings"]],
  admin: [["/overview", "Overview"], ["/users", "Users"], ["/admin-jobs", "Jobs"], ["/disputes", "Disputes"], ["/transactions", "Transactions"],
          ["/payouts", "Payouts"], ["/ai", "AI Management"], ["/reports", "Reports"], ["/audit", "Audit Log"], ["/settings", "Settings"]],
};

function parseHash() {
  const raw = location.hash.slice(1) || "/overview";
  const [p, q] = raw.split("?");
  return { path: p || "/overview", query: Object.fromEntries(new URLSearchParams(q || "")) };
}

function go(path, query) {
  const q = query ? Object.fromEntries(Object.entries(query).filter(([, v]) => v !== "" && v != null)) : {};
  const next = path + (Object.keys(q).length ? "?" + new URLSearchParams(q) : "");
  if (location.hash.slice(1) === next) render(); else location.hash = next;
}

function onLeave(fn) { cleanups.push(fn); }

function setNav(current) {
  const side = document.getElementById("side");
  const app = document.getElementById("app");
  if (!USER) { app.classList.remove("app"); side.hidden = true; return; }
  app.classList.add("app"); side.hidden = false;
  const items = NAV[USER.role];
  const active = items.find(([p]) => current === p || (p !== "/overview" && current.startsWith(p + "/")))?.[0] || (current.startsWith("/job/") || current.startsWith("/jobs") ? "/jobs" : null);
  side.replaceChildren(h("nav", { "aria-label": "Dashboard" }, items.map(([p, lab]) =>
    h("a", { href: "#" + p, class: p === active ? "active" : "", ...(p === active ? { "aria-current": "page" } : {}) }, lab))));
}

function setHeader() {
  const right = document.getElementById("nav-right");
  if (!USER) {
    right.replaceChildren(h("a", { class: "btn btn-ghost", href: "/login.html" }, "Log in"), h("a", { class: "btn btn-primary", href: "/register.html" }, "Sign up"));
    return;
  }
  right.replaceChildren(
    h("a", { href: "#/notifications", class: "btn btn-ghost bell", "aria-label": "Notifications" }, "🔔", h("span", { class: "count", id: "bell-count", hidden: true }, "0")),
    h("button", { class: "btn btn-ghost", type: "button", onclick: logout }, "Log out"));
}

async function logout() {
  try { await api("/auth/logout", { method: "POST", auth: true }); } catch { /* token may already be invalid */ }
  Session.clear();
  location.href = "/login.html";
}

async function refreshBell() {
  if (!USER) return;
  try {
    const d = await api("/notifications", { auth: true });
    const b = document.getElementById("bell-count");
    if (b) { b.textContent = d.unread > 9 ? "9+" : d.unread; b.hidden = !d.unread; }
  } catch { /* ignore */ }
}

function renderBanner(devLink) {
  const b = document.getElementById("banner");
  b.replaceChildren();
  if (!USER || USER.email_verified || USER.role === "admin") return;
  const msg = h("span", {}, "Please verify your email address to post jobs, apply, fund projects and withdraw money.");
  const box = h("div", { class: "banner", role: "status" }, msg);
  const btn = h("button", { class: "btn btn-primary btn-sm", type: "button" }, "Resend verification link");
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    try {
      const d = await api("/auth/resend-verification", { method: "POST", auth: true });
      msg.textContent = d.already_verified ? "Your email is already verified." : "A new verification link has been sent.";
      if (d.dev_verification_url) addDevLink(box, d.dev_verification_url);
    } catch (e) { msg.textContent = e.message; }
    btn.disabled = false;
  });
  box.append(btn);
  if (devLink) addDevLink(box, devLink);
  b.append(box);
}

function addDevLink(box, url) {
  box.querySelector(".dev-link")?.remove();
  box.append(h("div", { class: "dev-link" }, "Development mode: email sending is not connected. Open this link to verify: ", h("a", { href: url }, url)));
}

async function render() {
  const my = ++renderId;
  cleanups.splice(0).forEach((f) => { try { f(); } catch { /* ignore */ } });
  const { path, query } = parseHash();
  let r = null, params = {};
  for (const cand of ROUTES) {
    const m = cand.re.exec(path);
    if (m) { r = cand; cand.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1]))); break; }
  }
  if (!r) { go("/overview"); return; }
  if (!USER && !r.o.public) { location.replace("/login.html"); return; }
  if (USER && r.o.roles && !r.o.roles.includes(USER.role)) { go("/overview"); return; }
  setNav(path);
  const view = document.getElementById("view");
  view.replaceChildren(loading());
  try {
    const node = await r.fn({ params, query, user: USER, path });
    if (my !== renderId) return;
    view.replaceChildren(node);
    window.scrollTo(0, 0);
    document.getElementById("view").focus({ preventScroll: true });
  } catch (e) {
    if (my !== renderId) return;
    if (e.status === 401) { Session.clear(); location.replace("/login.html"); return; }
    view.replaceChildren(card(h("h3", {}, "Could not load this page"), h("p", {}, e.message || "Unexpected error."),
      h("button", { class: "btn btn-primary", type: "button", onclick: render }, "Try again")));
  }
  refreshBell();
}

async function boot() {
  try { CONFIG = await api("/config"); } catch { /* defaults */ }
  document.getElementById("testbar").hidden = !(CONFIG.test_mode && Session.token());
  if (Session.token()) {
    try {
      USER = (await api("/auth/me", { auth: true })).user;
      Session.save(Session.token(), USER);
    } catch (e) {
      if (e.status === 401) Session.clear();
      else { document.getElementById("view").replaceChildren(card(h("p", {}, e.message))); return; }
    }
  }
  document.getElementById("testbar").hidden = !(CONFIG.test_mode && USER);
  setHeader();
  const devLink = sessionStorage.getItem("sb_dev_verify");
  sessionStorage.removeItem("sb_dev_verify");
  renderBanner(devLink);
  window.addEventListener("hashchange", render);
  if (USER) setInterval(refreshBell, 60000);
  render();
}
