// src/services/tallyConnector.js
// UPDATED: Extract ALL ledgers (no group filtering)

const axios = require('axios');
const xml2js = require('xml2js');
const logger = require("../utils/logger");

class TallyConnector {
  constructor(tallyUrl, companyName, username = '', password = '') {
    this.tallyUrl = tallyUrl || 'http://localhost:9000';
    this.companyName = companyName || '';
    this.username = username || '';
    this.password = password || '';
  }

  async fetchLedgers() {
    try {
      logger.info('📡 Fetching ALL ledgers from Tally...');
      if (this.companyName) {
        logger.info(`🏢 Company: ${this.companyName}`);
      }

      // First, get a count to see how many we're dealing with
      logger.info('📊 Getting ledger count...');
      const count = await this.getLedgerCount();
      logger.info(`📋 Total ledgers in Tally: ${count}`);

      // If more than 10k ledgers, fetch in smaller chunks
      if (count > 10000) {
        logger.info('⚡ Large dataset detected. Using optimized extraction...');
        return await this.fetchLedgersOptimized();
      }

      // Normal fetch for smaller datasets
      const xmlRequest = this.buildLedgerRequest();

      const response = await axios.post(this.tallyUrl, xmlRequest, {
        headers: { 'Content-Type': 'application/xml' },
        timeout: 180000 // 3 minutes
      });

      logger.info('✅ Received response from Tally');

      const parser = new xml2js.Parser({
        explicitArray: false,
        mergeAttrs: true,
        trim: true
      });

      const result = await parser.parseStringPromise(response.data);
      
      // Check for errors
      if (result?.ENVELOPE?.ERROR) {
        const error = result.ENVELOPE.ERROR;
        throw new Error(`Tally Error: ${error}`);
      }

      const ledgers = this.extractLedgers(result);

      logger.info(`📊 Extracted ${ledgers.length} ledgers from Tally`);
      
      // Log group distribution
      this.logGroupDistribution(ledgers);

      return ledgers;

    } catch (error) {
      logger.error('❌ Failed to fetch from Tally:', error.message);
      
      if (error.code === 'ECONNREFUSED') {
        throw new Error('Cannot connect to Tally. Make sure Tally is running and ODBC/HTTP API is enabled.');
      }
      
      if (error.code === 'ECONNABORTED' || error.message.includes('timeout')) {
        throw new Error('Tally request timed out. Dataset might be too large. Try reducing the number of fields or contact support.');
      }
      
      if (error.message.includes('Invalid Username') || 
          error.message.includes('Authentication')) {
        throw new Error('Authentication failed. Check TALLY_USERNAME and TALLY_PASSWORD in .env');
      }
      
      throw error;
    }
  }

  async getLedgerCount() {
    try {
      const xmlRequest = `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>LedgerCount</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVEXPORTFORMAT>$SysName:XML</SVEXPORTFORMAT>
        ${this.companyName ? `<SVCURRENTCOMPANY>${this.escapeXml(this.companyName)}</SVCURRENTCOMPANY>` : ''}
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="LedgerCount">
            <TYPE>Ledger</TYPE>
            <FETCH>NAME</FETCH>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;

      const response = await axios.post(this.tallyUrl, xmlRequest, {
        headers: { 'Content-Type': 'application/xml' },
        timeout: 30000
      });

      const parser = new xml2js.Parser({
        explicitArray: false,
        mergeAttrs: true,
        trim: true
      });

      const result = await parser.parseStringPromise(response.data);
      const ledgers = this.extractLedgers(result);
      
      return ledgers.length;
    } catch (err) {
      logger.warn('⚠️  Could not get ledger count, assuming normal fetch');
      return 0;
    }
  }

  async fetchLedgersOptimized() {
    // For large datasets, fetch essential fields only
    // This is much faster than fetching everything
    logger.info('⚡ Using optimized extraction for large dataset...');
    
    const xmlRequest = `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>OptimizedLedgers</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVEXPORTFORMAT>$SysName:XML</SVEXPORTFORMAT>
        ${this.companyName ? `<SVCURRENTCOMPANY>${this.escapeXml(this.companyName)}</SVCURRENTCOMPANY>` : ''}
        ${this.username ? `<SVUSER>${this.escapeXml(this.username)}</SVUSER>` : ''}
        ${this.password ? `<SVPASSWORD>${this.escapeXml(this.password)}</SVPASSWORD>` : ''}
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="OptimizedLedgers">
            <TYPE>Ledger</TYPE>
            <NATIVEMETHOD>*</NATIVEMETHOD>
            <FETCH>
              NAME,
              GUID,
              PARENT,
              EMAIL,
              LEDGERPHONE,
              MOBILE,
              ADDRESS.LIST,
              PINCODE,
              STATENAME,
              OPENINGBALANCE
            </FETCH>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;

    const response = await axios.post(this.tallyUrl, xmlRequest, {
      headers: { 'Content-Type': 'application/xml' },
      timeout: 180000 // 3 minutes
    });

    logger.info('✅ Received optimized response from Tally');

    const parser = new xml2js.Parser({
      explicitArray: false,
      mergeAttrs: true,
      trim: true
    });

    const result = await parser.parseStringPromise(response.data);
    const ledgers = this.extractLedgers(result);

    logger.info(`📊 Extracted ${ledgers.length} ledgers (optimized mode)`);
    this.logGroupDistribution(ledgers);

    return ledgers;
  }

  buildLedgerRequest() {
    // Extract ALL ledgers - NO group filtering
    return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>AllLedgersCollection</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
        ${this.companyName ? `<SVCURRENTCOMPANY>${this.escapeXml(this.companyName)}</SVCURRENTCOMPANY>` : ''}
        ${this.username ? `<SVUSER>${this.escapeXml(this.username)}</SVUSER>` : ''}
        ${this.password ? `<SVPASSWORD>${this.escapeXml(this.password)}</SVPASSWORD>` : ''}
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="AllLedgersCollection" ISMODIFY="No" ISFIXED="No">
            <TYPE>Ledger</TYPE>
            <NATIVEMETHOD>*</NATIVEMETHOD>
            <FETCH>
              NAME,
              GUID,
              PARENT,
              EMAIL,
              LEDGERPHONE,
              LEDGERCONTACT,
              MOBILE,
              PHONENUMBER,
              ADDRESS.LIST,
              ADDRESS,
              MAILINGNAME,
              MAILINGNAME.ADDRESS,
              MAILINGNAME.LIST,
              STATENAME,
              PINCODE,
              COUNTRYNAME,
              OPENINGBALANCE,
              CLOSINGBALANCE,
              ISREVENUE,
              ISDEEMEDPOSITIVE
            </FETCH>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
  }

  extractLedgers(parsedXml) {
    try {
      const data = parsedXml?.ENVELOPE?.BODY?.DATA;
      if (!data) {
        logger.warn('⚠️ No DATA section in response');
        return [];
      }

      const collection = data.COLLECTION;
      if (!collection) {
        logger.warn('⚠️ No COLLECTION in response');
        return [];
      }

      const ledgers = collection.LEDGER;
      if (!ledgers) {
        logger.warn('⚠️ No LEDGER elements in collection');
        return [];
      }

      // Handle both single ledger and array of ledgers
      const elements = Array.isArray(ledgers) ? ledgers : [ledgers];

      logger.debug(`✅ Found ${elements.length} ledger elements`);
      return elements;

    } catch (err) {
      logger.error("❌ Extraction error:", err.message);
      return [];
    }
  }

  logGroupDistribution(ledgers) {
    try {
      const groupCounts = {};
      
      ledgers.forEach(ledger => {
        const parent = this.unwrapValue(ledger.PARENT) || 'No Parent';
        groupCounts[parent] = (groupCounts[parent] || 0) + 1;
      });

      const sorted = Object.entries(groupCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5);

      logger.info('📊 Top 5 ledger groups:');
      sorted.forEach(([group, count]) => {
        const pct = ((count / ledgers.length) * 100).toFixed(1);
        logger.info(`   ${group}: ${count} (${pct}%)`);
      });
    } catch (err) {
      // Silent fail - this is just for logging
    }
  }

  unwrapValue(field) {
    if (!field) return null;
    if (typeof field === 'string') return field;
    if (typeof field === 'object' && field._) return field._;
    return null;
  }

  escapeXml(text) {
    if (!text) return '';
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  async testConnection() {
    try {
      logger.info('🧪 Testing connection to Tally...');
      logger.info(`🔗 URL: ${this.tallyUrl}`);
      if (this.companyName) {
        logger.info(`🏢 Company: ${this.companyName}`);
      }
      if (this.username) {
        logger.info(`👤 Authentication: Enabled`);
      }

      const xmlRequest = `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Data</TYPE>
    <ID>TestConnection</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
        ${this.companyName ? `<SVCURRENTCOMPANY>${this.escapeXml(this.companyName)}</SVCURRENTCOMPANY>` : ''}
        ${this.username ? `<SVUSER>${this.escapeXml(this.username)}</SVUSER>` : ''}
        ${this.password ? `<SVPASSWORD>${this.escapeXml(this.password)}</SVPASSWORD>` : ''}
      </STATICVARIABLES>
    </DESC>
  </BODY>
</ENVELOPE>`;

      const response = await axios.post(this.tallyUrl, xmlRequest, {
        headers: { "Content-Type": "application/xml" },
        timeout: 5000
      });

      logger.info('✔ Tally connection OK');
      return true;

    } catch (error) {
      logger.error('❌ Failed to connect to Tally:', error.message);
      return false;
    }
  }
}

module.exports = TallyConnector;