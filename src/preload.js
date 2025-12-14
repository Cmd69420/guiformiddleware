// src/preload.js
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // config
  getConfig: () => ipcRenderer.invoke('get-config'),
  saveConfig: (config) => ipcRenderer.invoke('save-config', config),

  // tests
  testTally: (config) => ipcRenderer.invoke('test-tally', config),
  testBackend: (config) => ipcRenderer.invoke('test-backend', config),

  // sync
  syncNow: () => ipcRenderer.invoke('sync-now'),
  startAutoSync: () => ipcRenderer.invoke('start-auto-sync'),
  stopAutoSync: () => ipcRenderer.invoke('stop-auto-sync'),

  // logs
  getLogs: () => ipcRenderer.invoke('get-logs'),
  clearLogs: () => ipcRenderer.invoke('clear-logs'),
  exportLogs: () => ipcRenderer.invoke('export-logs'),

  // listeners
  onSyncStarted: (cb) => ipcRenderer.on('sync-started', cb),
  onSyncProgress: (cb) => ipcRenderer.on('sync-progress', (_, data) => cb(data)),
  onSyncCompleted: (cb) => ipcRenderer.on('sync-completed', (_, data) => cb(data)),
  onSyncFailed: (cb) => ipcRenderer.on('sync-failed', (_, data) => cb(data)),
  onAutoSyncStarted: (cb) => ipcRenderer.on('auto-sync-started', (_, data) => cb(data)),
  onAutoSyncStopped: (cb) => ipcRenderer.on('auto-sync-stopped', cb),
});
