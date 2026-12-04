// Support ticket UI. All data comes from the REST API; every value is
// rendered with textContent (never innerHTML) so ticket text cannot inject markup.

const CATEGORIES = ["account_access", "technical_issue", "billing_question", "feature_request", "bug_report", "other"];
const PRIORITIES = ["urgent", "high", "medium", "low"];
const STATUSES = ["new", "in_progress", "waiting_customer", "resolved", "closed"];
const SOURCES = ["web_form", "email", "api", "chat", "phone"];
const DEVICES = ["desktop", "mobile", "tablet"];
const PAGE = 20;

const $ = (id) => document.getElementById(id);
const label = (v) => (v || "").replace(/_/g, " ");
const state = { offset: 0, total: 0 };

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) if (c != null) el.append(c);
  return el;
}

// ---------- API ----------
class ApiError extends Error {
  constructor(message, details = [], body = null) { super(message); this.details = details; this.body = body; }
}

async function api(path, options = {}) {
  let res;
  try {
    res = await fetch(path, options);
  } catch {
    throw new ApiError("Cannot reach the server. Is it running?");
  }
  if (res.status === 204) return null;
  let body = null;
  try { body = await res.json(); } catch { /* non-JSON body */ }
  if (!res.ok) {
    const err = body && body.error;
    throw new ApiError(err ? err.message : `Request failed (${res.status})`, (err && err.details) || [], body);
  }
  return body;
}
const json = (method, data) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });

function toast(message, kind = "ok") {
  const t = h("div", { class: `toast ${kind}` }, message);
  $("toasts").append(t);
  setTimeout(() => t.remove(), kind === "err" ? 7000 : 3500);
}
function fail(err) {
  const detail = err.details && err.details.length ? ": " + err.details.map((d) => `${d.field} - ${d.message}`).join("; ") : "";
  toast(err.message + detail, "err");
}

// ---------- List ----------
function fillSelect(sel, values) {
  for (const v of values) sel.append(h("option", { value: v }, label(v)));
}

function filters() {
  const p = new URLSearchParams({ limit: PAGE, offset: state.offset });
  for (const [key, id] of [["q", "f-q"], ["category", "f-category"], ["priority", "f-priority"], ["status", "f-status"]]) {
    const v = $(id).value.trim();
    if (v) p.set(key, v);
  }
  return p;
}

async function loadList() {
  const list = $("list");
  try {
    const data = await api(`/tickets?${filters()}`);
    state.total = data.total;
    list.replaceChildren(...(data.items.length ? data.items.map(row) : [emptyState()]));
    const from = data.total ? state.offset + 1 : 0;
    $("summary").textContent = `${data.total} ticket${data.total === 1 ? "" : "s"}`;
    $("page").textContent = data.total ? `${from}-${state.offset + data.items.length}` : "";
    $("prev").disabled = state.offset === 0;
    $("next").disabled = state.offset + PAGE >= data.total;
  } catch (e) {
    list.replaceChildren(h("div", { class: "empty" }, "Could not load tickets."));
    fail(e);
  }
}

function emptyState() {
  const filtered = ["f-q", "f-category", "f-priority", "f-status"].some((id) => $(id).value);
  return h("div", { class: "empty" }, filtered ? "No tickets match these filters." : "No tickets yet. Create one or import a file.");
}

function row(t) {
  return h("button", { class: "row", type: "button", onclick: () => openDetail(t.id) },
    h("span", { class: "subject" }, t.subject),
    h("span", { class: "badges" },
      h("span", { class: `badge p-${t.priority}` }, t.priority),
      h("span", { class: "badge" }, label(t.category)),
      h("span", { class: "badge" }, label(t.status))),
    h("span", { class: "meta" }, `${t.customer_name} · ${t.customer_email} · ${new Date(t.created_at).toLocaleString()}`));
}

let searchTimer;
function refilter() { state.offset = 0; loadList(); }

// ---------- Detail ----------
async function openDetail(id) {
  try {
    renderDetail(await api(`/tickets/${id}`));
    if (!$("dlg-detail").open) $("dlg-detail").showModal();
  } catch (e) { fail(e); }
}

function dl(pairs) {
  return h("dl", {}, pairs.filter(([, v]) => v != null && v !== "").flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, String(v))]));
}

function renderDetail(t, result) {
  const m = t.metadata || {};
  const c = t.classification;
  const root = $("detail");
  root.replaceChildren(
    h("h2", {}, t.subject),
    h("div", { class: "badges" },
      h("span", { class: `badge p-${t.priority}` }, t.priority),
      h("span", { class: "badge" }, label(t.category)),
      h("span", { class: "badge" }, label(t.status)),
      ...t.tags.map((tag) => h("span", { class: "badge" }, `#${tag}`))),
    h("p", { class: "desc" }, t.description),
    dl([
      ["Customer", `${t.customer_name} (${t.customer_id})`], ["Email", t.customer_email],
      ["Assigned to", t.assigned_to || "Unassigned"],
      ["Created", new Date(t.created_at).toLocaleString()], ["Updated", new Date(t.updated_at).toLocaleString()],
      ["Resolved", t.resolved_at ? new Date(t.resolved_at).toLocaleString() : null],
      ["ID", t.id],
    ]),
    h("div", { class: "box" }, h("h3", {}, "Metadata"),
      dl([["Source", label(m.source)], ["Browser", m.browser], ["Device", m.device_type]]),
      !m.source && !m.browser && !m.device_type ? h("span", { class: "muted" }, "None") : null),
    classificationBox(t, c, result),
    h("div", { class: "dlg-actions" },
      h("button", { class: "btn danger", type: "button", onclick: () => remove(t) }, "Delete"),
      h("button", { class: "btn", type: "button", onclick: () => classify(t.id) }, "Auto-classify"),
      h("button", { class: "btn", type: "button", onclick: () => openForm(t) }, "Edit"),
      h("button", { class: "btn primary", type: "button", "data-close": true }, "Close")));
}

function confidenceBar(value) {
  const bar = h("span");
  bar.style.width = `${Math.round(value * 100)}%`;
  return h("div", { class: "conf", role: "img", "aria-label": `confidence ${value}` }, bar);
}

function classificationBox(t, c, result) {
  const box = h("div", { class: "box" }, h("h3", {}, "Classification"));
  if (!c) {
    box.append(h("span", { class: "muted" }, "Not classified yet."));
    return box;
  }
  box.append(
    dl([["Category", label(c.category)], ["Priority", c.priority], ["Confidence", `${Math.round(c.confidence * 100)}% (${c.confidence})`]]),
    confidenceBar(c.confidence),
    dl([["Reasoning", c.reasoning], ["Keywords", c.keywords_found.join(", ") || "none"],
        ["Classified", new Date(c.classified_at).toLocaleString()],
        ["Manually set", t.manual_overrides.length ? t.manual_overrides.join(", ") : null]]));
  if (result && result.skipped_fields.length) {
    box.append(
      h("p", { class: "muted" },
        `Not applied (set manually): ${result.skipped_fields.join(", ")}. Suggested values are shown above.`),
      h("button", { class: "btn", type: "button", onclick: () => {
        if (confirm("Overwrite the manually set values with the suggestion?")) classify(t.id, true);
      } }, "Apply suggestion anyway"));
  }
  return box;
}

async function classify(id, force = false) {
  try {
    const result = await api(`/tickets/${id}/auto-classify${force ? "?force=true" : ""}`, { method: "POST" });
    renderDetail(await api(`/tickets/${id}`), result);
    toast(`Classified: ${label(result.category)} / ${result.priority} (${Math.round(result.confidence * 100)}%)`);
    loadList();
  } catch (e) { fail(e); }
}

async function remove(t) {
  if (!confirm(`Delete ticket "${t.subject}"? This cannot be undone.`)) return;
  try {
    await api(`/tickets/${t.id}`, { method: "DELETE" });
    $("dlg-detail").close();
    toast("Ticket deleted");
    loadList();
  } catch (e) { fail(e); }
}

// ---------- Form (create / edit) ----------
const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FIELDS = [
  { name: "customer_name", label: "Customer name", max: 200, req: true },
  { name: "customer_id", label: "Customer ID", max: 200, req: true },
  { name: "customer_email", label: "Customer email", type: "email", max: 254, req: true, check: (v) => EMAIL_RX.test(v) || "Enter a valid email address" },
  { name: "assigned_to", label: "Assigned to", max: 200 },
  { name: "subject", label: "Subject", max: 200, req: true, wide: true },
  { name: "description", label: "Description", area: true, min: 10, max: 2000, req: true, wide: true },
  { name: "category", label: "Category", options: CATEGORIES, auto: true },
  { name: "priority", label: "Priority", options: PRIORITIES, auto: true },
  { name: "status", label: "Status", options: STATUSES },
  { name: "tags", label: "Tags (comma separated, max 20)", check: (v) => {
      const tags = splitTags(v);
      return tags.length <= 20 && tags.every((t) => t.length <= 50) || "At most 20 tags of up to 50 characters";
    } },
  { name: "source", label: "Source", options: SOURCES, blank: true },
  { name: "device_type", label: "Device type", options: DEVICES, blank: true },
  { name: "browser", label: "Browser", max: 200 },
];
const splitTags = (v) => v.split(",").map((s) => s.trim()).filter(Boolean);
let editing = null;

function openForm(ticket) {
  editing = ticket || null;
  $("form-title").textContent = ticket ? "Edit ticket" : "New ticket";
  const grid = h("div", { class: "grid2" });
  for (const f of FIELDS) {
    let input;
    if (f.options) {
      input = h("select", { id: `in-${f.name}`, name: f.name },
        f.blank ? h("option", { value: "" }, "-") : null,
        f.auto && !ticket ? h("option", { value: "" }, "Auto (classify)") : null,
        f.options.map((o) => h("option", { value: o }, label(o))));
    } else {
      input = h(f.area ? "textarea" : "input", { id: `in-${f.name}`, name: f.name, rows: f.area ? 5 : null, type: f.area ? null : (f.type || "text"), maxlength: f.max });
    }
    grid.append(h("div", { class: "field" },
      h("label", { for: `in-${f.name}` }, f.label + (f.req ? " *" : "")), input, h("div", { class: "err", id: `err-${f.name}` })));
    if (f.wide) grid.lastChild.style.gridColumn = "1 / -1";
  }
  $("form-fields").replaceChildren(grid);
  const t = ticket || { category: "", priority: "", status: "new", tags: [], metadata: {} };
  const values = { ...t, tags: (t.tags || []).join(", "), source: t.metadata.source || "", device_type: t.metadata.device_type || "", browser: t.metadata.browser || "" };
  for (const f of FIELDS) $(`in-${f.name}`).value = values[f.name] || "";
  if ($("dlg-detail").open) $("dlg-detail").close();
  $("dlg-form").showModal();
}

function validateForm() {
  let ok = true;
  for (const f of FIELDS) {
    const v = $(`in-${f.name}`).value.trim();
    let msg = "";
    if (f.req && !v) msg = "Required";
    else if (v && f.min && v.length < f.min) msg = `At least ${f.min} characters`;
    else if (v && f.max && !f.options && f.name !== "browser" && v.length > f.max) msg = `At most ${f.max} characters`;
    else if (v && f.check) { const r = f.check(v); if (r !== true) msg = r; }
    $(`err-${f.name}`).textContent = msg;
    $(`in-${f.name}`).closest(".field").classList.toggle("invalid", !!msg);
    if (msg) ok = false;
  }
  return ok;
}

function formPayload() {
  const v = (n) => $(`in-${n}`).value.trim();
  const body = {
    customer_id: v("customer_id"), customer_name: v("customer_name"), customer_email: v("customer_email"),
    subject: v("subject"), description: v("description"),
    category: v("category"), priority: v("priority"), status: v("status"),
    assigned_to: v("assigned_to") || null, tags: splitTags(v("tags")),
    metadata: { source: v("source") || null, browser: v("browser") || null, device_type: v("device_type") || null },
  };
  // "Auto" leaves category/priority out so the server may classify them.
  for (const k of ["category", "priority"]) if (!body[k]) delete body[k];
  return body;
}

async function submitForm(ev) {
  ev.preventDefault();
  if (!validateForm()) { toast("Please fix the highlighted fields", "err"); return; }
  const body = formPayload();
  try {
    if (editing) {
      await api(`/tickets/${editing.id}`, json("PUT", body));
      toast("Ticket updated");
    } else {
      if (body.assigned_to === null) delete body.assigned_to;
      const auto = !body.category || !body.priority;  // anything left on "Auto" gets classified
      const created = await api(`/tickets${auto ? "?auto_classify=true" : ""}`, json("POST", body));
      toast("Ticket created");
      $("dlg-form").close();
      loadList();
      return openDetail(created.id);
    }
    $("dlg-form").close();
    loadList();
    openDetail(editing.id);
  } catch (e) { fail(e); }
}

// ---------- Import ----------
async function submitImport(ev) {
  ev.preventDefault();
  const file = $("import-file").files[0];
  const out = $("import-result");
  if (!file) return;
  const fd = new FormData();
  fd.append("file", file);
  const q = $("import-classify").checked ? "?auto_classify=true" : "";
  out.replaceChildren(h("p", { class: "muted" }, "Importing..."));
  try {
    const s = await api(`/tickets/import${q}`, { method: "POST", body: fd });
    showImport(s);
    toast(`Imported ${s.successful} of ${s.total} tickets`, s.failed ? "err" : "ok");
    loadList();
  } catch (e) {
    const s = e.body && e.body.summary;
    if (s) showImport(s);
    else out.replaceChildren(h("p", { class: "err-text" }, e.message));
    fail(e);
  }
}

function showImport(s) {
  $("import-result").replaceChildren(
    h("p", {}, `Total: ${s.total} · `, h("span", { class: "ok-text" }, `Successful: ${s.successful}`), " · ",
      h("span", { class: s.failed ? "err-text" : "" }, `Failed: ${s.failed}`)),
    s.errors.length ? h("ul", { class: "errlist" }, s.errors.map((e) =>
      h("li", {}, `Record ${e.record}: ` + e.errors.map((x) => `${x.field} - ${x.message}`).join("; ")))) : null);
}

// ---------- Wiring ----------
function init() {
  fillSelect($("f-category"), CATEGORIES);
  fillSelect($("f-priority"), PRIORITIES);
  fillSelect($("f-status"), STATUSES);
  for (const id of ["f-category", "f-priority", "f-status"]) $(id).addEventListener("change", refilter);
  $("f-q").addEventListener("input", () => { clearTimeout(searchTimer); searchTimer = setTimeout(refilter, 300); });
  $("f-clear").addEventListener("click", () => { for (const id of ["f-q", "f-category", "f-priority", "f-status"]) $(id).value = ""; refilter(); });
  $("prev").addEventListener("click", () => { state.offset = Math.max(0, state.offset - PAGE); loadList(); });
  $("next").addEventListener("click", () => { state.offset += PAGE; loadList(); });
  $("btn-new").addEventListener("click", () => openForm(null));
  $("btn-import").addEventListener("click", () => { $("import-result").replaceChildren(); $("import-form").reset(); $("dlg-import").showModal(); });
  $("form").addEventListener("submit", submitForm);
  $("import-form").addEventListener("submit", submitImport);
  document.addEventListener("click", (ev) => {
    const closer = ev.target.closest("[data-close]");
    if (closer) closer.closest("dialog").close();
  });
  loadList();
}
init();
