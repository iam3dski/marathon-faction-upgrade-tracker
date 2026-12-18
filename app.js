const STORAGE_KEY = "marathon_tracker_state_v1";

let appData = null;
let activeFaction = "cyberacme";
let state = loadState();

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && typeof saved === "object") {
      return {
        purchased: saved.purchased || {},
        vault: saved.vault || {}
      };
    }
  } catch (_) {}
  return { purchased: {}, vault: {} };
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

async function init() {
  const res = await fetch("data.json");
  appData = await res.json();
  activeFaction = appData.factions[0].id;

  document.getElementById("reset-btn").addEventListener("click", () => {
    if (confirm("Reset all purchased upgrades and vault counts?")) {
      state = { purchased: {}, vault: {} };
      saveState();
      renderAll();
    }
  });

  renderAll();
}

function calculateTotals() {
  const perFaction = {};
  const totalNeeded = {};
  const creditsPerFaction = {};
  let totalCredits = 0;

  appData.factions.forEach(f => {
    perFaction[f.id] = {};
    creditsPerFaction[f.id] = 0;
  });

  appData.components.forEach(c => {
    totalNeeded[c.id] = 0;
    appData.factions.forEach(f => (perFaction[f.id][c.id] = 0));
  });

  appData.upgrades.forEach(u => {
    if (state.purchased[u.id]) return;

    creditsPerFaction[u.faction] += u.credits || 0;
    totalCredits += u.credits || 0;

    Object.entries(u.costs || {}).forEach(([compId, qty]) => {
      if (perFaction[u.faction]?.[compId] !== undefined) {
        perFaction[u.faction][compId] += qty;
        totalNeeded[compId] += qty;
      }
    });
  });

  return { perFaction, totalNeeded, creditsPerFaction, totalCredits };
}

function renderSummary() {
  const { perFaction, totalNeeded, creditsPerFaction, totalCredits } = calculateTotals();
  const headerRow = document.getElementById("table-header-row");
  const tbody = document.getElementById("table-body");
  const tfoot = document.getElementById("table-foot");

  headerRow.innerHTML =
    `<th>Salvage Component</th>` +
    appData.factions
      .map(f => `<th style="border-top: 4px solid ${f.color}">${f.name}</th>`)
      .join("") +
    `<th>Total Needed</th><th>Minus Vault</th><th>Vault</th>`;

  tbody.innerHTML = "";
  appData.components.forEach(comp => {
    const tr = document.createElement("tr");
    const vaultVal = Number(state.vault[comp.id] || 0);
    const needed = totalNeeded[comp.id];
    const diff = needed - vaultVal;
    const diffClass = diff <= 0 ? "surplus" : "needed";

    let rowHtml = `<td class="rarity-${comp.rarity}">${comp.name}</td>`;
    appData.factions.forEach(f => {
      const val = perFaction[f.id][comp.id];
      rowHtml += `<td>${val > 0 ? val : ""}</td>`;
    });

    rowHtml += `<td>${needed}</td>`;
    rowHtml += `<td class="${diffClass}">${diff}</td>`;
    rowHtml += `<td><input type="number" min="0" class="vault-input" data-comp="${comp.id}" value="${vaultVal}"></td>`;

    tr.innerHTML = rowHtml;
    tbody.appendChild(tr);
  });

  // Credits footer row
  const vaultCredits = Number(state.vault["credits"] || 0);
  const creditDiff = totalCredits - vaultCredits;
  tfoot.innerHTML = `
    <tr>
      <td><strong>Credits</strong></td>
      ${appData.factions.map(f => `<td><strong>${creditsPerFaction[f.id].toLocaleString()}</strong></td>`).join("")}
      <td><strong>${totalCredits.toLocaleString()}</strong></td>
      <td class="${creditDiff <= 0 ? "surplus" : "needed"}"><strong>${creditDiff.toLocaleString()}</strong></td>
      <td><input type="number" min="0" class="vault-input" data-comp="credits" value="${vaultCredits}"></td>
    </tr>
  `;

  // Bind vault input listeners
  document.querySelectorAll(".vault-input").forEach(input => {
    input.addEventListener("input", e => {
      const id = e.target.dataset.comp;
      state.vault[id] = Math.max(0, Number(e.target.value) || 0);
      saveState();
      renderSummaryValuesOnly();
    });
  });
}

// Re-render without losing input focus while typing vault numbers
function renderSummaryValuesOnly() {
  const activeEl = document.activeElement;
  const activeComp = activeEl?.dataset?.comp;
  const pos = activeEl?.selectionStart;

  renderSummary();

  if (activeComp) {
    const newInput = document.querySelector(`.vault-input[data-comp="${activeComp}"]`);
    if (newInput) {
      newInput.focus();
      try { newInput.setSelectionRange(pos, pos); } catch (_) {}
    }
  }
}

function renderTabs() {
  const tabsEl = document.getElementById("faction-tabs");
  tabsEl.innerHTML = "";

  appData.factions.forEach(f => {
    const btn = document.createElement("button");
    btn.className = `tab-btn ${f.id === activeFaction ? "active" : ""}`;
    btn.style.borderBottom = f.id === activeFaction ? `3px solid ${f.color}` : "";
    btn.textContent = f.name;
    btn.addEventListener("click", () => {
      activeFaction = f.id;
      renderTabs();
      renderUpgrades();
    });
    tabsEl.appendChild(btn);
  });
}

function renderUpgrades() {
  const grid = document.getElementById("upgrade-grid");
  const compMap = Object.fromEntries(appData.components.map(c => [c.id, c.name]));
  const upgrades = appData.upgrades.filter(u => u.faction === activeFaction);

  grid.innerHTML = "";
  if (upgrades.length === 0) {
    grid.innerHTML = `<p style="color:#9aa4b2;">No upgrades added for this faction yet. Add them in <code>data.json</code>.</p>`;
    return;
  }

  upgrades.forEach(u => {
    const isDone = !!state.purchased[u.id];
    const card = document.createElement("div");
    card.className = `upgrade-card ${isDone ? "purchased" : ""}`;

    const costChips = [];
    if (u.credits) costChips.push(`<span class="cost-chip">₵${u.credits.toLocaleString()}</span>`);
    Object.entries(u.costs || {}).forEach(([compId, qty]) => {
      costChips.push(`<span class="cost-chip">${compMap[compId] || compId} ×${qty}</span>`);
    });

    card.innerHTML = `
      <div class="upgrade-header">
        <span>${u.icon || "⬡"} ${u.name}</span>
        <span>${isDone ? "✅" : "⬜"}</span>
      </div>
      <div class="upgrade-meta">${u.category} • Level ${u.level}</div>
      <div class="upgrade-costs">${costChips.join("")}</div>
    `;

    card.addEventListener("click", () => {
      const nextValue = !state.purchased[u.id];

      if (u.group) {
        const siblings = appData.upgrades.filter(
          item => item.faction === u.faction && item.group === u.group
        );
        if (nextValue) {
          // Checking a level also checks all lower levels in the same group
          siblings
            .filter(item => item.level <= u.level)
            .forEach(item => (state.purchased[item.id] = true));
        } else {
          // Unchecking a level also unchecks all higher levels in the same group
          siblings
            .filter(item => item.level >= u.level)
            .forEach(item => (state.purchased[item.id] = false));
        }
      } else {
        state.purchased[u.id] = nextValue;
      }

      saveState();
      renderSummary();
      renderUpgrades();
    });

    grid.appendChild(card);
  });
}

function renderAll() {
  renderSummary();
  renderTabs();
  renderUpgrades();
}

init();
