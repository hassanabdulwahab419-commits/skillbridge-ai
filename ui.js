// UI helpers. All dynamic text goes in as text nodes, never as HTML, so user content cannot inject markup.
let CONFIG = { currency: "USD", commission_percent: 15, test_mode: true, min_payout: 5 };
let _uid = 0;

function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k === null || k === undefined || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else if (k === "checked" || k === "disabled" || k === "selected" || k === "hidden") el[k] = true;
    else el.setAttribute(k, v === true ? "" : v);
  }
  append(el, kids);
  return el;
}

const money = (n) => CONFIG.currency + " " + Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const when = (s) => (s ? new Date(s.replace(" ", "T") + "Z").toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "");
const whenTime = (s) => (s ? new Date(s.replace(" ", "T") + "Z").toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
const label = (s) => String(s || "").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "#");
const link = (href, text, props) => h("a", { href, ...props }, text);
const extLink = (href, text) => h("a", { href: safeUrl(href), target: "_blank", rel: "noopener noreferrer" }, text);

const PILL = { open: "ok", funded: "ok", completed: "ok", approved: "ok", paid: "ok", accepted: "ok", released: "ok", resolved: "ok", available: "ok", active: "info",
  in_progress: "info", submitted: "info", shortlisted: "info", processing: "info", pending: "warn", pending_review: "warn", requested: "warn", draft: "warn",
  unfunded: "warn", revision_requested: "warn", busy: "warn", disputed: "bad", rejected: "bad", cancelled: "bad", failed: "bad", refunded: "bad", suspended: "bad", withdrawn: "" };
const pill = (s) => h("span", { class: "pill " + (PILL[s] || "") }, label(s));

function card(...kids) { return h("div", { class: "card" }, ...kids); }
function empty(msg) { return h("div", { class: "empty" }, msg); }
function loading() { return h("div", { class: "loading" }, "Loading…"); }
function title(text, sub) { return h("div", { class: "mb" }, h("h1", { class: "page-title" }, text), sub ? h("p", { class: "muted", style: "margin:0" }, sub) : null); }
function chips(items) { return h("div", { class: "chips" }, (items || []).map((s) => h("span", { class: "chip" }, s.name || s))); }

function table(headers, rows) {
  if (!rows.length) return empty("Nothing here yet.");
  return h("div", { class: "table-wrap" }, h("table", {}, h("thead", {}, h("tr", {}, headers.map((x) => h("th", {}, x)))),
    h("tbody", {}, rows.map((r) => h("tr", {}, r.map((c) => h("td", {}, c)))))));
}

function toast(msg, kind = "ok") {
  document.querySelectorAll(".toast").forEach((t) => t.remove());
  const t = h("div", { class: "toast " + kind, role: "status" }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 4000);
}

function field({ label: lab, name, type = "text", value = "", placeholder, hint, options, rows, min, max, step, maxlength, required }) {
  const id = "f" + ++_uid;
  let input;
  if (type === "textarea") input = h("textarea", { class: "input", id, name, rows: rows || 4, placeholder, maxlength }, value ?? "");
  else if (type === "select") {
    input = h("select", { class: "input", id, name }, options.map((o) => h("option", { value: o.value, selected: String(o.value) === String(value) }, o.label)));
  } else input = h("input", { class: "input", id, name, type, value: value ?? "", placeholder, min, max, step, maxlength, required });
  return h("div", { class: "field" }, lab ? h("label", { for: id }, lab) : null, input, hint ? h("div", { class: "hint" }, hint) : null, h("div", { class: "field-error", "data-error-for": name }));
}

const opts = (pairs, any) => [...(any ? [{ value: "", label: any }] : []), ...pairs.map((p) => (Array.isArray(p) ? { value: p[0], label: p[1] } : { value: p, label: label(p) }))];

function formValues(form) {
  const v = {};
  new FormData(form).forEach((val, k) => { v[k] = typeof val === "string" ? val.trim() : val; });
  return v;
}

// Wraps a form submit: clears errors, disables the button, shows server errors under the right field.
function onSubmit(form, fn) {
  const banner = h("div", { class: "form-error", role: "alert" });
  form.prepend(banner);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearErrors(form);
    const btn = form.querySelector("button[type=submit]");
    const old = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.textContent = "Please wait…"; }
    try { await fn(formValues(form), form); }
    catch (err) { if (err.field && form.querySelector(`[data-error-for="${err.field}"]`)) showFieldError(form, err.field, err.message); else showFormError(form, err.message || "Something went wrong."); }
    finally { if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = old; } }
  });
  return form;
}

async function act(fn, okMsg) {
  try { const r = await fn(); if (okMsg) toast(okMsg); return r; }
  catch (e) { toast(e.message || "Something went wrong.", "bad"); return null; }
}

function pager(data, go) {
  const pages = Math.max(1, Math.ceil(data.total / data.per_page));
  if (pages <= 1) return null;
  return h("div", { class: "pager" },
    h("button", { class: "btn btn-ghost btn-sm", disabled: data.page <= 1, onclick: () => go(data.page - 1) }, "Previous"),
    h("span", { class: "muted small" }, `Page ${data.page} of ${pages}`),
    h("button", { class: "btn btn-ghost btn-sm", disabled: data.page >= pages, onclick: () => go(data.page + 1) }, "Next"));
}

function testNote() {
  return CONFIG.test_mode ? h("div", { class: "note mb" }, "Test mode: payments are recorded but no real money moves. A payment provider must be connected before launch.") : null;
}
