const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const pretty = (value) =>
  String(value ?? "")
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
const closed = (r) => ["COMPLETED", "CANCELLED"].includes(r.status);
const fmtTime = (value) =>
  new Date(value).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
const roleLabels = {
  ADMIN: "Dispatch administrator",
  USER: "Patient or caller",
  DRIVER: "Ambulance driver",
  HOSPITAL: "Hospital team",
};
const nextStatus = {
  ASSIGNED: "ACCEPTED",
  ACCEPTED: "EN_ROUTE",
  EN_ROUTE: "AT_SCENE",
  AT_SCENE: "TRANSPORTING",
  TRANSPORTING: "COMPLETED",
};
const nextLabel = {
  ACCEPTED: "Accept assignment",
  EN_ROUTE: "Start response",
  AT_SCENE: "Arrived at pickup",
  TRANSPORTING: "Start hospital transfer",
  COMPLETED: "Complete handover",
};
const paths = {
  overview: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  requests: "M6 3h12v18H6zM9 7h6M9 11h6M9 15h4",
  ambulances: "M2 8h12v10H2zM14 11h4l4 4v3h-8M5 18v2M18 18v2M5 12h6M8 9v6",
  hospitals: "M4 21V5h16v16M9 21v-5h6v5M9 10h6M12 7v6",
  users:
    "M16 21v-2a5 5 0 0 0-10 0v2M11 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8M17 4a4 4 0 0 1 0 7M19 16a5 5 0 0 1 3 5",
  project: "M5 3h11l3 3v15H5zM9 9h6M9 13h6M9 17h3",
  person: "M5 21v-2a7 7 0 0 1 14 0v2M12 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8",
  help: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20M9.5 9a2.5 2.5 0 1 1 4 2c-1 .6-1.5 1.1-1.5 3M12 17h.01",
  menu: "M3 6h18M3 12h18M3 18h18",
  close: "m6 6 12 12M18 6 6 18",
  logout: "M10 4H4v16h6M10 12h11m-4-4 4 4-4 4",
  refresh: "M20 7v5h-5M4 17v-5h5M5 9a8 8 0 0 1 13-4l2 3M4 16l2 3a8 8 0 0 0 13-4",
  fit: "M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5",
  search: "M10.5 3a7.5 7.5 0 1 0 0 15 7.5 7.5 0 1 0 0-15M16 16l5 5",
  clock: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20M12 6v6l4 2",
  check: "M3 12l6 6L21 6",
  route: "M4 5h11a3.5 3.5 0 0 1 0 7H8a3.5 3.5 0 0 0 0 7h12m-3-3 3 3-3 3",
  arrow: "M4 12h15m-6-6 6 6-6 6",
  bed: "M3 3v17m0-5h18v5M3 8h5v7m0-6h9a4 4 0 0 1 4 4v2",
};
const icon = (name) =>
  `<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${paths[name]}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
$$("[data-ui-icon]").forEach((el) => { el.innerHTML = icon(el.dataset.uiIcon); });

// Keep focused controls in place when a poll returns the same information.
const lastMarkup = new WeakMap();
function setMarkup(el, html) {
  if (lastMarkup.get(el) === html) return;
  el.innerHTML = html;
  lastMarkup.set(el, html);
}
let config,
  user,
  data,
  csrf,
  map,
  markers,
  routeLayer,
  routeRequestId,
  routeToHospital,
  pollTimer,
  toastTimer;
let demoWorkspace, demoInvitation;
let page = "overview",
  filter = "active",
  search = "",
  registering = false,
  refreshing = false,
  selectedRequest = null,
  accounts = [];
let watchId = null,
  lastGpsSent = 0,
  gpsMessage = "Location sharing is off.",
  seenIds = new Set(),
  firstSnapshot = true,
  modalType = "";
const requestId = () =>
  crypto.randomUUID
    ? crypto.randomUUID()
    : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
        (
          c ^
          (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))
        ).toString(16),
      );
function toast(message, error = false) {
  const t = $("#toast");
  t.textContent = message;
  t.classList.toggle("error", error);
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 6000);
}
async function token() {
  const r = await fetch("/api/auth/csrf", { credentials: "same-origin" });
  if (!r.ok) throw new Error("Cannot establish a session. Refresh to retry.");
  csrf = await r.json();
}
async function api(url, options = {}) {
  const method = options.method || "GET";
  const headers = { Accept: "application/json", ...options.headers };
  const enteringDemo = config?.hostedDemo && ["/auth/login", "/auth/register"].includes(url);
  if (enteringDemo && demoInvitation) headers["X-Demo-Workspace"] = demoInvitation;
  if (method !== "GET") {
    if (!csrf) await token();
    headers[csrf.headerName] = csrf.token;
  }
  let body = options.body;
  if (body && !(body instanceof URLSearchParams)) {
    body = JSON.stringify(body);
    headers["Content-Type"] = "application/json";
  }
  const response = await fetch("/api" + url, {
    ...options,
    method,
    headers,
    body,
    credentials: "same-origin",
    cache: "no-store",
  });
  const text = await response.text();
  let result;
  try {
    result = text ? JSON.parse(text) : null;
  } catch {
    result = null;
  }
  if (!response.ok) {
    if (enteringDemo && response.status === 410) {
      demoInvitation = null;
      history.replaceState(null, "", location.pathname + location.search);
      throw new Error("This shared demo has expired. Select a role again to start a fresh trip.");
    }
    if (response.status === 401 && user) showAuth();
    throw new Error(
      result?.message ||
        `Request failed (${response.status}). Please try again.`,
    );
  }
  const workspace = response.headers.get("X-Demo-Workspace");
  if (workspace) demoWorkspace = workspace;
  if (enteringDemo && demoInvitation) {
    demoInvitation = null;
    history.replaceState(null, "", location.pathname + location.search);
  }
  return result;
}
function showAuth() {
  clearInterval(pollTimer);
  mapSnapshot = null;
  navigationId = null;
  stopGps();
  user = null;
  data = null;
  csrf = null;
  accounts = [];
  seenIds.clear();
  firstSnapshot = true;
  selectedRequest = null;
  for (const id of ["stats","context-panel","coordination-body","directory-panel","request-rows"]) setMarkup($("#" + id), "");
  $("#requests-empty").hidden = true;
  $("#request-count").textContent = "0";
  closeMenu();
  $("#modal").close();
  authMode(false);
  document.title = "Smart Ambulance · Emergency coordination";
  clearRoute();
  if (document.querySelector("#navigation-trip")) document.querySelector("#navigation-trip").hidden=true;
  if (map) {
    map.remove();
    map = null;
    markers = null;
  }
  $("#app-screen").hidden = true;
  $("#auth-screen").hidden = false;
  $("#boot").hidden = true;
}
function passwordVisible(visible) {
  $("#auth-password").type = visible ? "text" : "password";
  const button = $("#toggle-password");
  button.textContent = visible ? "Hide" : "Show";
  button.setAttribute("aria-label", visible ? "Hide password" : "Show password");
  button.setAttribute("aria-pressed", String(visible));
}
$("#toggle-password").onclick = () => passwordVisible($("#auth-password").type === "password");
function authMode(register) {
  registering = register;
  $("#name-field").hidden = !register;
  $("#auth-name").required = register;
  const password = $("#auth-password");
  password.minLength = register ? 10 : 1;
  password.autocomplete = register ? "new-password" : "current-password";
  if (register) password.setAttribute("aria-describedby", "password-hint");
  else password.removeAttribute("aria-describedby");
  $("#password-hint").hidden = !register;
  passwordVisible(false);
  $("#auth-title").textContent = register ? "Create a user account" : "Sign in";
  $("#auth-subtitle").textContent = register ? "Request an ambulance for yourself or someone else." : "Open your Smart Ambulance workspace.";
  $("#auth-submit").textContent = register ? "Create account →" : "Sign in to workspace →";
  for (const [button, selected] of [[$("#signin-tab"), !register], [$("#register-tab"), register]]) {
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  }
  $("#auth-error").hidden = true;
}
$("[data-account-guide]").onclick = () => {
  const roles = [
    ["person", "Patient or caller", "Choose Create user account. You can request an ambulance and follow the trip."],
    ["ambulances", "Ambulance driver", "Ask your project administrator for a driver account and a vehicle assignment. Sign in here to see your trips."],
    ["hospitals", "Hospital team", "Ask your project administrator for an account linked to your hospital. Sign in here to review arrivals and update bed availability."],
    ["overview", "Dispatch administrator", "Sign in with your administrator account. In People & access, choose Add person to give a driver or hospital team access."],
  ];
  modal("Account guide", `<div class="guide-list">${roles.map(([symbol, name, help]) =>
    `<div>${icon(symbol)}<dl><dt>${name}</dt><dd>${help}</dd></dl></div>`).join("")}</div>`, "guide");
};

const mobileLayout = matchMedia("(max-width: 960px)");
const drawer = $("#nav-drawer");
const sidebar = $("#workspace-sidebar");
function closeMenu() {
  if (drawer.open) drawer.close();
}
function positionSidebar() {
  if (mobileLayout.matches) drawer.append(sidebar);
  else {
    closeMenu();
    drawer.before(sidebar);
  }
}
mobileLayout.addEventListener("change", positionSidebar);
positionSidebar();
const stackedLayout = matchMedia("(max-width: 740px)");
const deskPanel = $(".coordination");
function positionDesk() {
  if (stackedLayout.matches) $("#stats").before(deskPanel);
  else $("#overview").append(deskPanel);
}
stackedLayout.addEventListener("change", positionDesk);
positionDesk();
$("#menu-toggle").onclick = () => {
  drawer.showModal();
  document.body.classList.add("menu-open");
  $("#menu-toggle").setAttribute("aria-expanded", "true");
  $("#drawer-close").focus();
};
$("#drawer-close").onclick = closeMenu;
drawer.addEventListener("close", () => {
  document.body.classList.remove("menu-open");
  $("#menu-toggle").setAttribute("aria-expanded", "false");
});
drawer.addEventListener("click", (event) => {
  if (event.target === drawer) {
    const rect = drawer.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY > rect.bottom) closeMenu();
  }
});
$("#signin-tab").onclick = () => authMode(false);
$("#register-tab").onclick = () => authMode(true);
$("#auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("#auth-submit").disabled = true;
  $("#auth-submit").textContent = registering ? "Creating account…" : "Signing in…";
  $("#auth-error").hidden = true;
  try {
    await token();
    const email = $("#auth-email").value.trim(),
      password = $("#auth-password").value;
    if (registering)
      await api("/auth/register", {
        method: "POST",
        body: { name: $("#auth-name").value.trim(), email, password },
      });
    await api("/auth/login", {
      method: "POST",
      body: new URLSearchParams({ email, password }),
    });
    await token();
    user = await api("/auth/me");
    $("#auth-password").value = "";
    passwordVisible(false);
    await startApp();
  } catch (e) {
    $("#auth-error").textContent = e.message;
    $("#auth-error").hidden = false;
  } finally {
    $("#auth-submit").disabled = false;
    $("#auth-submit").textContent = registering ? "Create account →" : "Sign in to workspace →";
  }
});
$$("[data-demo]").forEach(
  (button) =>
    (button.onclick = () => {
      authMode(false);
      $("#auth-email").value = button.dataset.demo + "@demo.local";
      $("#auth-password").value = "DemoPass123!";
      $("#auth-form").requestSubmit();
    }),
);
$("#logout").onclick = async () => {
  try {
    await api("/auth/logout", { method: "POST" });
    history.replaceState(null, "", location.pathname + location.search);
    showAuth();
    $("#auth-email").focus();
  } catch (e) {
    toast(e.message, true);
  }
};
$("#refresh").onclick = () => refresh(true);
$("#share-demo").onclick = () => {
  if (!demoWorkspace) return;
  const url = new URL("/", location.origin);
  url.hash = "demo=" + demoWorkspace;
  modal("Share this demo", `<p>Open this link in another browser or on a classmate’s device and select a role. Anyone with the link can use this fictional workspace.</p><label for="demo-link">Demo link</label><input id="demo-link" class="form-control" readonly value="${esc(url.href)}"><button type="button" id="copy-demo" class="btn btn-primary mt-3">Copy link</button>`);
  $("#copy-demo").onclick = async () => {
    $("#demo-link").select();
    try {
      await navigator.clipboard.writeText(url.href);
      toast("Demo link copied.");
    } catch {
      toast("The link is selected. Use your device’s copy command.");
    }
  };
};
$("#close-modal").onclick = () => $("#modal").close();
$("#modal").addEventListener("close", () => {
  modalType = "";
  selectedRequest = null;
});
$("#request-search").oninput = (e) => {
  search = e.target.value.trim().toLowerCase();
  renderRequests();
};
$("#request-filters").onclick = (e) => {
  const button = e.target.closest("[data-filter]");
  if (!button) return;
  filter = button.dataset.filter;
  renderRequests();
};
function modal(title, body, type = "form") {
  modalType = type;
  $("#modal-title").textContent = title;
  lastMarkup.delete($("#modal-body"));
  setMarkup($("#modal-body"), body);
  if (!$("#modal").open) $("#modal").showModal();
}
const listTitles = {
  USER: "My requests", ADMIN: "Emergency requests", DRIVER: "My assignments", HOSPITAL: "Incoming patients",
};
function navItems() {
  const items = [["overview", "Overview"], ["requests", listTitles[user.role]]];
  if (user.role === "ADMIN") items.push(["ambulances", "Ambulances"]);
  items.push(["hospitals", "Hospitals"]);
  if (user.role === "ADMIN") items.push(["users", "People & access"]);
  items.push(["project", "Project guide"]);
  return items;
}
const hashPage = () => /^#\/([a-z]+)$/.exec(location.hash)?.[1];
window.addEventListener("hashchange", () => {
  if (user && (hashPage() || !location.hash)) navigate(hashPage() || "overview", true);
});
sidebar.addEventListener("click", (event) => {
  const link = event.target.closest("a[href^='#/']");
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigate(link.hash.slice(2), true);
});
async function startApp() {
  page = navItems().some(([id]) => id === hashPage()) ? hashPage() : "overview";
  filter = "active";
  search = "";
  $("#request-search").value = "";
  firstSnapshot = true;
  $("#auth-screen").hidden = true;
  $("#boot").hidden = false;
  $("#share-demo").hidden = !config.hostedDemo;
  $("#profile-name").textContent = user.name;
  $("#profile-role").textContent = roleLabels[user.role];
  $("#role-chip").textContent = roleLabels[user.role];
  $("#requests-title").textContent = listTitles[user.role];
  $("#avatar").textContent = user.name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
  $("#workspace-label").textContent = config.demo ? "Kavali · Demo workspace" : "Workspace";
  $("#navigation").innerHTML = navItems().map(([id, label]) =>
    `<a class="nav-item" href="#/${id}" data-page="${id}">${icon(id)}<span>${esc(label)}</span></a>`).join("");
  await refresh();
  if (!user) return;
  $("#boot").hidden = true;
  $("#app-screen").hidden = false;
  navigate(page);
  clearInterval(pollTimer);
  pollTimer = setInterval(() => {
    if (!document.hidden) refresh();
  }, config.pollIntervalMs);
}
async function refresh(manual = false) {
  if (refreshing || !user) return;
  refreshing = true;
  try {
    data = await api("/dashboard");
    user = data.user;
    $("#workspace-error").hidden = true;
    $("#sync-label").innerHTML = '<span class="status-dot"></span>Connected';
    $("#footer-time").textContent =
      "Last synced " +
      new Date(data.serverTime).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
    const active = data.requests.filter((r) => !closed(r));
    if (!firstSnapshot) {
      const added = active.filter((r) => !seenIds.has(r.id));
      if (added.length)
        toast(
          `${added.length} new request${added.length > 1 ? "s" : ""} in your workspace.`,
        );
    }
    data.requests.forEach((r) => seenIds.add(r.id));
    firstSnapshot = false;
    renderStats();
    renderContext();
    renderRequests();
    renderDesk();
    renderDirectory();
    if (map) updateMap();
    if (navigationId !== null) void refreshNavigation();
    if (modalType === "detail" && selectedRequest)
      await openDetail(selectedRequest, false);
    if (manual) toast("Workspace updated.");
  } catch (e) {
    if (user) {
      $("#workspace-error").textContent = "Updates paused: " + e.message;
      $("#workspace-error").hidden = false;
      $("#sync-label").textContent = "Connection interrupted";
    }
  } finally {
    refreshing = false;
  }
}
function navigate(next, focusHeading = false) {
  const requested = navItems().find(([id]) => id === next);
  const [id, label] = requested || ["overview", "Overview"];
  const changed = page !== id;
  page = id;
  if (location.hash !== "#/" + id) {
    if (!requested || !hashPage()) history.replaceState(null, "", "#/" + id);
    else history.pushState(null, "", "#/" + id);
  }
  closeMenu();
  $("#breadcrumb").textContent = label;
  $$("[data-page]").forEach((link) => {
    const current = link.dataset.page === page;
    link.classList.toggle("active", current);
    if (current) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  const overview = page === "overview", requests = page === "requests";
  $("#overview").hidden = !overview;
  deskPanel.hidden = !overview;
  $("#stats").hidden = !overview;
  $("#requests-panel").hidden = !(overview || requests);
  $("#directory-panel").hidden = overview || requests;
  const overviewText = {
    USER: ["My ambulance requests", "Request an ambulance and follow your crew from pickup to hospital."],
    DRIVER: ["My ambulance assignments", "Review your next pickup, share your location and update the trip."],
    HOSPITAL: ["Hospital arrivals", "Review incoming patients and let crews know when your team is ready."],
    ADMIN: ["Dispatch overview", "Monitor active requests, available crews and receiving hospitals."],
  };
  const sections = {
    overview: overviewText[user.role],
    requests: [label, "Search by patient, pickup, vehicle, hospital or request number."],
    ambulances: ["Ambulance fleet", "Manage vehicles, drivers and availability."],
    hospitals: ["Hospital network", "Find receiving facilities and see how many beds are available."],
    users: ["People & access", "Create staff accounts and manage who can use the workspace."],
    project: ["Project guide", "How requests, routing and the four roles work together."],
  };
  const [title, description] = sections[page];
  $("#page-title").textContent = title;
  $("#page-description").textContent = description;
  document.title = title + " · Smart Ambulance";
  if (focusHeading) {
    $("#page-title").focus({ preventScroll: true });
    if (changed) window.scrollTo(0, 0);
  }
  renderActions();
  renderContext();
  renderDirectory();
  if (overview) {
    initMap();
    setTimeout(() => map?.invalidateSize(), 40);
  }
}
function renderActions() {
  let buttons = "";
  if (["overview", "requests"].includes(page)) {
    if (user.role === "ADMIN")
      buttons +=
        `<button class="btn btn-light" data-action="dispatch">${icon("refresh")}Retry waiting queue</button>`;
    if (["USER", "ADMIN"].includes(user.role))
      buttons +=
        '<button class="btn btn-primary" data-action="request">+ New request</button>';
  }
  if (
    user.role === "ADMIN" &&
    ["ambulances", "hospitals", "users"].includes(page)
  )
    buttons += `<button class="btn btn-primary" data-action="add-${page}">+ Add ${page === "users" ? "person" : page === "hospitals" ? "hospital" : "ambulance"}</button>`;
  setMarkup($("#page-actions"), buttons);
}
function renderStats() {
  if (!data) return;
  const active = data.requests.filter((r) => !closed(r));
  const count = (status) => active.filter((r) => r.status === status).length;
  const completed = data.requests.filter((r) => r.status === "COMPLETED").length;
  const ready = active.filter((r) => r.hospitalReady).length;
  let metrics;
  switch (user.role) {
    case "DRIVER":
      metrics = [
        ["Active trips", active.length, "Assigned to you", "ambulances"],
        ["To accept", count("ASSIGNED"), "New assignments", "clock"],
        ["Transferring", count("TRANSPORTING"), "On the way to hospital", "route"],
        ["Handovers", completed, "Completed trips", "check"],
      ];
      break;
    case "HOSPITAL":
      metrics = [
        ["Incoming patients", active.length, "Assigned to your hospital", "ambulances"],
        ["Team ready", ready, "Acknowledged arrivals", "check"],
        ["Available beds", data.hospitals.find((h) => h.id === user.hospitalId)?.availableBeds ?? 0, "Open for new requests", "bed"],
        ["Handovers", completed, "Completed admissions", "hospitals"],
      ];
      break;
    case "USER":
      metrics = [
        ["Active requests", active.length, "Currently in progress", "requests"],
        ["Crew assigned", active.filter((r) => r.ambulanceId).length, "Ambulance allocated", "ambulances"],
        ["Hospital ready", ready, "Receiving team confirmed", "hospitals"],
        ["Completed", completed, "Past handovers", "check"],
      ];
      break;
    default:
      metrics = [
        ["Active requests", active.length, "Responses in progress", "requests"],
        ["Available crews", data.ambulances.filter((a) => a.status === "AVAILABLE").length, "Ready for dispatch", "ambulances"],
        ["Waiting", count("REQUESTED"), "Awaiting assignment", "clock"],
        ["Completed", completed, "Patient handovers", "check"],
      ];
  }
  setMarkup($("#stats"), metrics.map(([label, value, note, symbol]) =>
    `<article class="stat"><div class="stat-label"><span class="stat-icon">${icon(symbol)}</span>${label}</div><strong>${value}</strong><small>${note}</small></article>`).join(""));
}
function renderContext() {
  const el = $("#context-panel");
  if (!data || !["overview", "requests"].includes(page) || !["DRIVER","HOSPITAL"].includes(user.role)) {
    el.hidden = true;
    return;
  }
  if (user.role === "DRIVER") {
    const vehicle = data.ambulances.find((a) => a.driverId === user.id);
    el.hidden = false;
    const availability = vehicle && vehicle.status !== "ASSIGNED" ? `<button class="btn btn-light" data-action="availability" data-status="${vehicle.status === "AVAILABLE" ? "OFFLINE" : "AVAILABLE"}">Go ${vehicle.status === "AVAILABLE" ? "offline" : "available"}</button>` : "";
    setMarkup(el, `<div class="context-card"><div><h2>${vehicle ? esc(vehicle.code) + " · " + pretty(vehicle.status) : "Waiting for a vehicle"}</h2><p class="muted">${vehicle ? "Keep this page open while sharing your location." : "Ask your administrator to assign you an ambulance."}</p><p class="gps-status">${esc(gpsMessage)}</p></div>${vehicle ? `<div class="context-actions"><button class="btn btn-primary" data-action="gps">${watchId === null ? "Start GPS sharing" : "Stop GPS sharing"}</button>${availability}</div>` : ""}</div>`);
  } else if (user.role === "HOSPITAL") {
    const hospital = data.hospitals.find((h) => h.id === user.hospitalId);
    if (!hospital) { el.hidden = true; return; }
    el.hidden = false;
    setMarkup(el, `<div class="context-card"><div><h2>${esc(hospital.name)}</h2><p class="muted">${hospital.accepting ? "Accepting new patients" : "New admissions paused"} · ${hospital.availableBeds} available beds</p></div><button class="btn btn-primary" data-action="capacity">Update capacity</button></div>`);
  }
}
const reference = (id) => "REQ-" + String(id).padStart(4, "0");
function renderDesk() {
  if (!data) return;
  const active = data.requests.filter((r) => !closed(r));
  let target = active[0];
  let title, description, action;
  switch (user.role) {
    case "ADMIN": {
      const priority = { CRITICAL: 0, URGENT: 1, ROUTINE: 2 };
      const waiting = active.filter((r) => r.status === "REQUESTED").sort((a, b) =>
        priority[a.urgency] - priority[b.urgency] || Date.parse(a.createdAt) - Date.parse(b.createdAt));
      target = waiting[0] || target;
      title = waiting.length ? "Next waiting request" : target ? "Latest active response" : "Your queue is clear";
      description = target ? `${reference(target.id)} · ${target.patientName} · ${target.address}` : "New requests will appear here when a caller submits one.";
      action = "Review request";
      break;
    }
    case "DRIVER":
      target = active.find((r) => r.status === "ASSIGNED") || target;
      title = target ? (nextLabel[nextStatus[target.status]] || "Review your trip") : "No assigned trips";
      description = target ? `${reference(target.id)} · ${target.status === "TRANSPORTING" ? "Receiving hospital: " + target.hospitalName : "Pickup: " + target.address}` : "Your next pickup will appear here when dispatch assigns your vehicle.";
      action = "Open trip";
      break;
    case "HOSPITAL":
      target = active.find((r) => !r.hospitalReady) || target;
      title = target ? (target.hospitalReady ? "Track an incoming patient" : "Confirm your team is ready") : "No incoming patients";
      description = target ? `${reference(target.id)} · ${target.patientName} · ${target.ambulanceCode || "Crew pending"}` : "Assigned arrivals will appear here. Keep your bed availability up to date.";
      action = "Review arrival";
      break;
    default:
      title = target ? "Follow your request" : "Request an ambulance";
      description = target ? `${reference(target.id)} · ${target.patientName} · ${pretty(target.status)}` : "Enter the patient’s details and pickup location to start a request.";
      action = target ? "Track request" : "Start a request";
  }
  const button = target || user.role === "USER" ? `<button class="btn btn-primary btn-sm" ${target ? `data-open="${target.id}"` : 'data-action="request"'}>${action}${icon("arrow")}</button>` : "";
  const facilities = data.hospitals.filter((h) => h.accepting && h.availableBeds > 0).length;
  const routes = googleMode ? "Google Maps previews · traffic checked per dispatch" : config.routingConfigured ? "Traffic checked per route" : "Distance estimates";
  setMarkup($("#coordination-body"), `<div class="desk-card"><h3>${esc(title)}</h3><p>${esc(description)}</p>${button}</div>
    <div class="desk-item"><span class="desk-icon">${icon("hospitals")}</span><div><strong>Receiving hospitals</strong><small>Accepting patients with beds</small></div><span class="desk-value">${facilities} / ${data.hospitals.length}</span></div>
    <div class="desk-item"><span class="desk-icon">${icon("route")}</span><div><strong>Route information</strong><small>${routes}</small></div></div>`);
}
function statusBadge(r) {
  return `<span class="badge-status ${r.status.toLowerCase()}">${pretty(r.status)}</span>`;
}
function renderRequests() {
  if (!data) return;
  $$("[data-filter]").forEach((button) => {
    const selected = button.dataset.filter === filter;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  const requests = data.requests.filter((r) => {
    const matches = filter === "all" || (filter === "active" && !closed(r)) ||
      (filter === "waiting" && r.status === "REQUESTED") || (filter === "closed" && closed(r));
    return matches && [reference(r.id), r.patientName, r.address, r.ambulanceCode, r.hospitalName].join(" ").toLowerCase().includes(search);
  });
  $("#request-count").textContent = requests.length;
  $("#request-list").hidden = requests.length === 0;
  $("#requests-empty").hidden = requests.length > 0;
  if (!requests.length) {
    const heading = $("#requests-empty h3"), hint = $("#requests-empty p"), button = $("#empty-action");
    const hasRecords = data.requests.length > 0;
    heading.textContent = search ? "No matching requests" : hasRecords ? `No ${filter} requests` : "No requests yet";
    hint.textContent = search ? "Try another patient name, pickup address or request number." : hasRecords ? "Choose All to see requests with other statuses." : {
      USER: "Create a request to see its crew, hospital and progress here.",
      ADMIN: "Requests appear here when you or a caller submit one.",
      DRIVER: "Your assigned trips will appear here when dispatch sends a pickup.",
      HOSPITAL: "Incoming patients will appear here when dispatch selects your hospital.",
    }[user.role];
    const reset = Boolean(search || hasRecords);
    button.hidden = !(reset || ["ADMIN", "USER"].includes(user.role));
    button.textContent = reset ? "Clear filters" : "Start a request";
    button.onclick = reset ? () => {
      search = ""; filter = "all"; $("#request-search").value = ""; renderRequests(); $("#request-search").focus();
    } : newRequest;
  }
  setMarkup($("#request-rows"), requests.map((r) => `<tr>
    <td><strong>${esc(r.patientName)}</strong><small>${reference(r.id)} · ${esc(fmtTime(r.createdAt))}</small></td>
    <td data-label="Urgency"><span class="urgency ${r.urgency.toLowerCase()}">${pretty(r.urgency)}</span></td>
    <td data-label="Ambulance"><strong>${esc(r.ambulanceCode || "Awaiting assignment")}</strong>${r.etaMinutes != null ? `<small>${r.etaMinutes} min at dispatch</small>` : ""}</td>
    <td data-label="Hospital">${esc(r.hospitalName || "Pending")}<small>${r.hospitalReady ? "Team ready" : r.hospitalId ? "Awaiting acknowledgement" : ""}</small></td>
    <td data-label="Status">${statusBadge(r)}</td>
    <td><button class="row-open" data-open="${r.id}" aria-label="Open request ${r.id}">Details${icon("arrow")}</button></td></tr>`).join(""));
}
function initLeaflet() {
  if (map || !data || !window.L) return;
  map = L.map("map", { zoomControl: true }).setView(
    [config.defaultLatitude, config.defaultLongitude],
    13,
  );
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  })
    .on("tileerror", () => {
      $("#map-status").textContent = "Map tiles unavailable · check internet";
      $("#map-status").classList.add("map-error");
    })
    .addTo(map);
  markers = L.featureGroup().addTo(map);
  updateMap();
  fitMap();
}
function updateLeaflet() {
  if (!map || !data) return;
  if (
    routeLayer &&
    !data.requests.some(
      (r) =>
        r.id === routeRequestId &&
        !closed(r) &&
        (r.status === "TRANSPORTING") === routeToHospital,
    )
  )
    clearRoute();
  markers.clearLayers();
  const add = (lat, lon, type, title, detail) => {
    const icon = L.divIcon({
      className: "",
      html: `<div class="map-marker ${type}">${type === "hospital" ? "+" : type === "pickup" ? "•" : "A"}</div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });
    L.marker([lat, lon], { icon })
      .bindPopup(`<strong>${esc(title)}</strong><br>${esc(detail)}`)
      .addTo(markers);
  };
  data.hospitals.forEach((h) =>
    add(
      h.latitude,
      h.longitude,
      "hospital",
      h.name,
      h.availableBeds + " unreserved beds",
    ),
  );
  data.ambulances.forEach((a) =>
    add(
      a.latitude,
      a.longitude,
      "ambulance",
      a.code,
      pretty(a.status) + " · " + fmtTime(a.locationUpdatedAt),
    ),
  );
  data.requests
    .filter((r) => !closed(r))
    .forEach((r) =>
      add(r.latitude, r.longitude, "pickup", "REQ-" + r.id, "Pickup location"),
    );
}
function fitLeaflet() {
  if (map && markers?.getLayers().length)
    map.fitBounds(markers.getBounds(), { padding: [35, 35], maxZoom: 14 });
}

function clearLeafletRoute() {
  if (map && routeLayer) map.removeLayer(routeLayer);
  routeLayer = null;
  routeRequestId = null;
  $("#map-subtitle").textContent = "Ambulance and hospital locations";
}
async function showLeafletRoute(id) {
  try {
    const route = await api(`/requests/${id}/route`);
    $("#modal").close();
    navigate("overview");
    initLeaflet();
    clearRoute();
    routeRequestId = id;
    routeToHospital =
      data.requests.find((r) => r.id === id)?.status === "TRANSPORTING";
    routeLayer = L.polyline(
      route.points.map((p) => [p.latitude, p.longitude]),
      {
        color: route.trafficAware ? "#087f78" : "#bd884f",
        weight: 4,
        dashArray: route.trafficAware ? null : "7 8",
      },
    ).addTo(map);
    map.fitBounds(routeLayer.getBounds(), { padding: [35, 35], maxZoom: 15 });
    $("#map-subtitle").textContent =
      `${route.etaMinutes} min · ${route.trafficAware ? (route.source === "GOOGLE_TRAFFIC" ? "Google traffic road route" : "Traffic route © TomTom") : "Straight-line estimate, not road directions"} · ${new Date(route.calculatedAt).toLocaleTimeString()}`;
    toast(
      route.trafficAware
        ? "Traffic route loaded."
        : "Showing a distance estimate. Live traffic is unavailable.",
    );
  } catch (e) {
    toast(e.message, true);
  }
}

let navigationId = null, navigationBusy = false, lastNavigationKey = "", lastNavigationAt = 0;
let googleLoading, googleMode = false, googleTraffic, googleInfo, googleRouteVersion = 0;
async function loadGoogleMaps() {
  if (window.google?.maps?.importLibrary) return true;
  if (!googleLoading) googleLoading = (async () => {
    const cfg = await api("/maps-config");
    if (!cfg?.key) return false;
    await new Promise((resolve,reject) => {
      const tag=document.createElement("script");
      window.smartMapsReady=resolve;
      window.gm_authFailure=()=> {
        $("#map-status").textContent="Google Maps authorization failed · check key and billing";
        reject(new Error("Google Maps authorization failed"));
      };
      tag.src="https://maps.googleapis.com/maps/api/js?key="+encodeURIComponent(cfg.key)+"&v=weekly&loading=async&callback=smartMapsReady";
      tag.async=true; tag.onerror=reject; document.head.append(tag);
      setTimeout(()=>reject(new Error("Google Maps load timeout")),15000);
    });
    await google.maps.importLibrary("maps");
    await google.maps.importLibrary("marker");
    return true;
  })().catch(()=>false);
  return googleLoading;
}
async function initMap() {
  if (map || !data) return;
  const ready=await loadGoogleMaps();
  if (map || !data) return;
  if (!ready) { initLeaflet(); return; }
  googleMode=true;
  const gm=new google.maps.Map($("#map"),{center:{lat:config.defaultLatitude,lng:config.defaultLongitude},zoom:13,mapTypeControl:true,streetViewControl:false,fullscreenControl:true});
  gm.invalidateSize=()=>google.maps.event.trigger(gm,"resize");
  gm.remove=()=>{ markers?.forEach(m=>m.setMap(null)); googleTraffic?.setMap(null); googleInfo?.close(); google.maps.event.clearInstanceListeners(gm); $("#map").replaceChildren(); googleMode=false; };
  map=gm; markers=[]; googleInfo=new google.maps.InfoWindow();
  googleTraffic=new google.maps.TrafficLayer(); googleTraffic.setMap(map);
  renderDesk();
  $("#map-status").textContent="Google Maps · traffic layer";
  $("#map-status").classList.remove("map-error");
  updateMap(); fitMap();
}
let mapSnapshot = null;
function updateMap() {
  if (!map || !data) return;
  const signature = JSON.stringify([
    data.hospitals.map(h=>[h.id,h.latitude,h.longitude,h.name,h.availableBeds]),
    data.ambulances.map(a=>[a.id,a.latitude,a.longitude,a.code,a.status,a.locationUpdatedAt]),
    data.requests.filter(r=>!closed(r)).map(r=>[r.id,r.latitude,r.longitude,r.status])
  ]);
  const routeInvalid = routeLayer && !data.requests.some(r=>r.id===routeRequestId && !closed(r) && (r.status==="TRANSPORTING")===routeToHospital);
  if (mapSnapshot?.map===map && mapSnapshot.signature===signature && !routeInvalid) return;
  mapSnapshot={map,signature};
  if (!googleMode) return updateLeaflet();
  if (routeLayer && !data.requests.some(r=>r.id===routeRequestId && !closed(r) && (r.status==="TRANSPORTING")===routeToHospital)) clearRoute();
  markers.forEach(m=>m.setMap(null)); markers=[];
  const add=(lat,lng,type,title,detail)=>{
    if (!Number.isFinite(lat)||!Number.isFinite(lng)) return;
    const color={hospital:"#427bb0",ambulance:"#087f78",pickup:"#dc8431"}[type];
    const m=new google.maps.Marker({map,position:{lat,lng},title,icon:{path:google.maps.SymbolPath.CIRCLE,scale:12,fillColor:color,fillOpacity:1,strokeColor:"#fff",strokeWeight:3},label:{text:type==="hospital"?"+":type==="pickup"?"•":"A",color:"#fff",fontWeight:"bold"}});
    m.addListener("click",()=>{googleInfo.setContent("<strong>"+esc(title)+"</strong><br>"+esc(detail));googleInfo.open({map,anchor:m});});
    markers.push(m);
  };
  data.hospitals.forEach(h=>add(h.latitude,h.longitude,"hospital",h.name,h.availableBeds+" unreserved beds"));
  data.ambulances.forEach(a=>add(a.latitude,a.longitude,"ambulance",a.code,pretty(a.status)+" · "+fmtTime(a.locationUpdatedAt)));
  data.requests.filter(r=>!closed(r)).forEach(r=>add(r.latitude,r.longitude,"pickup","REQ-"+r.id,"Pickup location"));
}
function fitMap() {
  if (!googleMode) return fitLeaflet();
  if (!map || !markers.length) return;
  const bounds=new google.maps.LatLngBounds(); markers.forEach(m=>bounds.extend(m.getPosition())); map.fitBounds(bounds,35);
}
$("#fit-map").onclick=fitMap;
function clearRoute() {
  googleRouteVersion++;
  if (!googleMode) return clearLeafletRoute();
  if (routeLayer) routeLayer.forEach(p=>p.setMap(null));
  routeLayer=null;routeRequestId=null;
  $("#map-subtitle").textContent="Ambulance and hospital locations";
}
async function showRoute(id, silent = false) {
  try {
    if (!silent) { $("#modal").close(); navigate("overview"); } await initMap();
    if (!googleMode) return showLeafletRoute(id);
    const endpoints = navigationEndpoints(id);
    if (!endpoints) throw new Error("No route endpoints available");
    const {origin,destination,stage} = endpoints;
    const version=++googleRouteVersion;
    const {Route}=await google.maps.importLibrary("routes");
    const result=await Route.computeRoutes({origin,destination,travelMode:"DRIVING",routingPreference:"TRAFFIC_AWARE",computeAlternativeRoutes:true,fields:["path","distanceMeters","durationMillis"]});
    if (version!==googleRouteVersion || !googleMode || !map) return;
    if (!result.routes?.length) throw new Error("Google returned no road route");
    if (routeLayer) routeLayer.forEach(p=>p.setMap(null));
    routeRequestId=id;routeToHospital=data.requests.find(r=>r.id===id)?.status==="TRANSPORTING";
    const best=result.routes[0];const bounds=new google.maps.LatLngBounds();
    routeLayer=result.routes.slice().reverse().map(r=>new google.maps.Polyline({map,path:r.path,strokeColor:r===best?"#1769d0":"#8394ac",strokeOpacity:r===best?1:0.65,strokeWeight:r===best?6:4,zIndex:r===best?2:1}));
    best.path.forEach(p=>bounds.extend(p));if (!silent || !lastNavigationKey) map.fitBounds(bounds,35);
    $("#map-subtitle").textContent=stage+" · "+(best.distanceMeters/1000).toFixed(1)+" km · "+Math.ceil(best.durationMillis/60000)+" min · Google traffic-aware road route";
    if (!silent) toast("Google road route loaded.");
  } catch(e) { $("#map-subtitle").textContent="Road routing unavailable · use Open Google Maps"; if (!silent) toast("Road routing unavailable: "+e.message,true); }
}
function navigationEndpoints(id) {
  const r=data?.requests.find(x=>x.id===id);
  if (!r || closed(r)) return null;
  const a=data.ambulances.find(x=>x.id===r.ambulanceId);
  const h=data.hospitals.find(x=>x.id===r.hospitalId);
  const transfer=r.status==="TRANSPORTING";
  const point=x=>x && Number.isFinite(x.latitude)&&Number.isFinite(x.longitude)?{lat:x.latitude,lng:x.longitude}:null;
  const origin=point(a),destination=point(transfer?h:r);
  if (!origin || !destination) return null;
  return {origin,destination,stage:transfer?"To "+h.name:"To patient pickup",transfer,r};
}
function navigationPanel() {
  let panel=document.querySelector("#navigation-trip");
  if (!panel) {
    panel=document.createElement("div");panel.id="navigation-trip";panel.className="p-3";
    document.querySelector("#map").insertAdjacentElement("afterend",panel);
  }
  return panel;
}
function renderNavigation() {
  const panel=navigationPanel(), e=navigationEndpoints(navigationId);
  if (!e) {panel.hidden=true;return;}
  panel.hidden=false;
  const status=e.r.status, next=nextStatus[status];
  const action=next && ["ADMIN","DRIVER"].includes(user.role)?'<button class="btn btn-primary btn-sm" data-transition="'+next+'" data-id="'+navigationId+'">'+esc(nextLabel[next])+'</button>':"";
  const markup='<strong>'+esc(e.stage)+'</strong><p class="muted mb-2">1. Patient pickup → 2. Assigned receiving hospital · '+esc(pretty(status))+'</p><div class="d-flex flex-wrap gap-2">'+action+'<button class="btn btn-light btn-sm" data-external-nav="1">Open Google Maps navigation ↗</button><button class="btn btn-light btn-sm" data-stop-nav="1">Stop directions</button></div><small class="muted">Use Google Maps on your phone for turn-by-turn voice guidance. Confirm arrival and transfer manually.</small>';
  setMarkup(panel, markup);
}
function openExternalNavigation() {
  const e=navigationEndpoints(navigationId);
  if (!e) return;
  const url=new URL("https://www.google.com/maps/dir/");
  url.searchParams.set("api","1");url.searchParams.set("destination",e.destination.lat+","+e.destination.lng);
  url.searchParams.set("travelmode","driving");url.searchParams.set("dir_action","navigate");
  window.open(url.toString(),"_blank","noopener,noreferrer");
}
async function refreshNavigation(force=false) {
  if (navigationBusy || navigationId===null || !user) return;
  const e=navigationEndpoints(navigationId);
  if (!e) {navigationId=null;navigationPanel().hidden=true;clearRoute();return;}
  renderNavigation();
  const key=[e.transfer,e.origin.lat.toFixed(4),e.origin.lng.toFixed(4),e.destination.lat,e.destination.lng].join(":");
  const changedStage=lastNavigationKey && lastNavigationKey.split(":")[0]!==key.split(":")[0];
  if (!force && !changedStage && (Date.now()-lastNavigationAt<30000 || key===lastNavigationKey)) return;
  navigationBusy=true;
  try {lastNavigationAt=Date.now();await showRoute(navigationId,!force);lastNavigationKey=key;}
  finally {navigationBusy=false;}
}
async function startNavigation(id) {
  navigationId=id;lastNavigationKey="";lastNavigationAt=0;
  if (user.role==="DRIVER" && watchId===null) startGps();
  await refreshNavigation(true);
  renderNavigation();
}
function tripProgress(status) {
  if (status === "CANCELLED") return "";
  const stage = {REQUESTED: 0, ASSIGNED: 1, ACCEPTED: 1, EN_ROUTE: 1, AT_SCENE: 2, TRANSPORTING: 2, COMPLETED: 3}[status];
  return `<ol class="trip-progress" aria-label="Trip progress">${["Requested", "Crew assigned", "Pickup & transfer", "Handover"].map((label, i) =>
    `<li ${i === stage ? 'aria-current="step"' : i < stage ? 'class="done"' : ""}>${label}</li>`).join("")}</ol>`;
}
async function openDetail(id, focus = true) {
  try {
    const detail = await api(`/requests/${id}`);
    if (
      !focus &&
      (!$("#modal").open || modalType !== "detail" || selectedRequest !== id)
    )
      return;
    const r = detail.request;
    let actions = "";
    if (!closed(r)) {
      if (["ADMIN", "DRIVER"].includes(user.role) && nextStatus[r.status])
        actions += `<button class="btn btn-primary" data-transition="${nextStatus[r.status]}" data-id="${id}">${nextLabel[nextStatus[r.status]]} →</button>`;
      if (
        ["ADMIN", "HOSPITAL"].includes(user.role) &&
        r.hospitalId &&
        !r.hospitalReady
      )
        actions += `<button class="btn btn-primary" data-ready="${id}">Mark hospital ready</button>`;
      if (r.ambulanceId)
        actions += `<button class="btn btn-light" data-route="${id}">View route</button>${["ADMIN","DRIVER"].includes(user.role)?`<button class="btn btn-light" data-start-nav="${id}">Start directions →</button>`:""}`;
      if (
        (user.role === "ADMIN" && r.status !== "TRANSPORTING") ||
        (user.role === "USER" &&
          !["AT_SCENE", "TRANSPORTING"].includes(r.status))
      )
        actions += `<button class="btn btn-light" data-transition="CANCELLED" data-id="${id}">Cancel request</button>`;
    }
    const html = `<div class="detail-meta">${statusBadge(r)}<span class="urgency ${r.urgency.toLowerCase()}">${pretty(r.urgency)} · caller reported</span><span class="count-pill">${esc(fmtTime(r.createdAt))}</span></div>
      ${tripProgress(r.status)}
      ${actions ? `<div class="detail-actions" role="group" aria-label="Trip actions">${actions}</div>` : ""}
      <div class="detail-grid">
        <div><small>Patient</small><strong>${esc(r.patientName)}</strong></div><div><small>Contact number</small><strong>${esc(r.phone)}</strong></div>
        <div class="detail-wide"><small>Pickup location</small><p>${esc(r.address)}<br>${r.latitude.toFixed(5)}, ${r.longitude.toFixed(5)}</p></div>
        <div><small>Ambulance</small><strong>${esc(r.ambulanceCode || "Awaiting assignment")}</strong></div><div><small>Receiving hospital</small><strong>${esc(r.hospitalName || "Pending")}</strong></div>
        <div><small>Travel estimate at dispatch</small><strong>${r.etaMinutes == null ? "Pending" : r.etaMinutes + " minutes"}</strong>${r.etaMinutes != null ? `<p>${r.routeSource === "GOOGLE_TRAFFIC" ? "Google traffic-aware estimate" : r.routeSource === "TOMTOM_TRAFFIC" ? "TomTom traffic-aware estimate" : "Distance estimate"}</p>` : ""}</div>
        <div><small>Hospital preparation</small><strong>${r.hospitalReady ? "Team ready" : r.hospitalId ? "Awaiting acknowledgement" : "Pending assignment"}</strong></div>
        <div class="detail-wide"><small>Caller notes</small><p>${esc(r.notes || "No notes provided.")}</p></div>
      </div>${r.dispatchReason ? `<div class="form-hint">${esc(r.dispatchReason)}</div>` : ""}
      <h3>Response timeline</h3><ol class="timeline">${detail.events.map((e) => `<li>${esc(e.message)}<small>${esc(e.actor)} · ${esc(fmtTime(e.occurredAt))}</small></li>`).join("")}</ol>`;
    if (focus) {
      selectedRequest = id;
      modal(`Request ${reference(id)}`, html, "detail");
    } else {
      const body = $("#modal-body");
      const focusedTripAction = body.contains(document.activeElement) && document.activeElement.matches("button");
      setMarkup(body, html);
      if (focusedTripAction && !body.contains(document.activeElement)) ($(".detail-actions button", body) || $("#close-modal")).focus({preventScroll: true});
    }
  } catch (e) {
    if (focus) toast(e.message, true);
  }
}
function input(name, label, type = "text", value = "", attrs = "", extra = "") {
  return `<div class="field ${extra}"><label for="f-${name}">${label}</label><input id="f-${name}" class="form-control" name="${name}" type="${type}" value="${esc(value)}" ${attrs}></div>`;
}
const coordInputs = (lat = "", lon = "") =>
  input(
    "latitude",
    "Latitude",
    "number",
    lat,
    'required min="-90" max="90" step="any"',
  ) +
  input(
    "longitude",
    "Longitude",
    "number",
    lon,
    'required min="-180" max="180" step="any"',
  );
function formShell(content, button = "Save changes") {
  return `<form id="modal-form"><div class="form-grid">${content}</div><div id="form-error" class="inline-error" role="alert" hidden></div><div class="form-actions"><button type="button" class="btn btn-light" data-action="close">Close</button><button type="submit" class="btn btn-primary">${button}</button></div></form>`;
}
function bindForm(save) {
  $("#modal-form").onsubmit = async (e) => {
    e.preventDefault();
    const button = $('button[type="submit"]', e.target);
    button.disabled = true;
    $("#form-error").hidden = true;
    try {
      await save(Object.fromEntries(new FormData(e.target)));
      $("#modal").close();
      await refresh();
      toast("Saved successfully.");
    } catch (err) {
      $("#form-error").textContent = err.message;
      $("#form-error").hidden = false;
    } finally {
      button.disabled = false;
    }
  };
}
function newRequest() {
  const clientToken = requestId();
  modal(
    "Request an ambulance",
    `<p class="form-hint">This project request stays in the demonstration workspace.</p>` +
    formShell(
      `<h3 class="form-section">Patient details</h3>` +
      input("patientName", "Patient name", "text", "", 'required maxlength="100"') +
      input("phone", "Contact number", "tel", "", 'required minlength="7" maxlength="24" inputmode="tel"') +
      `<div class="field full"><label for="f-urgency">Reported urgency</label><select class="form-select" id="f-urgency" name="urgency"><option value="URGENT">Urgent</option><option value="CRITICAL">Critical</option><option value="ROUTINE">Routine</option></select></div>
      <h3 class="form-section">Pickup location</h3>` +
      input("address", "Pickup address / landmark", "text", "", 'required maxlength="240"', "full") +
      `<div class="field full"><button type="button" class="btn btn-light btn-sm" data-action="locate">${icon("fit")}Use my current location</button>
      <small id="pickup-hint" role="status">${config.demo ? "The map starts in Kavali. Use your location or enter different coordinates below." : "Use your device’s location or enter the pickup coordinates below."}</small></div>` +
      coordInputs(config.demo ? config.defaultLatitude : "", config.demo ? config.defaultLongitude : "") +
      `<div class="field full"><label for="f-notes">Additional notes (optional)</label><textarea class="form-control" id="f-notes" name="notes" maxlength="1500" placeholder="Gate, building entrance or other pickup instructions"></textarea></div>`, "Submit project request →")
  );
  bindForm(async (values) => {
    await api("/requests", {
      method: "POST",
      body: {
        ...values,
        clientToken,
        latitude: Number(values.latitude),
        longitude: Number(values.longitude),
      },
    });
  });
}
function capacityForm() {
  const h = data.hospitals.find((h) => h.id === user.hospitalId);
  modal(
    "Update hospital capacity",
    formShell(
      input(
        "availableBeds",
        "Unreserved beds",
        "number",
        h.availableBeds,
        'required min="0" max="10000"',
        "full",
      ) +
        `<div class="field full"><label for="f-accepting">Admission status</label><select class="form-select" name="accepting" id="f-accepting"><option value="true" ${h.accepting ? "selected" : ""}>Accepting patients</option><option value="false" ${!h.accepting ? "selected" : ""}>Pause new assignments</option></select><small>Count beds available for new requests. Existing incoming patients already have a reservation.</small></div>`,
    ),
  );
  bindForm((v) =>
    api("/hospital/capacity", {
      method: "PUT",
      body: {
        availableBeds: Number(v.availableBeds),
        accepting: v.accepting === "true",
      },
    }),
  );
}
function hospitalForm(id) {
  const h = data.hospitals.find((h) => h.id === id) || {};
  modal(
    id ? "Edit hospital" : "Add a hospital",
    formShell(
      input(
        "name",
        "Hospital name",
        "text",
        h.name,
        'required maxlength="140"',
        "full",
      ) +
        input(
          "address",
          "Address",
          "text",
          h.address,
          'required maxlength="240"',
          "full",
        ) +
        coordInputs(h.latitude ?? "", h.longitude ?? "") +
        input(
          "availableBeds",
          "Unreserved beds",
          "number",
          h.availableBeds ?? 0,
          'required min="0" max="10000"',
        ) +
        `<div class="field"><label for="f-accepting">Admissions</label><select name="accepting" id="f-accepting" class="form-select"><option value="true" ${h.accepting !== false ? "selected" : ""}>Accepting</option><option value="false" ${h.accepting === false ? "selected" : ""}>Paused</option></select></div>`,
    ),
  );
  bindForm((v) =>
    api("/admin/hospitals" + (id ? "/" + id : ""), {
      method: id ? "PUT" : "POST",
      body: {
        ...v,
        latitude: Number(v.latitude),
        longitude: Number(v.longitude),
        availableBeds: Number(v.availableBeds),
        accepting: v.accepting === "true",
      },
    }),
  );
}
async function ambulanceForm(id) {
  try {
    accounts = await api("/admin/users");
    const a = data.ambulances.find((a) => a.id === id) || {};
    const drivers = accounts.filter(
      (u) =>
        u.role === "DRIVER" &&
        u.enabled &&
        (!data.ambulances.some((v) => v.driverId === u.id) ||
          u.id === a.driverId),
    );
    modal(
      id ? "Edit ambulance" : "Add an ambulance",
      `<div class="form-hint">New vehicles start offline. The driver shares a location and goes available from their workspace.${drivers.length ? "" : " Create a driver account in People first."}</div>` +
        formShell(
          input(
            "code",
            "Vehicle identifier",
            "text",
            a.code,
            'required maxlength="40"',
          ) +
            `<div class="field"><label for="f-vehicleType">Vehicle equipment</label><select name="vehicleType" id="f-vehicleType" class="form-select"><option value="BASIC">Basic</option><option value="ADVANCED" ${a.vehicleType === "ADVANCED" ? "selected" : ""}>Advanced</option></select></div><div class="field full"><label for="f-driverId">Assigned driver</label><select class="form-select" name="driverId" id="f-driverId" required><option value="">Select a driver</option>${drivers.map((u) => `<option value="${u.id}" ${u.id === a.driverId ? "selected" : ""}>${esc(u.name)}</option>`).join("")}</select></div>` +
            coordInputs(a.latitude ?? "", a.longitude ?? ""),
        ),
    );
    bindForm((v) =>
      api("/admin/ambulances" + (id ? "/" + id : ""), {
        method: id ? "PUT" : "POST",
        body: {
          ...v,
          driverId: Number(v.driverId),
          latitude: Number(v.latitude),
          longitude: Number(v.longitude),
        },
      }),
    );
  } catch (e) {
    toast(e.message, true);
  }
}
function accountForm() {
  modal("Create an account", formShell(
    input("name", "Full name", "text", "", 'required maxlength="100"') +
    input("email", "Email", "email", "", 'required maxlength="180"') +
    input("password", "Initial password", "password", "", 'required minlength="10" maxlength="64" autocomplete="new-password" aria-describedby="initial-password-help"', "full") +
    `<small class="full" id="initial-password-help">Use at least 10 characters.</small>
    <div class="field full"><label for="f-role">Account role</label><select id="f-role" name="role" class="form-select" aria-describedby="role-help">
    <option value="USER">Patient or caller</option><option value="DRIVER">Ambulance driver</option><option value="HOSPITAL">Hospital team</option><option value="ADMIN">Dispatch administrator</option></select><small id="role-help"></small></div>
    <div class="field full" id="account-hospital-field" hidden><label for="f-hospitalId">Assigned hospital</label><select id="f-hospitalId" name="hospitalId" class="form-select"><option value="">Select a hospital</option>${data.hospitals.map((h) => `<option value="${h.id}">${esc(h.name)}</option>`).join("")}</select></div>`, "Create account"));
  const role = $("#f-role"), facility = $("#f-hospitalId");
  const explainRole = () => {
    const hospitalRole = role.value === "HOSPITAL";
    $("#account-hospital-field").hidden = !hospitalRole;
    facility.disabled = !hospitalRole;
    facility.required = hospitalRole;
    $("#role-help").textContent = {
      USER: "Can submit requests and track their own trips.",
      DRIVER: "After creating this account, open Ambulances and assign the driver to a vehicle.",
      HOSPITAL: data.hospitals.length ? "Choose the hospital whose arrivals and beds this team will manage." : "Add a hospital in the Hospital network before creating this account.",
      ADMIN: "Can manage staff, facilities, vehicles and dispatch across the workspace.",
    }[role.value];
  };
  role.addEventListener("change", explainRole);
  explainRole();
  bindForm((values) => api("/admin/users", {method: "POST", body: {...values, hospitalId: values.hospitalId ? Number(values.hospitalId) : null}}));
}
function directoryEmpty(symbol, title, help) {
  return `<div class="surface empty-state"><span class="empty-icon">${icon(symbol)}</span><h3>${title}</h3><p>${help}</p></div>`;
}
async function renderDirectory() {
  if (!data) return;
  const el = $("#directory-panel");
  if (page === "hospitals") {
    const cards = data.hospitals.map((h) => `<article class="surface directory-card"><span class="directory-icon">${icon("hospitals")}</span><h3>${esc(h.name)}</h3><p class="muted">${esc(h.address)}</p>
      <div class="card-meta"><div><b>${h.availableBeds}</b><small>Available beds</small></div><div><span class="badge-status ${h.accepting ? "completed" : "requested"}">${h.accepting ? "Accepting" : "Paused"}</span><small>New admissions</small></div></div>
      <p class="muted">${h.latitude.toFixed(5)}, ${h.longitude.toFixed(5)}</p>${user.role === "ADMIN" ? `<button class="btn btn-light" data-edit-hospital="${h.id}">Edit facility</button>` : ""}</article>`);
    setMarkup(el, cards.length ? `<div class="directory-grid">${cards.join("")}</div>` : directoryEmpty("hospitals", "No hospitals listed", user.role === "ADMIN" ? "Use Add hospital to register a receiving facility." : "Receiving facilities will appear here when an administrator adds them."));
  } else if (page === "ambulances") {
    const cards = data.ambulances.map((a) => `<article class="surface directory-card"><span class="directory-icon">${icon("ambulances")}</span><h3>${esc(a.code)}</h3><p class="muted">${esc(pretty(a.vehicleType))} life support · ${esc(a.driverName || "No driver assigned")}</p>
      <div class="card-meta"><span class="badge-status ${a.status === "AVAILABLE" ? "completed" : a.status === "ASSIGNED" ? "assigned" : "cancelled"}">${pretty(a.status)}</span></div>
      <p class="muted">${a.locationUpdatedAt ? "Location updated " + esc(fmtTime(a.locationUpdatedAt)) : "Waiting for a location update"}</p><button class="btn btn-light" data-edit-ambulance="${a.id}" ${a.status === "ASSIGNED" ? "disabled" : ""}>Edit vehicle</button></article>`);
    setMarkup(el, cards.length ? `<div class="directory-grid">${cards.join("")}</div>` : directoryEmpty("ambulances", "Your fleet is empty", "Create a driver in People & access, then use Add ambulance to assign a vehicle."));
  } else if (page === "users") {
    try {
      const people = await api("/admin/users");
      if (page !== "users" || !user) return;
      setMarkup(el, `<div class="surface table-responsive people-list"><table class="table request-table"><caption class="visually-hidden">Workspace accounts</caption><thead><tr><th scope="col">Person</th><th scope="col">Role</th><th scope="col">Account</th><th scope="col">Action</th></tr></thead><tbody>${people.map((u) => `<tr><td><strong>${esc(u.name)}</strong><small>${esc(u.email)}</small></td><td data-label="Role">${esc(roleLabels[u.role])}</td><td data-label="Account"><span class="badge-status ${u.enabled ? "completed" : "cancelled"}">${u.enabled ? "Active" : "Disabled"}</span></td><td>${u.id !== user.id ? `<button class="btn btn-light btn-sm" data-enable="${u.id}" data-value="${!u.enabled}" aria-label="${u.enabled ? "Disable" : "Enable"} ${esc(u.name)}">${u.enabled ? "Disable" : "Enable"}</button>` : "Current account"}</td></tr>`).join("")}</tbody></table></div>`);
    } catch (e) {
      if (page === "users" && user) toast(e.message, true);
    }
  } else if (page === "project") {
    setMarkup(el, `<article class="surface notes-panel"><h2>From request to handover</h2><p>A caller enters a patient and pickup location. Dispatch assigns an available ambulance and reserves a hospital bed. The driver updates each stage, and hospital staff confirm when the receiving team is ready.</p>
      <h2>Dispatch and travel estimates</h2><p>Dispatch prioritises caller-reported urgency, then waiting time. It compares available crews with recent locations and uses distance estimates when comparable traffic data is unavailable. Hospital selection considers distance and available beds.</p>
      <h2>Finding the way</h2><p>View route previews the current leg of the trip. Drivers can start directions to the pickup and then to the receiving hospital. Google traffic-aware previews require a configured provider. The route label identifies estimates. Open Google Maps navigation provides a handoff to the driver’s maps app.</p>
      <h2>Location and updates</h2><p>Drivers choose Start GPS sharing and grant browser permission to publish their position. Keep the workspace open for automatic updates. The sync time appears at the bottom of each page.</p>
      <h2>About this project</h2><p>AI-Enabled Smart Ambulance Management · PBR VITS · Academic year 2026–2027. This academic prototype uses rules-based dispatch. Project requests stay within this application.</p></article>`);
  }
}
function stopGps() {
  if (watchId !== null) navigator.geolocation?.clearWatch(watchId);
  watchId = null;
  gpsMessage = "Location sharing is off.";
}
function startGps() {
  if (!navigator.geolocation) {
    toast("This browser does not support location sharing.", true);
    return;
  }
  if (!window.isSecureContext) {
    toast(
      "GPS requires HTTPS or localhost. You can still enter pickup coordinates manually.",
      true,
    );
    return;
  }
  lastGpsSent = 0;
  gpsMessage = "Waiting for location permission…";
  watchId = navigator.geolocation.watchPosition(
    async (p) => {
      const now = Date.now();
      if (now - lastGpsSent < 5000) return;
      lastGpsSent = now;
      try {
        await api("/driver/location", {
          method: "PUT",
          body: { latitude: p.coords.latitude, longitude: p.coords.longitude },
        });
        gpsMessage = `Sharing GPS · updated ${new Date().toLocaleTimeString()} · ±${Math.round(p.coords.accuracy)} m`;
        await refresh();
      } catch (e) {
        gpsMessage = "Location update failed: " + e.message;
        renderContext();
      }
    },
    (err) => {
      stopGps();
      gpsMessage =
        err.code === 1
          ? "Location permission denied. Enable it in browser settings to share GPS."
          : "Location unavailable. Check device GPS and try again.";
      renderContext();
      toast(gpsMessage, true);
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
  );
  renderContext();
}
function locate() {
  const hint = $("#pickup-hint");
  if (!navigator.geolocation) {
    hint.textContent = "Location is unavailable in this browser. Enter the pickup coordinates below.";
    return;
  }
  hint.textContent = "Waiting for your device’s location…";
  navigator.geolocation.getCurrentPosition((position) => {
    if (!hint.isConnected) return;
    $("#f-latitude").value = position.coords.latitude.toFixed(6);
    $("#f-longitude").value = position.coords.longitude.toFixed(6);
    hint.textContent = "Coordinates added. Confirm the pickup address before submitting.";
  }, () => {
    if (hint.isConnected) hint.textContent = "Could not get your location. Allow browser location access or enter coordinates below.";
  }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
}
document.addEventListener("click", async (event) => {
  const b = event.target.closest("button");
  if (!b || b.disabled) return;
  try {
    if (b.dataset.open) {
      await openDetail(Number(b.dataset.open));
      return;
    }
    if (b.dataset.startNav) { await startNavigation(Number(b.dataset.startNav)); return; }
    if (b.dataset.externalNav) { openExternalNavigation(); return; }
    if (b.dataset.stopNav) { navigationId=null; navigationPanel().hidden=true; clearRoute(); return; }
    if (b.dataset.route) {
      await showRoute(Number(b.dataset.route));
      return;
    }
    if (b.dataset.transition) {
      if (
        ["CANCELLED", "COMPLETED"].includes(b.dataset.transition) &&
        !confirm(
          b.dataset.transition === "CANCELLED"
            ? "Cancel this project request and release its resources?"
            : "Confirm patient handover is complete?",
        )
      )
        return;
      b.disabled = true;
      await api(`/requests/${b.dataset.id}/status`, {
        method: "POST",
        body: { status: b.dataset.transition },
      });
      await refresh();
      if (navigationId===Number(b.dataset.id)) await refreshNavigation(true);
      toast("Request status updated.");
      return;
    }
    if (b.dataset.ready) {
      b.disabled = true;
      await api(`/requests/${b.dataset.ready}/ready`, { method: "POST" });
      await refresh();
      toast("Hospital readiness acknowledged.");
      return;
    }
    if (b.dataset.editHospital) {
      hospitalForm(Number(b.dataset.editHospital));
      return;
    }
    if (b.dataset.editAmbulance) {
      await ambulanceForm(Number(b.dataset.editAmbulance));
      return;
    }
    if (b.dataset.enable) {
      if (
        b.dataset.value === "false" &&
        !confirm(
          "Disable this account? It will no longer be able to use the workspace.",
        )
      )
        return;
      await api(`/admin/users/${b.dataset.enable}/enabled`, {
        method: "PUT",
        body: { enabled: b.dataset.value === "true" },
      });
      await renderDirectory();
      return;
    }
    switch (b.dataset.action) {
      case "request":
        newRequest();
        break;
      case "close":
        $("#modal").close();
        break;
      case "locate":
        locate();
        break;
      case "dispatch":
        b.disabled = true;
        await api("/admin/dispatch", { method: "POST" });
        await refresh();
        toast("Waiting queue checked. Requests without resources stay queued.");
        break;
      case "capacity":
        capacityForm();
        break;
      case "gps":
        watchId === null ? startGps() : stopGps();
        renderContext();
        break;
      case "availability":
        await api("/driver/availability", {
          method: "PUT",
          body: { status: b.dataset.status },
        });
        await refresh();
        break;
      case "add-hospitals":
        hospitalForm();
        break;
      case "add-ambulances":
        await ambulanceForm();
        break;
      case "add-users":
        accountForm();
        break;
    }
  } catch (e) {
    toast(e.message, true);
  } finally {
    b.disabled = false;
  }
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && user) refresh();
});
window.addEventListener("beforeunload", stopGps);
(async () => {
  try {
    config = await api("/config");
    $("#demo-access").hidden = !config.demo;
    if (config.hostedDemo) {
      demoInvitation = /^#demo=([0-9a-f-]{36})$/i.exec(location.hash)?.[1];
      $("#demo-access small").textContent = demoInvitation
        ? "Choose a role to join the shared fictional trip."
        : "Choose a role to open your own fictional trip. Use Share demo to invite a classmate.";
    }
    try {
      user = await api("/auth/me");
    } catch {
      user = null;
    }
    if (user && demoInvitation && demoInvitation !== demoWorkspace) {
      await api("/auth/logout", { method: "POST" });
      showAuth();
    } else if (user) {
      await token();
      await startApp();
    } else showAuth();
  } catch (e) {
    $("#boot").innerHTML =
      "<p>Unable to reach the server. Refresh this page to retry.</p>";
  }
})();
