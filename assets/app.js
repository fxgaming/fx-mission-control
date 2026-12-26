const POLL_MS = 2000;
const PT = "America/Los_Angeles";

const ui = {
  paused: false,
  search: "",
  expandedCategories: new Set(),
  expandedProjects: new Set(),
  defaultsApplied: false,
  lastUpdatedAt: "",
  timer: null,
  state: null,
};

const els = {
  liveDot: document.getElementById("liveDot"),
  syncLabel: document.getElementById("syncLabel"),
  syncTime: document.getElementById("syncTime"),
  hairline: document.getElementById("syncHairline"),
  pauseBtn: document.getElementById("pauseBtn"),
  refreshBtn: document.getElementById("refreshBtn"),
  quickBtn: document.getElementById("quickBtn"),
  countActive: document.getElementById("countActive"),
  countLive: document.getElementById("countLive"),
  countLinks: document.getElementById("countLinks"),
  workstreamMeta: document.getElementById("workstreamMeta"),
  projectGrid: document.getElementById("projectGrid"),
  categoryList: document.getElementById("categoryList"),
  searchInput: document.getElementById("searchInput"),
  expandAllBtn: document.getElementById("expandAllBtn"),
  collapseAllBtn: document.getElementById("collapseAllBtn"),
  toast: document.getElementById("toast"),
  drawer: document.getElementById("drawer"),
  drawerBackdrop: document.getElementById("drawerBackdrop"),
  closeDrawerBtn: document.getElementById("closeDrawerBtn"),
  projectForm: document.getElementById("projectForm"),
  projectSelect: document.getElementById("projectSelect"),
  statusSelect: document.getElementById("statusSelect"),
  overallInput: document.getElementById("overallInput"),
  etaInput: document.getElementById("etaInput"),
  noteInput: document.getElementById("noteInput"),
  linkForm: document.getElementById("linkForm"),
  categorySelect: document.getElementById("categorySelect"),
  linkTitle: document.getElementById("linkTitle"),
  linkUrl: document.getElementById("linkUrl"),
  linkBadge: document.getElementById("linkBadge"),
  linkNote: document.getElementById("linkNote"),
};

function pillClass(status) {
  return String(status || "").toLowerCase().replace(/\s+/g, "-");
}

function formatPt(iso) {
  const date = iso ? new Date(iso) : new Date();
  return new Intl.DateTimeFormat("en-US", {
    timeZone: PT,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date) + " PT";
}

function restartHairline() {
  els.hairline.classList.remove("run");
  void els.hairline.offsetWidth;
  if (!ui.paused) els.hairline.classList.add("run");
}

function showToast(text) {
  els.toast.hidden = false;
  els.toast.textContent = text;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => {
    els.toast.hidden = true;
  }, 1400);
}

function matchesQuery(link, query) {
  if (!query) return true;
  const hay = `${link.title} ${link.badge} ${link.note} ${link.url}`.toLowerCase();
  return hay.includes(query);
}

function applyDefaults(state) {
  if (ui.defaultsApplied) return;
  state.categories.forEach((category) => {
    if (category.defaultExpanded) ui.expandedCategories.add(category.id);
  });
  ui.defaultsApplied = true;
}

function renderProjects(state) {
  const grid = els.projectGrid;
  const ids = new Set(state.projects.map((project) => project.id));
  [...grid.children].forEach((node) => {
    if (!ids.has(node.dataset.id)) node.remove();
  });

  state.projects.forEach((project) => {
    let card = grid.querySelector(`[data-id="${CSS.escape(project.id)}"]`);
    if (!card) {
      card = document.createElement("article");
      card.className = "card";
      card.dataset.id = project.id;
      card.innerHTML = `
        <div class="card-head">
          <h3 class="project-name"></h3>
          <span class="pill"></span>
        </div>
        <p class="note"></p>
        <div class="progress-row"><span>Overall</span><span class="pct"></span></div>
        <div class="bar ticks"><span></span></div>
        <button type="button" class="stage-toggle"><span>Stages</span><span class="chevron"></span></button>
        <div class="stages"></div>
        <p class="eta">ETA <strong></strong></p>
      `;
      grid.appendChild(card);
      card.querySelector(".stage-toggle").addEventListener("click", () => {
        if (ui.expandedProjects.has(project.id)) ui.expandedProjects.delete(project.id);
        else ui.expandedProjects.add(project.id);
        renderProjects(ui.state);
      });
    }

    card.querySelector(".project-name").textContent = project.name;
    const pill = card.querySelector(".pill");
    pill.textContent = project.status;
    pill.className = `pill ${pillClass(project.status)}`;
    card.querySelector(".note").textContent = project.statusNote || "";
    card.querySelector(".pct").textContent = `${project.overall}%`;
    const bar = card.querySelector(".bar");
    bar.classList.toggle("paused", project.status === "PAUSED" || project.status === "HOLDING");
    bar.classList.toggle("complete", project.overall >= 100);
    bar.firstElementChild.style.width = `${project.overall}%`;
    card.querySelector(".eta strong").textContent = project.eta;

    const open = ui.expandedProjects.has(project.id);
    const stages = card.querySelector(".stages");
    stages.classList.toggle("open", open);
    card.querySelector(".stage-toggle .chevron").textContent = open ? "▾" : "▸";
    card.querySelector(".stage-toggle span").textContent = `Stages · ${project.stages.length}`;

    const stageKey = JSON.stringify(project.stages);
    if (stages.dataset.key !== stageKey) {
      stages.dataset.key = stageKey;
      stages.innerHTML = project.stages.map((stage) => `
        <div class="stage">
          <div class="progress-row"><span class="stage-name"></span><span class="pct"></span></div>
          <div class="bar ticks"><span></span></div>
          ${stage.note ? `<p class="note"></p>` : ""}
        </div>
      `).join("");
      [...stages.children].forEach((row, index) => {
        const stage = project.stages[index];
        row.querySelector(".stage-name").textContent = stage.name;
        row.querySelector(".pct").textContent = `${stage.progress}%`;
        row.querySelector(".bar span").style.width = `${stage.progress}%`;
        if (stage.note) row.querySelector(".note").textContent = stage.note;
      });
    }
  });
}

function renderCategories(state) {
  const query = ui.search.trim().toLowerCase();
  const list = els.categoryList;
  list.innerHTML = "";

  state.categories.forEach((category) => {
    const links = category.links.filter((link) => matchesQuery(link, query));
    if (query && !links.length) return;

    const open = query ? true : ui.expandedCategories.has(category.id);
    const wrap = document.createElement("section");
    wrap.className = "category";
    wrap.dataset.id = category.id;
    wrap.innerHTML = `
      <button type="button" class="cat-toggle">
        <span class="cat-name"></span>
        <span class="cat-meta"><span class="count-pill"></span><span class="chevron"></span></span>
      </button>
      <div class="links"></div>
    `;
    wrap.querySelector(".cat-name").textContent = category.name;
    wrap.querySelector(".count-pill").textContent = String(query ? links.length : category.links.length);
    wrap.querySelector(".chevron").textContent = open ? "▾" : "▸";
    const panel = wrap.querySelector(".links");
    panel.classList.toggle("open", open);

    wrap.querySelector(".cat-toggle").addEventListener("click", () => {
      if (ui.expandedCategories.has(category.id)) ui.expandedCategories.delete(category.id);
      else ui.expandedCategories.add(category.id);
      els.categoryList.dataset.signature = "";
      renderCategories(ui.state);
    });

    links.forEach((link) => {
      const row = document.createElement("div");
      row.className = "link-row";
      row.innerHTML = `
        <div>
          <div class="link-title"></div>
          <p class="link-note"></p>
        </div>
        <div class="link-actions">
          <button type="button" class="icon-btn copy-btn">Copy</button>
          <a class="icon-btn" target="_blank" rel="noopener noreferrer">Open</a>
        </div>
      `;
      const title = row.querySelector(".link-title");
      title.textContent = link.title;
      if (link.badge) {
        const badge = document.createElement("span");
        badge.className = "badge";
        badge.textContent = link.badge;
        title.appendChild(badge);
      }
      row.querySelector(".link-note").textContent = link.note || link.url;
      const openLink = row.querySelector("a");
      openLink.href = link.url;
      row.querySelector(".copy-btn").addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(link.url);
          showToast("Copied");
        } catch {
          showToast("Copy failed");
        }
      });
      panel.appendChild(row);
    });

    list.appendChild(wrap);
  });

  if (!list.children.length) {
    list.innerHTML = `<p class="empty">No links match that search.</p>`;
  }
}

function fillDrawer(state) {
  const selected = els.projectSelect.value;
  els.projectSelect.innerHTML = state.projects.map((project) => `<option value="${project.id}">${project.name}</option>`).join("");
  if ([...els.projectSelect.options].some((opt) => opt.value === selected)) {
    els.projectSelect.value = selected;
  }
  const project = state.projects.find((item) => item.id === els.projectSelect.value) || state.projects[0];
  if (project) {
    els.statusSelect.value = project.status;
    els.overallInput.value = String(project.overall);
    els.etaInput.value = project.eta;
    els.noteInput.value = project.statusNote || "";
  }
  const catSelected = els.categorySelect.value;
  els.categorySelect.innerHTML = state.categories.map((category) => `<option value="${category.id}">${category.name}</option>`).join("");
  if ([...els.categorySelect.options].some((opt) => opt.value === catSelected)) {
    els.categorySelect.value = catSelected;
  }
}

function render(state) {
  const scrollY = window.scrollY;
  const searchValue = els.searchInput.value;
  ui.state = state;
  applyDefaults(state);
  const counts = state.counts || {};
  els.countActive.textContent = String(counts.active ?? 0);
  els.countLive.textContent = String(counts.live ?? 0);
  els.countLinks.textContent = String(counts.links ?? 0);
  els.workstreamMeta.textContent = `${counts.projects ?? state.projects.length} projects · updated ${formatPt(state.updatedAt)}`;
  els.syncTime.textContent = formatPt(new Date().toISOString());
  renderProjects(state);
  const categorySignature = JSON.stringify({
    categories: state.categories,
    search: ui.search,
    expanded: [...ui.expandedCategories].sort(),
  });
  if (els.categoryList.dataset.signature !== categorySignature) {
    els.categoryList.dataset.signature = categorySignature;
    renderCategories(state);
  }
  els.searchInput.value = searchValue;
  ui.search = searchValue;
  window.scrollTo(0, scrollY);
}

async function fetchStatus({ manual = false } = {}) {
  try {
    const response = await fetch(`./status.json?t=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const state = await response.json();
    els.liveDot.classList.remove("stale");
    if (!ui.paused) els.syncLabel.textContent = "SYNC 2.0s";
    render(state);
    ui.lastUpdatedAt = state.updatedAt;
    restartHairline();
    if (manual) showToast("Refreshed");
  } catch (error) {
    els.liveDot.classList.add("stale");
    els.syncLabel.textContent = "SYNC LOST";
    console.error(error);
  }
}

function startPolling() {
  stopPolling();
  if (ui.paused) return;
  ui.timer = setInterval(() => fetchStatus(), POLL_MS);
}

function stopPolling() {
  if (ui.timer) clearInterval(ui.timer);
  ui.timer = null;
}

function setPaused(paused) {
  ui.paused = paused;
  els.pauseBtn.textContent = paused ? "Resume" : "Pause";
  els.pauseBtn.setAttribute("aria-pressed", paused ? "true" : "false");
  els.liveDot.classList.toggle("paused", paused);
  els.syncLabel.textContent = paused ? "SYNC PAUSED" : "SYNC 2.0s";
  if (paused) {
    stopPolling();
    els.hairline.classList.remove("run");
  } else {
    fetchStatus();
    startPolling();
  }
}

function openDrawer() {
  els.drawer.hidden = false;
  els.drawerBackdrop.hidden = false;
  if (ui.state) fillDrawer(ui.state);
}

function closeDrawer() {
  els.drawer.hidden = true;
  els.drawerBackdrop.hidden = true;
}

els.pauseBtn.addEventListener("click", () => setPaused(!ui.paused));
els.refreshBtn.addEventListener("click", () => fetchStatus({ manual: true }));
els.quickBtn.addEventListener("click", openDrawer);
els.closeDrawerBtn.addEventListener("click", closeDrawer);
els.drawerBackdrop.addEventListener("click", closeDrawer);
els.searchInput.addEventListener("input", () => {
  ui.search = els.searchInput.value;
  els.categoryList.dataset.signature = "";
  if (ui.state) renderCategories(ui.state);
});
els.expandAllBtn.addEventListener("click", () => {
  ui.state?.categories.forEach((category) => ui.expandedCategories.add(category.id));
  els.categoryList.dataset.signature = "";
  if (ui.state) renderCategories(ui.state);
});
els.collapseAllBtn.addEventListener("click", () => {
  ui.expandedCategories.clear();
  els.categoryList.dataset.signature = "";
  if (ui.state) renderCategories(ui.state);
});
els.projectSelect.addEventListener("change", () => {
  if (ui.state) fillDrawer(ui.state);
});
els.projectForm.addEventListener("submit", (event) => {
  event.preventDefault();
  showToast("Read-only on Pages");
});
els.linkForm.addEventListener("submit", (event) => {
  event.preventDefault();
  showToast("Read-only on Pages");
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

fetchStatus();
startPolling();
restartHairline();
