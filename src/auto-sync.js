import SyncService from "./services/syncService.js";
import { logger } from "./utils/logger.js";

const syncService = new SyncService();
const INTERVAL = 3 * 60 * 1000; // 3 minutes

async function runAutoSync() {
  logger.info("🔁 Auto-sync triggered...");

  const result = await syncService.performSync();

  if (result.success) {
    logger.info(`✔️ Auto-sync success — New: ${result.new}, Updated: ${result.updated}, Failed: ${result.failed}`);
  } else {
    logger.error(`❌ Auto-sync failed — ${result.error}`);
  }

  logger.info(`⏳ Next sync in 3 minutes...`);
}

// run immediately
runAutoSync();

// run every interval
setInterval(() => {
  runAutoSync();
}, INTERVAL);
