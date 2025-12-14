// src/main.js - Electron Main Process

const { app, BrowserWindow, ipcMain, Tray, Menu, dialog } = require("electron");
const path = require("path");
const Store = require("electron-store");
const TallyConnector = require("./services/tallyConnector");
const ClientTransformer = require("./services/clientTransformer");
const axios = require("axios");
const winston = require("winston");
const fs = require("fs");

/* ---------------- STORE ---------------- */

const store = new Store({
  defaults: {
    tallyUrl: "http://localhost:9000",
    companyName: "",
    username: "",
    password: "",
    backendUrl: "https://geo-track-em3s.onrender.com",
    middlewareToken: "tally-middleware-secret-key-12345",
    syncInterval: 60,
    autoStart: false,
    minimizeToTray: true
  }
});

/* ---------------- LOGGER ---------------- */

const logsDir = path.join(app.getPath("userData"), "logs");
if (!fs.existsSync(logsDir)) fs.mkdirSync(logsDir, { recursive: true });

const logger = winston.createLogger({
  level: "info",
  format: winston.format.combine(
    winston.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss" }),
    winston.format.printf(
      info => `${info.timestamp} [${info.level.toUpperCase()}] ${info.message}`
    )
  ),
  transports: [
    new winston.transports.File({
      filename: path.join(logsDir, "sync.log"),
      maxsize: 5 * 1024 * 1024,
      maxFiles: 5
    }),
    new winston.transports.File({
      filename: path.join(logsDir, "error.log"),
      level: "error"
    })
  ]
});

/* ---------------- GLOBALS ---------------- */

let mainWindow;
let tray;
let syncIntervalTimer;
let isSyncing = false;

/* ---------------- HELPERS ---------------- */

function chunkArray(array, size) {
  const chunks = [];
  for (let i = 0; i < array.length; i += size) {
    chunks.push(array.slice(i, i + size));
  }
  return chunks;
}

function sendToRenderer(channel, data) {
  if (mainWindow?.webContents) {
    mainWindow.webContents.send(channel, data);
  }
}

/* ---------------- WINDOW ---------------- */

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    webPreferences: {
      contextIsolation: true,
      preload: path.join(__dirname, "preload.js")
    }
  });

  mainWindow.loadFile(path.join(__dirname, "../app/index.html"));

  mainWindow.on("close", e => {
    if (store.get("minimizeToTray") && !app.isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
}

/* ---------------- TRAY ---------------- */

function createTray() {
  tray = new Tray(path.join(__dirname, "../assets/icons/icon.png"));

  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Show App", click: () => mainWindow.show() },
      { label: "Sync Now", click: performSync },
      { type: "separator" },
      {
        label: "Quit",
        click: () => {
          app.isQuitting = true;
          app.quit();
        }
      }
    ])
  );
}

/* ---------------- IPC ---------------- */

ipcMain.handle("get-config", () => store.store);

ipcMain.handle("save-config", (_, config) => {
  store.set(config);
  logger.info("Configuration saved");
  return { success: true };
});

ipcMain.handle("test-tally", async (_, config) => {
  const connector = new TallyConnector(
    config.tallyUrl,
    config.companyName,
    config.username,
    config.password
  );
  return (await connector.testConnection())
    ? { success: true }
    : { success: false, error: "Tally connection failed" };
});

ipcMain.handle("test-backend", async (_, config) => {
  await axios.get(`${config.backendUrl}/`);
  return { success: true };
});

ipcMain.handle("sync-now", performSync);
ipcMain.handle("start-auto-sync", startAutoSync);
ipcMain.handle("stop-auto-sync", stopAutoSync);

/* ---------------- SYNC CORE ---------------- */

async function performSync() {
  if (isSyncing) return;

  isSyncing = true;
  const startTime = Date.now();

  try {
    sendToRenderer("sync-started");

    const config = store.store;
    const connector = new TallyConnector(
      config.tallyUrl,
      config.companyName,
      config.username,
      config.password
    );

    sendToRenderer("sync-progress", { step: "Fetching from Tally...", progress: 10 });
    const ledgers = await connector.fetchLedgers();

    sendToRenderer("sync-progress", { step: "Transforming data...", progress: 50 });
    const transformer = new ClientTransformer();
    const clients = transformer.transformBatch(ledgers);

    const batches = chunkArray(clients, 50);

    let summary = {
      total: clients.length,
      new: 0,
      updated: 0,
      failed: 0
    };

    for (let i = 0; i < batches.length; i++) {
      sendToRenderer("sync-progress", {
        step: `Uploading batch ${i + 1} of ${batches.length}`,
        progress: 60 + Math.floor((i / batches.length) * 40)
      });

      try {
        const res = await axios.post(
          `${config.backendUrl}/api/sync/tally-clients`,
          { clients: batches[i] },
          {
            headers: {
              "Content-Type": "application/json",
              "x-middleware-token": config.middlewareToken
            }
          }
        );

        const s = res.data?.summary || {};
        summary.new += s.new || 0;
        summary.updated += s.updated || 0;
        summary.failed += s.failed || 0;

      } catch (err) {
        logger.error(`Batch ${i + 1} failed: ${err.message}`);
        summary.failed += batches[i].length;
      }
    }

    sendToRenderer("sync-completed", {
      duration: ((Date.now() - startTime) / 1000).toFixed(2),
      summary,
      timestamp: new Date().toISOString()
    });

  } catch (err) {
    logger.error(err.message);
    sendToRenderer("sync-failed", { error: err.message });
  } finally {
    isSyncing = false;
  }
}

/* ---------------- AUTO SYNC ---------------- */

function startAutoSync() {
  stopAutoSync();
  syncIntervalTimer = setInterval(performSync, store.get("syncInterval") * 60000);
  performSync();
}

function stopAutoSync() {
  if (syncIntervalTimer) clearInterval(syncIntervalTimer);
}

/* ---------------- APP ---------------- */

app.whenReady().then(() => {
  createWindow();
  createTray();
});

app.on("before-quit", () => {
  app.isQuitting = true;
  stopAutoSync();
});
