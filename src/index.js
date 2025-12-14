import cron from 'node-cron';
import { config } from './config/config.js';
import { logger } from './utils/logger.js';
import SyncService from './services/syncService.js';

const syncService = new SyncService();

// Schedule automatic syncs
logger.info(`📅 Scheduling sync with cron: ${config.sync.interval}`);

cron.schedule(config.sync.interval, async () => {
  logger.info('⏰ Scheduled sync triggered');
  await syncService.performSync();
});

logger.info('🎯 Tally Sync Middleware is running');
logger.info(`   Tally URL: ${config.tally.url()}`);
logger.info(`   Backend URL: ${config.backend.url}`);
logger.info(`   Sync Interval: ${config.sync.interval}`);
logger.info('');
logger.info('💡 To run manual sync: npm run sync');
logger.info('💡 To test connection: npm test');