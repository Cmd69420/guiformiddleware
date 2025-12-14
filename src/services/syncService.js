import axios from 'axios';
import { config } from '../config/config.js';
import { logger } from '../utils/logger.js';
import TallyConnector from '../connectors/tallyConnector.js';
import ClientTransformer from '../transformers/clientTransformer.js';

export class SyncService {
  constructor() {
    this.tallyConnector = new TallyConnector();
    this.transformer = new ClientTransformer();
    this.batchSize = 50; // PRODUCTION BATCH SIZE
  }

  async performSync() {
    logger.info('🚀 Starting Tally sync...');
    logger.info(`📍 Backend: ${config.backend.url}`);
    const startTime = Date.now();

    try {
      // Step 1: Fetch ONLY Sundry Debtors
      logger.info('📥 Step 1: Fetching customer ledgers from Tally...');
      const tallyLedgers = await this.tallyConnector.fetchLedgers();

      if (tallyLedgers.length === 0) {
        logger.warn('⚠️  No customer ledgers found in Tally');
        return {
          success: false,
          message: 'No Sundry Debtors found. Make sure you have customer ledgers in Tally.'
        };
      }

      logger.info(`📊 Extracted ${tallyLedgers.length} customer ledgers from Tally`);

      // Step 2: Transform with parsing / cleaning
      logger.info('🔄 Step 2: Transforming and parsing ledger data...');
      const clients = await this.transformer.transformBatch(tallyLedgers);

      logger.info(`✅ Successfully transformed ${clients.length} clients`);
      logger.info('🔍 SAMPLE CLIENT DATA:');
      logger.info(JSON.stringify(clients[0], null, 2));

      // Step 3: Send in batches
      logger.info(`📤 Step 3: Sending clients to backend in batches of ${this.batchSize}...`);

      const result = await this.sendInBatches(clients);

      const duration = ((Date.now() - startTime) / 1000).toFixed(2);

      logger.info(`🏁 Sync completed successfully in ${duration}s`);
      logger.info(`📊 Summary: ${result.summary?.new || 0} new, ${result.summary?.updated || 0} updated`);

      return {
        success: true,
        duration,
        totalLedgers: tallyLedgers.length,
        transformedClients: clients.length,
        ...result
      };

    } catch (error) {
      logger.error('❌ Sync failed:', error.message);
      logger.error('Stack:', error.stack);

      return {
        success: false,
        error: error.message,
        stack: error.stack
      };
    }
  }

  //
  // =====================================================
  // Send data to backend in BATCHES of 50
  // =====================================================
  //
  async sendInBatches(clients) {
    let totalSent = 0;
    let totalNew = 0;
    let totalUpdated = 0;
    let totalFailed = 0;
    const failedRecords = [];

    const totalBatches = Math.ceil(clients.length / this.batchSize);

    logger.info(`📦 Sending ${clients.length} clients in ${totalBatches} batches...`);

    for (let batchIndex = 0; batchIndex < totalBatches; batchIndex++) {
      const batch = clients.slice(
        batchIndex * this.batchSize,
        (batchIndex + 1) * this.batchSize
      );

      const batchNumber = batchIndex + 1;

      logger.info(`\n📦 Batch ${batchNumber}/${totalBatches} — ${batch.length} clients`);

      try {
        const response = await axios.post(
          `${config.backend.url}${config.backend.syncEndpoint}`,
          { clients: batch },
          {
            headers: {
              'Content-Type': 'application/json',
              'X-Middleware-Token': config.backend.middlewareToken
            },
            timeout: 60000, // 60s timeout for big batches
            validateStatus: () => true
          }
        );

        logger.info(`📥 Backend Response Status: ${response.status}`);

        if (response.status >= 400) {
          logger.error(`❌ Batch ${batchNumber} FAILED`);
          logger.error(`Response: ${JSON.stringify(response.data, null, 2)}`);

          totalFailed += batch.length;
          failedRecords.push({
            batch: batchNumber,
            error: response.data
          });
        } else {
          logger.info(`✅ Batch ${batchNumber} succeeded`);

          const summary = response.data.summary || {};
          const newCount = summary.new || 0;
          const updatedCount = summary.updated || 0;

          totalNew += newCount;
          totalUpdated += updatedCount;
          totalSent += batch.length;

          logger.info(`📌 Batch Result → New: ${newCount}, Updated: ${updatedCount}`);
        }

      } catch (error) {
        logger.error(`❌ Batch ${batchNumber} error: ${error.message}`);

        totalFailed += batch.length;
        failedRecords.push({
          batch: batchNumber,
          error: error.message
        });
      }

      // Delay to prevent overloading backend (Render is slow)
      await new Promise(resolve => setTimeout(resolve, 200));
    }

    logger.info('📊 FINAL RESULTS:');
    logger.info(`➡ Sent: ${totalSent}`);
    logger.info(`➡ New: ${totalNew}`);
    logger.info(`➡ Updated: ${totalUpdated}`);
    logger.info(`➡ Failed: ${totalFailed}`);

    return {
      status: totalFailed > 0 ? 'PARTIAL' : 'OK',
      totalClients: clients.length,
      totalSent,
      summary: {
        new: totalNew,
        updated: totalUpdated,
        failed: totalFailed
      },
      failedRecords
    };
  }
}

export default SyncService;
