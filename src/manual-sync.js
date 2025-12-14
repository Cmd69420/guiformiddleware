import { logger } from './utils/logger.js';
import SyncService from './services/syncService.js';

const syncService = new SyncService();

logger.info('🔧 Manual sync triggered');

syncService.performSync()
  .then(result => {
    if (result.success) {
      logger.info('✅ Manual sync completed successfully');
      logger.info(JSON.stringify(result, null, 2));
      process.exit(0);
    } else {
      logger.error('❌ Manual sync failed');
      logger.error(result.error || result.message);
      process.exit(1);
    }
  })
  .catch(error => {
    logger.error('❌ Unexpected error:', error.message);
    process.exit(1);
  });