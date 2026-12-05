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
  USER: "User workspace",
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
};
const icon = (name) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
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
  navigationId = null;
  stopGps();
  user = null;
  data = null;
  csrf = null;
  accounts = [];
  seenIds.clear();
  firstSnapshot = true;
  selectedRequest = null;
  $("#modal").close();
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
function authMode(register) {
  registering = register;
  $("#name-field").hidden = !register;
  $("#auth-name").required = register;
  $("#auth-password").minLength = register ? 10 : 1;
  $("#auth-password").autocomplete = register
    ? "new-password"
    : "current-password";
  $("#auth-title").textContent = register
    ? "Create your account."
    : "Welcome back.";
  $("#auth-subtitle").textContent = register
    ? "Request and follow your ambulance response."
    : "Sign in to your coordination workspace.";
  $("#auth-submit").textContent = register
    ? "Create account →"
    : "Sign in to workspace →";
  $("#signin-tab").classList.toggle("selected", !register);
  $("#register-tab").classList.toggle("selected", register);
  $("#auth-error").hidden = true;
}
$("#signin-tab").onclick = () => authMode(false);
$("#register-tab").onclick = () => authMode(true);
$("#auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("#auth-submit").disabled = true;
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
    await startApp();
  } catch (e) {
    $("#auth-error").textContent = e.message;
    $("#auth-error").hidden = false;
  } finally {
    $("#auth-submit").disabled = false;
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
    showAuth();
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
  search = e.target.value.toLowerCase();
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
  $("#modal-body").innerHTML = body;
  if (!$("#modal").open) $("#modal").showModal();
}
function navItems() {
  const items = [
    ["overview", "Overview"],
    [
      "requests",
      user.role === "DRIVER"
        ? "My assignments"
        : user.role === "HOSPITAL"
          ? "Incoming patients"
          : "Requests",
    ],
  ];
  if (user.role === "ADMIN") items.push(["ambulances", "Ambulances"]);
  items.push(["hospitals", "Hospitals"]);
  if (user.role === "ADMIN") items.push(["users", "People"]);
  items.push(["project", "Project notes"]);
  return items;
}
async function startApp() {
  page = "overview";
  filter = "active";
  search = "";
  $("#request-search").value = "";
  firstSnapshot = true;
  $("#auth-screen").hidden = true;
  $("#boot").hidden = true;
  $("#app-screen").hidden = false;
  $("#share-demo").hidden = !config.hostedDemo;
  $("#profile-name").textContent = user.name;
  $("#profile-role").textContent = roleLabels[user.role];
  $("#role-chip").textContent = user.role;
  $("#avatar").textContent = user.name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  $("#workspace-label").textContent = config.demo
    ? "Kavali · Demo workspace"
    : "Coordination workspace";
  $("#navigation").innerHTML = navItems()
    .map(
      ([id, label]) =>
        `<button class="nav-item" data-page="${id}" title="${label}">${icon(id)}<span>${label}</span></button>`,
    )
    .join("");
  $("#navigation").onclick = (e) => {
    const btn = e.target.closest("[data-page]");
    if (btn) navigate(btn.dataset.page);
  };
  await refresh();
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
function navigate(next) {
  page = next;
  const label = navItems().find((x) => x[0] === page)?.[1] || "Overview";
  $("#breadcrumb").textContent = label;
  $$("[data-page]").forEach((b) =>
    b.classList.toggle("active", b.dataset.page === page),
  );
  const overview = page === "overview",
    requests = page === "requests";
  $("#overview").hidden = !overview;
  $("#stats").hidden = !overview;
  $("#requests-panel").hidden = !(overview || requests);
  $("#directory-panel").hidden = overview || requests;
  const titles = {
    overview:
      user.role === "DRIVER"
        ? "My ambulance assignments"
        : user.role === "HOSPITAL"
          ? "Incoming patients"
          : user.role === "USER"
            ? "My ambulance requests"
            : "Response overview",
    requests: label,
    ambulances: "Your response fleet",
    hospitals: "Hospital network",
    users: "People & access",
    project: "Behind the project",
  };
  $("#page-title").textContent = titles[page];
  const descriptions = {
    overview: "A shared view of requests, crews and hospital readiness.",
    requests: "Track each request from the first call to patient handover.",
    ambulances: "Manage vehicles, assigned drivers and their availability.",
    hospitals: "See accepting facilities and unreserved emergency beds.",
    users: "Create accounts and manage access to the project.",
    project: "What works today, how it works, and what comes next.",
  };
  $("#page-description").textContent = descriptions[page];
  renderActions();
  renderContext();
  renderDirectory();
  if (overview) {
    initMap();
    setTimeout(() => {
      map?.invalidateSize();
    }, 40);
  }
}
function renderActions() {
  let buttons = "";
  if (["overview", "requests"].includes(page)) {
    if (user.role === "ADMIN")
      buttons +=
        '<button class="btn btn-light" data-action="dispatch">↻ Retry waiting queue</button>';
    if (["USER", "ADMIN"].includes(user.role))
      buttons +=
        '<button class="btn btn-primary" data-action="request">+ New request</button>';
  }
  if (
    user.role === "ADMIN" &&
    ["ambulances", "hospitals", "users"].includes(page)
  )
    buttons += `<button class="btn btn-primary" data-action="add-${page}">+ Add ${page === "users" ? "person" : page === "hospitals" ? "hospital" : "ambulance"}</button>`;
  $("#page-actions").innerHTML = buttons;
}
function renderStats() {
  if (!data) return;
  const active = data.requests.filter((r) => !closed(r)),
    waiting = active.filter((r) => r.status === "REQUESTED").length;
  let metrics;
  if (user.role === "HOSPITAL") {
    const hospital = data.hospitals.find((h) => h.id === user.hospitalId);
    metrics = [
      ["Incoming patients", active.length, "Assigned to your hospital", "↘"],
      [
        "Team ready",
        active.filter((r) => r.hospitalReady).length,
        "Acknowledged arrivals",
        "✓",
      ],
      [
        "Unreserved beds",
        hospital?.availableBeds ?? 0,
        "Available for new dispatches",
        "+",
      ],
      [
        "Handovers",
        data.requests.filter((r) => r.status === "COMPLETED").length,
        "Completed admissions",
        "↗",
      ],
    ];
  } else if (user.role === "USER") {
    metrics = [
      ["Active requests", active.length, "Your current requests", "↗"],
      [
        "Ambulance assigned",
        active.filter((r) => r.ambulanceId).length,
        "Crews responding to you",
        "+",
      ],
      [
        "Hospital ready",
        active.filter((r) => r.hospitalReady).length,
        "Acknowledged by the receiving team",
        "✓",
      ],
      [
        "Completed requests",
        data.requests.filter((r) => r.status === "COMPLETED").length,
        "Past handovers",
        "✓",
      ],
    ];
  } else
    metrics = [
      ["Active requests", active.length, "Responses in progress", "↗"],
      [
        "Available ambulances",
        data.ambulances.filter((a) => a.status === "AVAILABLE").length,
        user.role === "ADMIN"
          ? "Across your fleet"
          : "Visible in your workspace",
        "+",
      ],
      ["Waiting for dispatch", waiting, "Resources not yet assigned", "◷"],
      [
        "Completed responses",
        data.requests.filter((r) => r.status === "COMPLETED").length,
        "Patient handovers completed",
        "✓",
      ],
    ];
  $("#stats").innerHTML = metrics
    .map(
      ([label, value, note, symbol]) =>
        `<article class="stat"><div class="stat-label">${label}<span class="stat-icon">${symbol}</span></div><strong>${value}</strong><small>${note}</small></article>`,
    )
    .join("");
}
function renderContext() {
  const el = $("#context-panel");
  el.hidden = true;
  if (!data || !["overview", "requests"].includes(page)) return;
  if (user.role === "DRIVER") {
    const a = data.ambulances.find((a) => a.driverId === user.id);
    el.hidden = false;
    el.innerHTML = `<div class="context-card"><div><h2>${a ? esc(a.code) + " · " + pretty(a.status) : "Waiting for a vehicle assignment"}</h2><p class="muted">Share your device location while responding. Keep this page open.</p><p class="gps-status">${esc(gpsMessage)}</p></div><div class="context-actions"><button class="btn btn-primary" data-action="gps">${watchId === null ? "Start GPS sharing" : "Stop GPS sharing"}</button>${a && a.status !== "ASSIGNED" ? `<button class="btn btn-light" data-action="availability" data-status="${a.status === "AVAILABLE" ? "OFFLINE" : "AVAILABLE"}">Go ${a.status === "AVAILABLE" ? "offline" : "available"}</button>` : ""}</div></div>`;
  }
  if (user.role === "HOSPITAL") {
    const h = data.hospitals.find((h) => h.id === user.hospitalId);
    if (h) {
      el.hidden = false;
      el.innerHTML = `<div class="context-card"><div><h2>${esc(h.name)}</h2><p class="muted">${h.accepting ? "Accepting incoming patients" : "New admissions paused"} · ${h.availableBeds} unreserved beds</p></div><button class="btn btn-primary" data-action="capacity">Update capacity</button></div>`;
    }
  }
}
function renderDesk() {
  if (!data) return;
  const active = data.requests.filter((r) => !closed(r));
  const waiting = active.filter((r) => r.status === "REQUESTED");
  let title = waiting.length
    ? "Waiting for dispatch"
    : active.length
      ? "Latest active request"
      : "No active requests";
  let description = waiting.length
    ? "Dispatch checks the queue automatically when a vehicle or a hospital bed becomes available."
    : active.length
      ? "Open the latest request to see its crew, destination and progress."
      : "New requests will appear here as your network starts responding.";
  if (user.role === "USER" && !active.length) {
    title = "Start with a pickup location.";
    description =
      "Create a project request and follow its response from one place.";
  }
  $("#coordination-body").innerHTML =
    `<div class="desk-card"><h3>${title}</h3><p>${description}</p>${active.length ? `<button class="btn btn-primary btn-sm" data-open="${(waiting[0] || active[0]).id}">${waiting.length ? "View waiting request" : "View latest request"} →</button>` : user.role === "USER" ? '<button class="btn btn-primary btn-sm" data-action="request">Create a request →</button>' : ""}</div><div class="desk-item"><span class="mini-icon">+</span><div><strong>Hospital network</strong><small>Facilities accepting patients</small></div><span>${data.hospitals.filter((h) => h.accepting && h.availableBeds > 0).length} / ${data.hospitals.length}</span></div><div class="desk-item"><span class="mini-icon">⌁</span><div><strong>${googleMode ? "Google Maps routing available" : config.routingConfigured ? "Traffic routing configured" : "Distance estimate mode"}</strong><small>${googleMode ? "Google traffic checked on View route; dispatch estimate unchanged" : config.routingConfigured ? "Provider availability checked per route" : "No live traffic data connected"}</small></div><span>${config.routingConfigured ? "●" : "○"}</span></div><div class="desk-item"><span class="mini-icon">◷</span><div><strong>Automatic updates</strong><small>Refreshes while this page is open</small></div><span>5 sec</span></div>`;
}
function statusBadge(r) {
  return `<span class="badge-status ${r.status.toLowerCase()}">${pretty(r.status)}</span>`;
}
function renderRequests() {
  if (!data) return;
  $$("[data-filter]").forEach((b) =>
    b.classList.toggle("selected", b.dataset.filter === filter),
  );
  let requests = data.requests.filter(
    (r) =>
      (filter === "all" ||
        (filter === "active" && !closed(r)) ||
        (filter === "waiting" && r.status === "REQUESTED") ||
        (filter === "closed" && closed(r))) &&
      `REQ-${String(r.id).padStart(4, "0")} ${r.patientName} ${r.address} ${r.ambulanceCode || ""}`
        .toLowerCase()
        .includes(search),
  );
  $("#request-count").textContent = requests.length;
  $("#requests-empty").hidden = requests.length > 0;
  $("#request-rows").innerHTML = requests
    .map(
      (r) =>
        `<tr><td><strong>${esc(r.patientName)}</strong><small>REQ-${String(r.id).padStart(4, "0")} · ${esc(fmtTime(r.createdAt))}</small></td><td><span class="urgency ${r.urgency.toLowerCase()}">${pretty(r.urgency)}</span></td><td><strong>${esc(r.ambulanceCode || "Awaiting assignment")}</strong><small>${r.etaMinutes != null ? r.etaMinutes + " min at dispatch" : "In waiting queue"}</small></td><td>${esc(r.hospitalName || "Pending")}<small>${r.hospitalReady ? "✓ Hospital ready" : r.hospitalId ? "Awaiting acknowledgement" : ""}</small></td><td>${statusBadge(r)}</td><td><button class="row-open" data-open="${r.id}" aria-label="Open request ${r.id}">↗</button></td></tr>`,
    )
    .join("");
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
      `${route.etaMinutes} min · ${route.trafficAware ? "Traffic route © TomTom" : "Straight-line estimate, not road directions"} · ${new Date(route.calculatedAt).toLocaleTimeString()}`;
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
  $("#map-status").textContent="Google Maps · traffic layer";
  $("#map-status").classList.remove("map-error");
  updateMap(); fitMap();
}
function updateMap() {
  if (!map || !data) return;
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
  panel.innerHTML='<strong>'+esc(e.stage)+'</strong><p class="muted mb-2">1. Patient pickup → 2. Assigned receiving hospital · '+esc(pretty(status))+'</p><div class="d-flex flex-wrap gap-2">'+action+'<button class="btn btn-light btn-sm" data-external-nav="1">Open Google Maps navigation ↗</button><button class="btn btn-light btn-sm" data-stop-nav="1">Stop directions</button></div><small class="muted">Use Google Maps on your phone for turn-by-turn voice guidance. Confirm arrival and transfer manually.</small>';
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
        actions += `<button class="btn btn-light" data-route="${id}">View route</button>${["ADMIN","DRIVER"].includes(user.role)?`<button class="btn btn-primary" data-start-nav="${id}">Start directions →</button>`:""}`;
      if (
        (user.role === "ADMIN" && r.status !== "TRANSPORTING") ||
        (user.role === "USER" &&
          !["AT_SCENE", "TRANSPORTING"].includes(r.status))
      )
        actions += `<button class="btn btn-light" data-transition="CANCELLED" data-id="${id}">Cancel request</button>`;
    }
    const html = `<div class="detail-meta">${statusBadge(r)}<span class="urgency ${r.urgency.toLowerCase()}">${pretty(r.urgency)} · caller reported</span><span class="count-pill">${esc(fmtTime(r.createdAt))}</span></div><div class="detail-grid"><div><small>Patient</small><strong>${esc(r.patientName)}</strong></div><div><small>Contact number</small><strong>${esc(r.phone)}</strong></div><div class="detail-wide"><small>Pickup</small><p>${esc(r.address)}<br>${r.latitude.toFixed(5)}, ${r.longitude.toFixed(5)}</p></div><div><small>Ambulance</small><strong>${esc(r.ambulanceCode || "Waiting for assignment")}</strong></div><div><small>Receiving hospital</small><strong>${esc(r.hospitalName || "Pending")}</strong></div><div><small>Travel estimate at dispatch</small><strong>${r.etaMinutes == null ? "Pending" : r.etaMinutes + " minutes"}</strong><p>${r.routeSource === "TOMTOM_TRAFFIC" ? "Traffic-aware estimate" : "Distance estimate · no live traffic"}</p></div><div><small>Hospital preparation</small><strong>${r.hospitalReady ? "Team ready" : "Awaiting acknowledgement"}</strong></div><div class="detail-wide"><small>Caller notes</small><p>${esc(r.notes || "No notes provided.")}</p></div></div><div class="form-hint">${esc(r.dispatchReason || "Waiting for dispatch.")}</div><div class="detail-actions">${actions}</div><h3>Response timeline</h3><ol class="timeline">${detail.events.map((e) => `<li>${esc(e.message)}<small>${esc(e.actor)} · ${esc(fmtTime(e.occurredAt))}</small></li>`).join("")}</ol>`;
    if (focus) {
      selectedRequest = id;
      modal(`Request REQ-${String(id).padStart(4, "0")}`, html, "detail");
    } else $("#modal-body").innerHTML = html;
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
    `<div class="form-hint">Academic prototype: this request stays inside this project. Enter a precise pickup location; urgency is your report, not an automated medical assessment.</div>${formShell(input("patientName", "Patient name", "text", "", 'required maxlength="100"') + input("phone", "Contact number", "tel", "", 'required minlength="7" maxlength="24" inputmode="tel"') + input("address", "Pickup address / landmark", "text", "", 'required maxlength="240"', "full") + `<div class="field full"><label for="f-urgency">Reported urgency</label><select class="form-select" id="f-urgency" name="urgency"><option value="URGENT">Urgent</option><option value="CRITICAL">Critical</option><option value="ROUTINE">Routine</option></select></div><div class="field full"><button type="button" class="btn btn-light btn-sm" data-action="locate">⌖ Use my current location</button><small>${config.demo ? "Demo coordinates below are in Kavali. Replace them for another pickup." : "GPS needs your browser permission, or enter coordinates manually."}</small></div>` + coordInputs(config.demo ? config.defaultLatitude : "", config.demo ? config.defaultLongitude : "") + `<div class="field full"><label for="f-notes">Additional notes</label><textarea class="form-control" id="f-notes" name="notes" maxlength="1500" placeholder="Details that help the response team find the pickup."></textarea></div>`, "Submit project request →")}`,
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
  modal(
    "Create an account",
    formShell(
      input("name", "Full name", "text", "", 'required maxlength="100"') +
        input("email", "Email", "email", "", 'required maxlength="180"') +
        input(
          "password",
          "Initial password",
          "password",
          "",
          'required minlength="10" maxlength="64" autocomplete="new-password"',
          "full",
        ) +
        `<div class="field"><label for="f-role">Role</label><select id="f-role" name="role" class="form-select"><option value="USER">User</option><option value="DRIVER">Driver</option><option value="HOSPITAL">Hospital</option><option value="ADMIN">Admin</option></select></div><div class="field"><label for="f-hospitalId">Hospital (hospital role only)</label><select id="f-hospitalId" name="hospitalId" class="form-select"><option value="">Select a hospital</option>${data.hospitals.map((h) => `<option value="${h.id}">${esc(h.name)}</option>`).join("")}</select></div>`,
      "Create account",
    ),
  );
  bindForm(async (v) => {
    await api("/admin/users", {
      method: "POST",
      body: { ...v, hospitalId: v.hospitalId ? Number(v.hospitalId) : null },
    });
    accounts = await api("/admin/users");
  });
}
async function renderDirectory() {
  if (!data) return;
  const el = $("#directory-panel");
  if (page === "hospitals") {
    el.innerHTML = `<div class="directory-grid">${data.hospitals.map((h) => `<article class="surface directory-card"><span class="eyebrow teal">RECEIVING FACILITY</span><h3 class="mt-2">${esc(h.name)}</h3><p class="muted">${esc(h.address)}</p><div class="card-meta"><div><b>${h.availableBeds}</b><small>Unreserved beds</small></div><div><span class="badge-status ${h.accepting ? "completed" : "requested"}">${h.accepting ? "Accepting" : "Paused"}</span><small>New admissions</small></div></div><p class="muted">${h.latitude.toFixed(5)}, ${h.longitude.toFixed(5)}</p>${user.role === "ADMIN" ? `<button class="btn btn-light" data-edit-hospital="${h.id}">Edit facility</button>` : ""}</article>`).join("")}</div>`;
  }
  if (page === "ambulances") {
    el.innerHTML = `<div class="directory-grid">${data.ambulances.map((a) => `<article class="surface directory-card"><span class="eyebrow teal">${esc(a.vehicleType)} LIFE SUPPORT</span><h3 class="mt-2">${esc(a.code)}</h3><p class="muted">${esc(a.driverName)}</p><div class="card-meta"><span class="badge-status ${a.status === "AVAILABLE" ? "completed" : a.status === "ASSIGNED" ? "assigned" : "cancelled"}">${pretty(a.status)}</span></div><p class="muted">Location updated ${esc(fmtTime(a.locationUpdatedAt))}</p><button class="btn btn-light" data-edit-ambulance="${a.id}" ${a.status === "ASSIGNED" ? "disabled" : ""}>Edit vehicle</button></article>`).join("")}</div>`;
  }
  if (page === "users") {
    try {
      accounts = await api("/admin/users");
      if (page !== "users") return;
      el.innerHTML = `<div class="surface table-responsive"><table class="table request-table"><thead><tr><th>PERSON</th><th>ROLE</th><th>ACCOUNT</th><th>ACTION</th></tr></thead><tbody>${accounts.map((u) => `<tr><td><strong>${esc(u.name)}</strong><small>${esc(u.email)}</small></td><td>${pretty(u.role)}</td><td><span class="badge-status ${u.enabled ? "completed" : "cancelled"}">${u.enabled ? "Active" : "Disabled"}</span></td><td>${u.id !== user.id ? `<button class="btn btn-light btn-sm" data-enable="${u.id}" data-value="${!u.enabled}">${u.enabled ? "Disable" : "Enable"}</button>` : "Current account"}</td></tr>`).join("")}</tbody></table></div>`;
    } catch (e) {
      toast(e.message, true);
    }
  }
  if (page === "project") {
    el.innerHTML = `<article class="surface notes-panel"><h2>AI-Enabled Smart Ambulance Management</h2><p>Emergency Healthcare System Using GPS · PBR VITS · Academic year 2026–2027.</p><h2>Four roles, one connected workflow</h2><p>Users create requests. Dispatch selects an available ambulance and reserves a hospital bed. Drivers update trip progress and share GPS. Hospital staff see incoming details and acknowledge readiness. Administrators manage the network.</p><h2>How dispatch works in this version</h2><p>Critical caller-reported requests are considered first, then urgent, then routine; ties follow creation time. The system compares the nearest three available ambulances with recent locations within 40 km. It chooses the lowest traffic ETA when all comparisons succeed, otherwise it uses consistent distance estimates. Hospital selection uses distance and unreserved bed availability.</p><h2>What “intelligent” means today</h2><p>This is an explainable rules-based baseline, not a trained AI model or medical diagnosis. Real trip data, a trained ETA model and measured accuracy remain future work. Vehicle equipment is recorded but clinical suitability is not inferred automatically.</p><h2>Location and routing</h2><p>GPS is shared only after the driver presses Start GPS sharing and grants browser permission. Dashboards poll every five seconds while open. Road routes use TomTom when a server key is configured; otherwise dashed lines are straight-line estimates, not navigation directions. Route previews are snapshots.</p><h2>Project stack</h2><p>HTML, CSS, JavaScript and Bootstrap · Java 21 / Spring Boot · MySQL / Flyway · Maven. The explicit demo profile uses H2 for a simple local demonstration.</p><h2>Before any real deployment</h2><p>This academic prototype does not connect to actual emergency services. Clinical review, hospital agreements, validated routing, secure HTTPS hosting, privacy controls, monitoring and operational reliability are outside this first version.</p></article>`;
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
  if (!navigator.geolocation) {
    toast("Location is unavailable in this browser.", true);
    return;
  }
  toast("Requesting your location…");
  navigator.geolocation.getCurrentPosition(
    (p) => {
      if (modalType === "form" && $("#f-latitude")) {
        $("#f-latitude").value = p.coords.latitude.toFixed(6);
        $("#f-longitude").value = p.coords.longitude.toFixed(6);
        toast("Location added. Confirm the pickup address before submitting.");
      }
    },
    () =>
      toast(
        "Could not get location. Enter coordinates manually or allow browser location access.",
        true,
      ),
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
  );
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
