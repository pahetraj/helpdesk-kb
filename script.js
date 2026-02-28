const KEY_TICKETS = "hd_tickets_v2";
const KEY_KB = "hd_kb_v2";

const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);

function uid() {
  return (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + "_" + Math.random().toString(16).slice(2));
}
function load(key, fallback) {
  const raw = localStorage.getItem(key);
  if (!raw) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}
function save(key, val) { localStorage.setItem(key, JSON.stringify(val)); }
function escapeHtml(s) {
  return String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")
    .replaceAll('"',"&quot;").replaceAll("'","&#039;");
}
function normalizeTags(tagString) {
  const arr = String(tagString || "")
    .split(",")
    .map(t => t.trim().toLowerCase())
    .filter(Boolean);
  return [...new Set(arr)].slice(0, 12);
}
function fmtTime(ts) {
  const d = new Date(ts);
  return d.toLocaleString();
}
function age(ts) {
  const mins = Math.floor((Date.now() - ts) / 60000);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 48) return `${hrs}h`;
  return `${Math.floor(hrs/24)}d`;
}

const PRIORITY_ORDER = { Urgent: 0, High: 1, Medium: 2, Low: 3 };

// state
let tickets = load(KEY_TICKETS, []);
let kb = load(KEY_KB, []);

// nav/routes
const crumb = $("#crumb");
const subtitle = $("#subtitle");

const views = {
  tickets: $("#view-tickets"),
  kb: $("#view-kb"),
  reports: $("#view-reports")
};

$$(".nav-item").forEach(btn => {
  btn.addEventListener("click", () => {
    $$(".nav-item").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    route(btn.dataset.route);
  });
});

function route(name) {
  Object.values(views).forEach(v => v.classList.add("hidden"));
  views[name].classList.remove("hidden");

  if (name === "tickets") {
    crumb.textContent = "Tickets";
    subtitle.textContent = "Manage support requests and document resolutions.";
  } else if (name === "kb") {
    crumb.textContent = "Knowledge Base";
    subtitle.textContent = "Create articles with consistent tags and reusable fixes.";
  } else {
    crumb.textContent = "Reports";
    subtitle.textContent = "Quick metrics (status, priority, category, KB coverage).";
  }
  render();
}

// elements
const ticketForm = $("#ticketForm");
const deleteTicketBtn = $("#deleteTicketBtn");
const clearTicketBtn = $("#clearTicketBtn");
const ticketMeta = $("#ticketMeta");

const ticketSearch = $("#ticketSearch");
const statusFilter = $("#statusFilter");
const priorityFilter = $("#priorityFilter");
const sortBy = $("#sortBy");
const ticketRows = $("#ticketRows");
const ticketEmpty = $("#ticketEmpty");

const kbForm = $("#kbForm");
const deleteKbBtn = $("#deleteKbBtn");
const clearKbBtn = $("#clearKbBtn");
const kbMeta = $("#kbMeta");
const kbSearch = $("#kbSearch");
const kbGrid = $("#kbGrid");
const kbEmpty = $("#kbEmpty");

const kpiOpen = $("#kpiOpen");
const kpiInProgress = $("#kpiInProgress");
const kpiResolved = $("#kpiResolved");
const kpiSlaRisk = $("#kpiSlaRisk");

const repCategory = $("#repCategory");
const repPriority = $("#repPriority");
const repStatus = $("#repStatus");
const repCoverage = $("#repCoverage");

const exportBtn = $("#exportBtn");
const resetBtn = $("#resetBtn");
const seedBtn = $("#seedBtn");

// --- dropdown sync
function syncKbDropdown() {
  const sel = ticketForm.querySelector('[name="kbLink"]');
  const current = sel.value;

  sel.innerHTML = `<option value="">None</option>`;
  kb
    .slice()
    .sort((a,b) => a.title.localeCompare(b.title))
    .forEach(a => {
      const opt = document.createElement("option");
      opt.value = a.id;
      opt.textContent = a.title;
      sel.appendChild(opt);
    });

  if ([...sel.options].some(o => o.value === current)) sel.value = current;
}

// --- Tickets CRUD (update in place)
ticketForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const data = new FormData(ticketForm);

  const id = String(data.get("id") || "");
  const now = Date.now();

  const model = {
    id: id || uid(),
    title: String(data.get("title") || "").trim(),
    requester: String(data.get("requester") || "").trim(),
    category: String(data.get("category")),
    priority: String(data.get("priority")),
    status: String(data.get("status")),
    description: String(data.get("description") || "").trim(),
    resolution: String(data.get("resolution") || "").trim(),
    kbLink: String(data.get("kbLink") || ""),
    createdAt: now,
    updatedAt: now
  };

  if (!model.title || !model.requester || !model.description) return;

  const existing = tickets.find(t => t.id === model.id);
  if (existing) {
    model.createdAt = existing.createdAt;
    tickets = tickets.map(t => (t.id === model.id ? model : t));
  } else {
    tickets.unshift(model);
  }

  save(KEY_TICKETS, tickets);
  selectTicket(null);
  render();
});

function selectTicket(id) {
  if (!id) {
    ticketForm.reset();
    ticketForm.querySelector('[name="id"]').value = "";
    ticketForm.querySelector('[name="priority"]').value = "Medium";
    ticketForm.querySelector('[name="status"]').value = "New";
    deleteTicketBtn.disabled = true;
    ticketMeta.textContent = "";
    syncKbDropdown();
    return;
  }

  const t = tickets.find(x => x.id === id);
  if (!t) return;

  ticketForm.querySelector('[name="id"]').value = t.id;
  ticketForm.querySelector('[name="title"]').value = t.title;
  ticketForm.querySelector('[name="requester"]').value = t.requester;
  ticketForm.querySelector('[name="category"]').value = t.category;
  ticketForm.querySelector('[name="priority"]').value = t.priority;
  ticketForm.querySelector('[name="status"]').value = t.status;
  ticketForm.querySelector('[name="description"]').value = t.description;
  ticketForm.querySelector('[name="resolution"]').value = t.resolution;
  syncKbDropdown();
  ticketForm.querySelector('[name="kbLink"]').value = t.kbLink || "";

  deleteTicketBtn.disabled = false;
  ticketMeta.textContent = `Created: ${fmtTime(t.createdAt)} · Updated: ${fmtTime(t.updatedAt)}`;
}

deleteTicketBtn.addEventListener("click", () => {
  const id = ticketForm.querySelector('[name="id"]').value;
  if (!id) return;
  if (!confirm("Delete this ticket?")) return;
  tickets = tickets.filter(t => t.id !== id);
  save(KEY_TICKETS, tickets);
  selectTicket(null);
  render();
});

clearTicketBtn.addEventListener("click", () => selectTicket(null));

[ticketSearch, statusFilter, priorityFilter, sortBy].forEach(el => {
  el.addEventListener("input", render);
  el.addEventListener("change", render);
});

// --- KB CRUD (update in place)
kbForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const data = new FormData(kbForm);
  const now = Date.now();
  const id = String(data.get("id") || "");

  const model = {
    id: id || uid(),
    title: String(data.get("title") || "").trim(),
    tags: normalizeTags(data.get("tags")),
    body: String(data.get("body") || "").trim(),
    createdAt: now,
    updatedAt: now
  };

  if (!model.title || !model.body) return;

  const existing = kb.find(a => a.id === model.id);
  if (existing) {
    model.createdAt = existing.createdAt;
    kb = kb.map(a => (a.id === model.id ? model : a));
  } else {
    kb.unshift(model);
  }

  save(KEY_KB, kb);
  selectKb(null);
  render();
});

function selectKb(id) {
  if (!id) {
    kbForm.reset();
    kbForm.querySelector('[name="id"]').value = "";
    deleteKbBtn.disabled = true;
    kbMeta.textContent = "";
    return;
  }

  const a = kb.find(x => x.id === id);
  if (!a) return;

  kbForm.querySelector('[name="id"]').value = a.id;
  kbForm.querySelector('[name="title"]').value = a.title;
  kbForm.querySelector('[name="tags"]').value = a.tags.join(", ");
  kbForm.querySelector('[name="body"]').value = a.body;

  deleteKbBtn.disabled = false;
  kbMeta.textContent = `Created: ${fmtTime(a.createdAt)} · Updated: ${fmtTime(a.updatedAt)}`;
}

deleteKbBtn.addEventListener("click", () => {
  const id = kbForm.querySelector('[name="id"]').value;
  if (!id) return;
  if (!confirm("Delete this KB article?")) return;

  kb = kb.filter(a => a.id !== id);
  // unlink from tickets
  tickets = tickets.map(t => (t.kbLink === id ? { ...t, kbLink: "", updatedAt: Date.now() } : t));

  save(KEY_KB, kb);
  save(KEY_TICKETS, tickets);

  selectKb(null);
  render();
});

clearKbBtn.addEventListener("click", () => selectKb(null));
kbSearch.addEventListener("input", render);

// --- Filters & rendering
function ticketMatches(t) {
  const q = String(ticketSearch.value || "").trim().toLowerCase();
  const sf = statusFilter.value;
  const pf = priorityFilter.value;

  if (sf !== "All" && t.status !== sf) return false;
  if (pf !== "All" && t.priority !== pf) return false;

  if (!q) return true;
  const blob = `${t.title} ${t.requester} ${t.category} ${t.description} ${t.resolution}`.toLowerCase();
  return blob.includes(q);
}

function sortTickets(list) {
  const s = sortBy.value;
  if (s === "created") return list.sort((a,b) => b.createdAt - a.createdAt);
  if (s === "priority") return list.sort((a,b) => (PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]) || (b.updatedAt - a.updatedAt));
  return list.sort((a,b) => b.updatedAt - a.updatedAt);
}

function renderTicketsTable() {
  const list = sortTickets(tickets.filter(ticketMatches));
  ticketRows.innerHTML = "";

  list.forEach(t => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="titlecell">
        <div style="font-weight:850">${escapeHtml(t.title)}</div>
        <div class="muted tiny">${escapeHtml(t.category)} · ${escapeHtml(t.requester)}</div>
      </td>
      <td><span class="pill">${escapeHtml(t.status)}</span></td>
      <td><span class="pill prio-${escapeHtml(t.priority)}">${escapeHtml(t.priority)}</span></td>
      <td>${escapeHtml(t.requester)}</td>
      <td class="muted">${age(t.updatedAt)} ago</td>
    `;
    tr.addEventListener("click", () => selectTicket(t.id));
    ticketRows.appendChild(tr);
  });

  ticketEmpty.style.display = list.length ? "none" : "block";
}

function kbMatches(a) {
  const q = String(kbSearch.value || "").trim().toLowerCase();
  if (!q) return true;
  const blob = `${a.title} ${a.tags.join(" ")} ${a.body}`.toLowerCase();
  return blob.includes(q);
}

function renderKb() {
  const list = kb.filter(kbMatches).sort((a,b) => b.updatedAt - a.updatedAt);
  kbGrid.innerHTML = "";

  list.forEach(a => {
    const el = document.createElement("div");
    el.className = "kbcard";
    const tags = a.tags.slice(0,6).map(t => `<span class="pill">${escapeHtml(t)}</span>`).join("");
    el.innerHTML = `
      <h3>${escapeHtml(a.title)}</h3>
      <div class="muted small">${escapeHtml(a.body.slice(0, 140))}${a.body.length > 140 ? "..." : ""}</div>
      <div class="tags">${tags || `<span class="pill">untagged</span>`}</div>
    `;
    el.addEventListener("click", () => selectKb(a.id));
    kbGrid.appendChild(el);
  });

  kbEmpty.style.display = list.length ? "none" : "block";
}

function renderKPIs() {
  const open = tickets.filter(t => t.status === "New").length;
  const inprog = tickets.filter(t => t.status === "In Progress").length;
  const resolved = tickets.filter(t => t.status === "Resolved").length;

  const now = Date.now();
  const slaRisk = tickets.filter(t =>
    (t.priority === "High" || t.priority === "Urgent") &&
    t.status !== "Resolved" &&
    (now - t.createdAt) > 24 * 60 * 60 * 1000
  ).length;

  kpiOpen.textContent = open;
  kpiInProgress.textContent = inprog;
  kpiResolved.textContent = resolved;
  kpiSlaRisk.textContent = slaRisk;
}

function groupCount(arr, keyFn) {
  const m = new Map();
  for (const x of arr) {
    const k = keyFn(x);
    m.set(k, (m.get(k) || 0) + 1);
  }
  return [...m.entries()].sort((a,b) => b[1]-a[1]);
}

function renderReports() {
  const byCat = groupCount(tickets, t => t.category);
  const byPrio = groupCount(tickets, t => t.priority);
  const byStatus = groupCount(tickets, t => t.status);

  const linked = tickets.filter(t => t.kbLink).length;
  const coverage = tickets.length ? Math.round((linked / tickets.length) * 100) : 0;

  repCategory.innerHTML = byCat.map(([k,v]) => `<div>${escapeHtml(k)}: <strong>${v}</strong></div>`).join("") || `<div class="muted">No data.</div>`;
  repPriority.innerHTML = byPrio.map(([k,v]) => `<div>${escapeHtml(k)}: <strong>${v}</strong></div>`).join("") || `<div class="muted">No data.</div>`;
  repStatus.innerHTML = byStatus.map(([k,v]) => `<div>${escapeHtml(k)}: <strong>${v}</strong></div>`).join("") || `<div class="muted">No data.</div>`;
  repCoverage.innerHTML = `
    <div>Tickets linked to a KB article: <strong>${linked}</strong> / ${tickets.length}</div>
    <div>KB coverage: <strong>${coverage}%</strong></div>
  `;
}

function render() {
  renderKPIs();
  syncKbDropdown();
  renderTicketsTable();
  renderKb();
  renderReports();
}

// --- Export CSV
exportBtn.addEventListener("click", () => {
  const rows = [["id","createdAt","updatedAt","title","requester","category","priority","status","kbLinkTitle","description","resolution"]];
  tickets.forEach(t => {
    const kbTitle = t.kbLink ? (kb.find(a => a.id === t.kbLink)?.title || "") : "";
    rows.push([
      t.id,
      new Date(t.createdAt).toISOString(),
      new Date(t.updatedAt).toISOString(),
      t.title, t.requester, t.category, t.priority, t.status,
      kbTitle,
      t.description.replaceAll("\n"," "),
      t.resolution.replaceAll("\n"," ")
    ]);
  });
  const csv = rows.map(r => r.map(cell => `"${String(cell ?? "").replaceAll('"','""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = "tickets_export.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
});

// --- Reset
resetBtn.addEventListener("click", () => {
  if (!confirm("This will delete all local tickets and KB articles. Continue?")) return;
  tickets = [];
  kb = [];
  save(KEY_TICKETS, tickets);
  save(KEY_KB, kb);
  selectTicket(null);
  selectKb(null);
  render();
});

// --- Seed demo data
seedBtn.addEventListener("click", () => {
  const now = Date.now();

  const a1 = {
    id: uid(),
    title: "Fix Wi‑Fi connected but no internet",
    tags: ["networking","wifi","dns"],
    body:
`1) Confirm the outage scope (one device vs multiple).
2) Restart router/modem and affected device.
3) Run: ipconfig /flushdns
4) Set DNS to 1.1.1.1 and 8.8.8.8 (test).
5) Update Wi‑Fi adapter driver and re-check.`,
    createdAt: now - 1000 * 60 * 60 * 20,
    updatedAt: now - 1000 * 60 * 60 * 2
  };

  const a2 = {
    id: uid(),
    title: "Password reset + access verification",
    tags: ["account","password","access"],
    body:
`1) Verify user identity (policy).
2) Reset password and force change at next login.
3) Confirm email/VPN/app access after reset.
4) Enroll MFA if required.
5) Document outcome and link this article.`,
    createdAt: now - 1000 * 60 * 60 * 12,
    updatedAt: now - 1000 * 60 * 60 * 1
  };

  kb = [a1, a2, ...kb];
  save(KEY_KB, kb);

  tickets = [
    {
      id: uid(),
      title: "VPN not connecting (Error 809)",
      requester: "user@company.com",
      category: "Networking",
      priority: "High",
      status: "New",
      description: "Windows 11 client. Error 809 started today. Home network.",
      resolution: "",
      kbLink: "",
      createdAt: now - 1000 * 60 * 60 * 27,
      updatedAt: now - 1000 * 60 * 60 * 27
    },
    {
      id: uid(),
      title: "Password reset request",
      requester: "employee@company.com",
      category: "Account",
      priority: "Medium",
      status: "Resolved",
      description: "User cannot sign in after restart; forgot password.",
      resolution: "Reset password, verified login, confirmed access, enabled MFA.",
      kbLink: a2.id,
      createdAt: now - 1000 * 60 * 60 * 8,
      updatedAt: now - 1000 * 60 * 60 * 1
    },
    {
      id: uid(),
      title: "Wi‑Fi connected but no internet",
      requester: "frontdesk@company.com",
      category: "Networking",
      priority: "Urgent",
      status: "In Progress",
      description: "Front desk cannot access web apps; impacts customers.",
      resolution: "Flushed DNS, changed DNS, reconnected adapter. Monitoring.",
      kbLink: a1.id,
      createdAt: now - 1000 * 60 * 60 * 3,
      updatedAt: now - 1000 * 60 * 30
    }
  ].concat(tickets);

  save(KEY_TICKETS, tickets);

  selectTicket(null);
  selectKb(null);
  render();
  alert("Seeded demo tickets + KB articles.");
});

// init
function init() {
  route("tickets");
  selectTicket(null);
  selectKb(null);
  render();
}
init();
