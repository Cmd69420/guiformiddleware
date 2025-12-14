// app/js/renderer.js

let config = {};
let isAutoSyncActive = false;
let nextSyncTimer = null;

console.log("renderer.js loaded");

document.addEventListener("DOMContentLoaded", async () => {
  console.log("DOM fully loaded");

  await loadConfig();
  setupTabs();
  setupEventListeners();
  setupIPCListeners();
  loadLogs();

  addLog("info", "Application started. Ready to sync.");
});

/* ---------------- CONFIG ---------------- */

async function loadConfig() {
  try {
    config = await window.electronAPI.getConfig();

    document.getElementById("tallyUrl").value = config.tallyUrl || "";
    document.getElementById("companyName").value = config.companyName || "";
    document.getElementById("username").value = config.username || "";
    document.getElementById("password").value = config.password || "";
    document.getElementById("backendUrl").value = config.backendUrl || "";
    document.getElementById("middlewareToken").value = config.middlewareToken || "";
    document.getElementById("syncInterval").value = config.syncInterval || 60;
    document.getElementById("autoStart").checked = !!config.autoStart;
    document.getElementById("minimizeToTray").checked = config.minimizeToTray !== false;

    addLog("info", "Configuration loaded");
  } catch (err) {
    console.error(err);
    addLog("error", "Failed to load configuration");
  }
}

/* ---------------- TABS ---------------- */

function setupTabs() {
  const tabs = document.querySelectorAll(".tab");
  const panes = document.querySelectorAll(".tab-pane");

  tabs.forEach(tab => {
    tab.addEventListener("click", () => {
      const target = tab.dataset.tab;

      tabs.forEach(t => t.classList.remove("active"));
      panes.forEach(p => p.classList.remove("active"));

      tab.classList.add("active");
      document.getElementById(`${target}Tab`).classList.add("active");

      if (target === "logs") loadLogs();
    });
  });
}

/* ---------------- EVENTS ---------------- */

function setupEventListeners() {
  document.getElementById("saveConfigBtn").addEventListener("click", saveConfig);
  document.getElementById("testTallyBtn").addEventListener("click", testTally);
  document.getElementById("testBackendBtn").addEventListener("click", testBackend);

  document.getElementById("syncNowBtn").addEventListener("click", syncNow);
  document.getElementById("startAutoSyncBtn").addEventListener("click", startAutoSync);
  document.getElementById("stopAutoSyncBtn").addEventListener("click", stopAutoSync);

  document.getElementById("clearLogsBtn").addEventListener("click", clearLogs);
  document.getElementById("exportLogsBtn").addEventListener("click", exportLogs);
}

/* ---------------- IPC ---------------- */

function setupIPCListeners() {
  window.electronAPI.onSyncStarted(() => {
    addLog("info", "Sync started");
    updateSyncStatus("syncing");
    document.getElementById("progressContainer").style.display = "block";
    disableSyncButtons();
  });

  window.electronAPI.onSyncProgress(data => {
    updateProgress(data.progress || 0, data.step || "");
    addLog("info", data.step || "Working...");
  });

  window.electronAPI.onSyncCompleted(data => {
    const summary = data.summary || {
      total: 0,
      new: 0,
      updated: 0,
      failed: 0
    };

    addLog("success", `Sync completed in ${data.duration || "N/A"}s`);
    addLog(
      "info",
      `Total: ${summary.total}, New: ${summary.new}, Updated: ${summary.updated}, Failed: ${summary.failed}`
    );

    document.getElementById("statTotal").textContent = summary.total;
    document.getElementById("statNew").textContent = summary.new;
    document.getElementById("statUpdated").textContent = summary.updated;
    document.getElementById("statFailed").textContent = summary.failed;

    document.getElementById("statsGrid").style.display = "grid";

    document.getElementById("lastSyncTime").textContent =
      data.timestamp ? formatTimeAgo(new Date(data.timestamp)) : "Just now";

    setTimeout(() => {
      document.getElementById("progressContainer").style.display = "none";
      updateSyncStatus("idle");
      enableSyncButtons();
    }, 1500);
  });

  window.electronAPI.onSyncFailed(data => {
    addLog(
      "error",
      `Sync failed: ${data.error || data.message || "Unknown error"}`
    );

    updateSyncStatus("error");
    updateProgress(0, "Sync failed");

    document.getElementById("statTotal").textContent = "0";
    document.getElementById("statNew").textContent = "0";
    document.getElementById("statUpdated").textContent = "0";
    document.getElementById("statFailed").textContent = "0";

    setTimeout(() => {
      document.getElementById("progressContainer").style.display = "none";
      updateSyncStatus("idle");
      enableSyncButtons();
    }, 1500);
  });

  window.electronAPI.onAutoSyncStarted(data => {
    isAutoSyncActive = true;
    addLog("success", `Auto-sync started (${data.interval} min)`);
    document.getElementById("startAutoSyncBtn").style.display = "none";
    document.getElementById("stopAutoSyncBtn").style.display = "inline-flex";
    startNextSyncCountdown(data.interval);
  });

  window.electronAPI.onAutoSyncStopped(() => {
    isAutoSyncActive = false;
    addLog("warning", "Auto-sync stopped");
    document.getElementById("startAutoSyncBtn").style.display = "inline-flex";
    document.getElementById("stopAutoSyncBtn").style.display = "none";
    clearInterval(nextSyncTimer);
    document.getElementById("nextSyncTime").textContent = "-";
  });
}

/* ---------------- ACTIONS ---------------- */

async function saveConfig() {
  const newConfig = {
    tallyUrl: document.getElementById("tallyUrl").value,
    companyName: document.getElementById("companyName").value,
    username: document.getElementById("username").value,
    password: document.getElementById("password").value,
    backendUrl: document.getElementById("backendUrl").value,
    middlewareToken: document.getElementById("middlewareToken").value,
    syncInterval: Number(document.getElementById("syncInterval").value),
    autoStart: document.getElementById("autoStart").checked,
    minimizeToTray: document.getElementById("minimizeToTray").checked
  };

  const res = await window.electronAPI.saveConfig(newConfig);
  addLog(res.success ? "success" : "error", res.success ? "Configuration saved" : "Save failed");
}

async function testTally() {
  addLog("info", "Testing Tally...");
  const res = await window.electronAPI.testTally({
    tallyUrl: document.getElementById("tallyUrl").value,
    companyName: document.getElementById("companyName").value,
    username: document.getElementById("username").value,
    password: document.getElementById("password").value
  });

  addLog(res.success ? "success" : "error", res.success ? "Tally OK" : res.error);
}

async function testBackend() {
  addLog("info", "Testing backend...");
  const res = await window.electronAPI.testBackend({
    backendUrl: document.getElementById("backendUrl").value
  });

  addLog(res.success ? "success" : "error", res.success ? "Backend OK" : res.error);
}

async function syncNow() {
  addLog("info", "Starting sync...");
  await window.electronAPI.syncNow();
}

async function startAutoSync() {
  await window.electronAPI.startAutoSync();
}

async function stopAutoSync() {
  await window.electronAPI.stopAutoSync();
}

/* ---------------- LOGS ---------------- */

async function loadLogs() {
  const logs = await window.electronAPI.getLogs();
  if (!logs) return;

  const container = document.getElementById("logsContainer");
  container.textContent = logs;
  container.scrollTop = container.scrollHeight;
}

async function clearLogs() {
  await window.electronAPI.clearLogs();
  document.getElementById("logsContainer").textContent = "";
}

async function exportLogs() {
  await window.electronAPI.exportLogs();
}

function addLog(level, msg) {
  const container = document.getElementById("logsContainer");
  const time = new Date().toTimeString().split(" ")[0];
  container.textContent += `${time} [${level.toUpperCase()}] ${msg}\n`;
  container.scrollTop = container.scrollHeight;
}

/* ---------------- UI HELPERS ---------------- */

function updateProgress(percent, label) {
  document.getElementById("progressFill").style.width = `${percent}%`;
  document.getElementById("progressPercent").textContent = `${percent}%`;
  document.getElementById("progressLabel").textContent = label;
}

function updateSyncStatus(text) {
  document.getElementById("syncStatusText").textContent = text;
  document.getElementById("statusMessage").textContent = text;
}

function disableSyncButtons() {
  document.getElementById("syncNowBtn").disabled = true;
  document.getElementById("startAutoSyncBtn").disabled = true;
  document.getElementById("stopAutoSyncBtn").disabled = true;
}

function enableSyncButtons() {
  document.getElementById("syncNowBtn").disabled = false;
  document.getElementById("startAutoSyncBtn").disabled = false;
  document.getElementById("stopAutoSyncBtn").disabled = false;
}

function startNextSyncCountdown(minutes) {
  let next = Date.now() + minutes * 60000;
  clearInterval(nextSyncTimer);

  nextSyncTimer = setInterval(() => {
    const diff = next - Date.now();
    if (diff <= 0) next = Date.now() + minutes * 60000;
    document.getElementById("nextSyncTime").textContent = formatDuration(diff);
  }, 1000);
}

function formatTimeAgo(date) {
  const s = Math.floor((Date.now() - date) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

function formatDuration(ms) {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  return m > 0 ? `in ${m}m ${s % 60}s` : `in ${s}s`;
}
