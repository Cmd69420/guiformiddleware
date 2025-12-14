import { logger } from './utils/logger.js';
import TallyConnector from './connectors/tallyConnector.js';

const connector = new TallyConnector();

logger.info('🧪 Testing Tally connection...');

connector.testConnection()
  .then(success => {
    if (success) {
      logger.info('✅ Connection test passed!');
      process.exit(0);
    } else {
      logger.error('❌ Connection test failed');
      process.exit(1);
    }
  });