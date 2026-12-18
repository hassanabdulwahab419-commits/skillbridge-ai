// SkillBridge AI: shared frontend helpers (API client, session, form handling).
// The token lives in localStorage and is sent as a Bearer header, so the same API
// can serve the future Android and iOS apps. When the website moves to Next.js,
// prefer an httpOnly cookie plus a strict Content-Security-Policy.

const API = "/api/v1";

const Session = {
  save(token, user) {
    localStorage.setItem("sb_token", token);
    localStorage.setItem("sb_user", JSON.stringify(user));
  },
  token() { return localStorage.getItem("sb_token"); },
  user() { try { return JSON.parse(localStorage.getItem("sb_user")); } catch { return null; } },
  clear() { localStorage.removeItem("sb_token"); localStorage.removeItem("sb_user"); },
};

async function api(path, { method = "GET", body, auth = false } = {}) {
  const headers = {};
  if (body) headers["Content-Type"] = "application/json";
  if (auth && Session.token()) headers["Authorization"] = "Bearer " + Session.token();
  let res;
  try {
    res = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw { message: "Cannot reach the server. Check your connection and try again." };
  }
  let data = {};
  try { data = await res.json(); } catch { /* non-JSON response */ }
  if (!res.ok) throw { status: res.status, message: data.error || "Something went wrong.", field: data.field };
  return data;
}

function showFieldError(form, field, message) {
  const input = form.querySelector(`[name="${field}"]`);
  const slot = form.querySelector(`[data-error-for="${field}"]`);
  if (input && input.type !== "radio") input.classList.add("invalid");
  if (slot) slot.textContent = message;
}

function clearErrors(form) {
  form.querySelectorAll(".invalid").forEach((el) => el.classList.remove("invalid"));
  form.querySelectorAll("[data-error-for]").forEach((el) => (el.textContent = ""));
  const banner = form.querySelector(".form-error");
  if (banner) { banner.classList.remove("show"); banner.textContent = ""; }
}

function showFormError(form, message) {
  const banner = form.querySelector(".form-error");
  if (banner) { banner.textContent = message; banner.classList.add("show"); }
}

function redirectIfLoggedIn() {
  if (Session.token()) window.location.replace("/dashboard.html");
}

// validate(values) returns {field: message}; submit(values) returns the API response.
function wireAuthForm(form, validate, submit) {
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearErrors(form);
    const values = Object.fromEntries(new FormData(form).entries());
    const problems = validate(values);
    const first = Object.keys(problems)[0];
    if (first) {
      Object.entries(problems).forEach(([f, m]) => showFieldError(form, f, m));
      const el = form.querySelector(`[name="${first}"]`);
      if (el) el.focus();
      return;
    }
    const btn = form.querySelector("button[type=submit]");
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Please wait…";
    try {
      const data = await submit(values);
      Session.save(data.token, data.user);
      window.location.href = "/dashboard.html";
    } catch (err) {
      if (err.field) showFieldError(form, err.field, err.message);
      else showFormError(form, err.message);
      btn.disabled = false;
      btn.textContent = label;
    }
  });
}

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
