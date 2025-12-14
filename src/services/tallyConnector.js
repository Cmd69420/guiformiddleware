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
      logger.info('📡 Fetching SUNDRY DEBTORS (customers) from Tally...');
      if (this.companyName) {
        logger.info(`🏢 Company: ${this.companyName}`);
      }

      const xmlRequest = this.buildLedgerRequest();

      const response = await axios.post(this.tallyUrl, xmlRequest, {
        headers: { 'Content-Type': 'application/xml' },
        timeout: 60000 // Increased timeout for large datasets
      });

      logger.info('✅ Received response from Tally');

      const parser = new xml2js.Parser({
        explicitArray: false,
        mergeAttrs: true,
        trim: true
      });

      const result = await parser.parseStringPromise(response.data);
      
      // Check for authentication error
      if (result?.ENVELOPE?.ERROR) {
        const error = result.ENVELOPE.ERROR;
        throw new Error(`Tally Error: ${error}`);
      }

      const ledgers = this.extractLedgers(result);

      logger.info(`📊 Extracted ${ledgers.length} customer ledgers from Tally`);
      return ledgers;

    } catch (error) {
      logger.error('❌ Failed to fetch from Tally:', error.message);
      
      if (error.code === 'ECONNREFUSED') {
        throw new Error('Cannot connect to Tally. Make sure Tally is running and ODBC/HTTP API is enabled.');
      }
      
      if (error.message.includes('Invalid Username') || 
          error.message.includes('Authentication')) {
        throw new Error('Authentication failed. Check TALLY_USERNAME and TALLY_PASSWORD in .env');
      }
      
      throw error;
    }
  }

  buildLedgerRequest() {
    // ✅ FIXED: Only fetch Sundry Debtors (Customers) using BELONGSTO filter
    return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>SundryDebtorsCollection</ID>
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
          <COLLECTION NAME="SundryDebtorsCollection">
            <TYPE>Ledger</TYPE>
            <BELONGSTO>Yes</BELONGSTO>
            <CHILDOF>Sundry Debtors</CHILDOF>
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
              STATENAME,
              PINCODE,
              COUNTRYNAME,
              OPENINGBALANCE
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

      // Simple ping with basic request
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