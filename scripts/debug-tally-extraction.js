// debug-tally-extraction.js
// Run this script to test and debug Tally data extraction

require('dotenv').config();
const TallyConnector = require('../src/services/tallyConnector');
const ClientTransformer = require('../src/services/clientTransformer');
const fs = require('fs');
const path = require('path');

// Configuration
const config = {
  tallyUrl: process.env.TALLY_URL || 'http://localhost:9000',
  companyName: process.env.TALLY_COMPANY || '',
  username: process.env.TALLY_USERNAME || '',
  password: process.env.TALLY_PASSWORD || ''
};

async function debugTallyExtraction() {
  console.log('🔍 TALLY DATA EXTRACTION DEBUG TOOL\n');
  console.log('=' .repeat(80));
  console.log('Configuration:');
  console.log(`  Tally URL: ${config.tallyUrl}`);
  console.log(`  Company: ${config.companyName || '(using current company)'}`);
  console.log(`  Auth: ${config.username ? 'Enabled' : 'Disabled'}`);
  console.log('=' .repeat(80));
  console.log();

  try {
    // Step 1: Test Connection
    console.log('📡 STEP 1: Testing Tally Connection...\n');
    const connector = new TallyConnector(
      config.tallyUrl,
      config.companyName,
      config.username,
      config.password
    );

    const isConnected = await connector.testConnection();
    if (!isConnected) {
      console.error('❌ Cannot connect to Tally. Please check:');
      console.error('   - Tally is running');
      console.error('   - ODBC/HTTP Server is enabled (F12 > Configure > Enable)');
      console.error('   - Port 9000 is accessible');
      return;
    }
    console.log('✅ Tally connection successful!\n');

    // Step 2: Fetch Raw Ledgers
    console.log('📊 STEP 2: Fetching Ledgers from Tally...\n');
    const ledgers = await connector.fetchLedgers();
    console.log(`✅ Fetched ${ledgers.length} ledgers\n`);

    if (ledgers.length === 0) {
      console.warn('⚠️  No ledgers found! This could mean:');
      console.warn('   - No customers exist under "Sundry Debtors" group');
      console.warn('   - Wrong company selected');
      console.warn('   - Tally group structure is different');
      return;
    }

    // Step 3: Analyze Raw Data
    console.log('=' .repeat(80));
    console.log('📋 STEP 3: RAW LEDGER ANALYSIS');
    console.log('=' .repeat(80));
    console.log();

    // Save raw data for inspection
    const rawDataPath = path.join(__dirname, 'debug-raw-ledgers.json');
    fs.writeFileSync(rawDataPath, JSON.stringify(ledgers, null, 2));
    console.log(`💾 Raw ledger data saved to: ${rawDataPath}\n`);

    // Analyze first 3 ledgers in detail
    console.log('🔬 DETAILED ANALYSIS OF FIRST 3 LEDGERS:\n');
    ledgers.slice(0, 3).forEach((ledger, index) => {
      console.log(`--- LEDGER ${index + 1} ---`);
      console.log(`Name: ${ledger.NAME || ledger.MAILINGNAME || 'N/A'}`);
      console.log(`GUID: ${ledger.GUID || 'N/A'}`);
      console.log(`Parent Group: ${ledger.PARENT || 'N/A'}`);
      console.log();
      
      // Phone Analysis
      console.log('📞 Phone Fields:');
      console.log(`  MOBILE: ${JSON.stringify(ledger.MOBILE)}`);
      console.log(`  LEDGERPHONE: ${JSON.stringify(ledger.LEDGERPHONE)}`);
      console.log(`  LEDGERCONTACT: ${JSON.stringify(ledger.LEDGERCONTACT)}`);
      console.log(`  PHONE: ${JSON.stringify(ledger.PHONE)}`);
      console.log(`  PHONENUMBER: ${JSON.stringify(ledger.PHONENUMBER)}`);
      console.log();

      // Email Analysis
      console.log('📧 Email Fields:');
      console.log(`  EMAIL: ${JSON.stringify(ledger.EMAIL)}`);
      console.log(`  LEDGEREMAIL: ${JSON.stringify(ledger.LEDGEREMAIL)}`);
      console.log(`  EMAILID: ${JSON.stringify(ledger.EMAILID)}`);
      console.log();

      // Address Analysis
      console.log('🏠 Address Fields:');
      console.log(`  ADDRESS: ${JSON.stringify(ledger.ADDRESS)}`);
      console.log(`  ADDRESS.LIST: ${JSON.stringify(ledger['ADDRESS.LIST'])}`);
      console.log(`  MAILINGNAME.ADDRESS: ${JSON.stringify(ledger['MAILINGNAME.ADDRESS'])}`);
      console.log(`  PINCODE: ${JSON.stringify(ledger.PINCODE)}`);
      console.log(`  STATENAME: ${JSON.stringify(ledger.STATENAME)}`);
      console.log(`  COUNTRYNAME: ${JSON.stringify(ledger.COUNTRYNAME)}`);
      console.log();

      // Other Fields
      console.log('📝 Other Fields:');
      console.log(`  MAILINGNAME: ${JSON.stringify(ledger.MAILINGNAME)}`);
      console.log(`  MAILINGNAME.LIST: ${JSON.stringify(ledger['MAILINGNAME.LIST'])}`);
      console.log(`  OPENINGBALANCE: ${JSON.stringify(ledger.OPENINGBALANCE)}`);
      console.log();
      console.log('-'.repeat(80));
      console.log();
    });

    // Step 4: Transform Data
    console.log('=' .repeat(80));
    console.log('🔄 STEP 4: TRANSFORMATION ANALYSIS');
    console.log('=' .repeat(80));
    console.log();

    const transformer = new ClientTransformer();
    const clients = transformer.transformBatch(ledgers);

    console.log(`✅ Transformed ${clients.length} valid clients out of ${ledgers.length} ledgers`);
    console.log(`❌ Filtered out ${ledgers.length - clients.length} invalid entries\n`);

    // Save transformed data
    const transformedDataPath = path.join(__dirname, 'debug-transformed-clients.json');
    fs.writeFileSync(transformedDataPath, JSON.stringify(clients, null, 2));
    console.log(`💾 Transformed client data saved to: ${transformedDataPath}\n`);

    // Analyze transformed data
    console.log('🔬 DETAILED TRANSFORMATION ANALYSIS:\n');
    clients.slice(0, 3).forEach((client, index) => {
      console.log(`--- CLIENT ${index + 1} ---`);
      console.log(`Name: ${client.name}`);
      console.log(`Email: ${client.email || 'NOT EXTRACTED'}`);
      console.log(`Phone: ${client.phone || 'NOT EXTRACTED'}`);
      console.log(`Address: ${client.address || 'NOT EXTRACTED'}`);
      console.log(`Pincode: ${client.pincode || 'NOT EXTRACTED'}`);
      console.log(`Mailing Names: ${client.mailing_names || 'N/A'}`);
      console.log(`Notes: ${client.notes}`);
      console.log();
      console.log('-'.repeat(80));
      console.log();
    });

    // Step 5: Statistics
    console.log('=' .repeat(80));
    console.log('📊 STEP 5: EXTRACTION STATISTICS');
    console.log('=' .repeat(80));
    console.log();

    const stats = {
      total: clients.length,
      withEmail: clients.filter(c => c.email).length,
      withPhone: clients.filter(c => c.phone).length,
      withAddress: clients.filter(c => c.address).length,
      withPincode: clients.filter(c => c.pincode).length,
      withMailingNames: clients.filter(c => c.mailing_names).length
    };

    console.log(`Total Valid Clients: ${stats.total}`);
    console.log(`With Email: ${stats.withEmail} (${((stats.withEmail/stats.total)*100).toFixed(1)}%)`);
    console.log(`With Phone: ${stats.withPhone} (${((stats.withPhone/stats.total)*100).toFixed(1)}%)`);
    console.log(`With Address: ${stats.withAddress} (${((stats.withAddress/stats.total)*100).toFixed(1)}%)`);
    console.log(`With Pincode: ${stats.withPincode} (${((stats.withPincode/stats.total)*100).toFixed(1)}%)`);
    console.log(`With Mailing Names: ${stats.withMailingNames} (${((stats.withMailingNames/stats.total)*100).toFixed(1)}%)`);
    console.log();

    // Step 6: Issues Detection
    console.log('=' .repeat(80));
    console.log('⚠️  STEP 6: POTENTIAL ISSUES DETECTED');
    console.log('=' .repeat(80));
    console.log();

    const issues = [];

    // Check for low extraction rates
    if (stats.withEmail / stats.total < 0.3) {
      issues.push(`❌ Low email extraction rate: ${((stats.withEmail/stats.total)*100).toFixed(1)}%`);
    }
    if (stats.withPhone / stats.total < 0.3) {
      issues.push(`❌ Low phone extraction rate: ${((stats.withPhone/stats.total)*100).toFixed(1)}%`);
    }
    if (stats.withAddress / stats.total < 0.5) {
      issues.push(`❌ Low address extraction rate: ${((stats.withAddress/stats.total)*100).toFixed(1)}%`);
    }

    // Check for specific field issues
    const ledgersWithNestedPhone = ledgers.filter(l => 
      typeof l.MOBILE === 'object' || 
      typeof l.LEDGERPHONE === 'object'
    ).length;

    if (ledgersWithNestedPhone > 0) {
      issues.push(`⚠️  ${ledgersWithNestedPhone} ledgers have nested phone objects (may need better parsing)`);
    }

    const ledgersWithNestedEmail = ledgers.filter(l => 
      typeof l.EMAIL === 'object'
    ).length;

    if (ledgersWithNestedEmail > 0) {
      issues.push(`⚠️  ${ledgersWithNestedEmail} ledgers have nested email objects (may need better parsing)`);
    }

    const ledgersWithComplexAddress = ledgers.filter(l => 
      l['ADDRESS.LIST'] && Array.isArray(l['ADDRESS.LIST'].ADDRESS)
    ).length;

    if (ledgersWithComplexAddress > 0) {
      issues.push(`ℹ️  ${ledgersWithComplexAddress} ledgers have multi-line addresses`);
    }

    if (issues.length === 0) {
      console.log('✅ No major issues detected!');
    } else {
      issues.forEach(issue => console.log(issue));
    }
    console.log();

    // Step 7: Recommendations
    console.log('=' .repeat(80));
    console.log('💡 STEP 7: RECOMMENDATIONS');
    console.log('=' .repeat(80));
    console.log();

    console.log('Based on the analysis, here are recommendations:\n');

    if (stats.withAddress / stats.total < 0.7) {
      console.log('📍 ADDRESS EXTRACTION:');
      console.log('   - Check if addresses are stored in custom fields in Tally');
      console.log('   - Review the ADDRESS.LIST structure in raw data');
      console.log('   - Consider adding more address field mappings');
      console.log();
    }

    if (stats.withEmail / stats.total < 0.5) {
      console.log('📧 EMAIL EXTRACTION:');
      console.log('   - Verify email fields are populated in Tally ledger masters');
      console.log('   - Check if emails are in LEDGERCONTACT nested object');
      console.log();
    }

    if (stats.withPhone / stats.total < 0.5) {
      console.log('📞 PHONE EXTRACTION:');
      console.log('   - Verify phone numbers are entered in Tally');
      console.log('   - Check phone number format (may need parsing improvements)');
      console.log();
    }

    console.log('📁 Review the saved JSON files for detailed inspection:');
    console.log(`   - ${rawDataPath}`);
    console.log(`   - ${transformedDataPath}`);
    console.log();

    console.log('=' .repeat(80));
    console.log('✅ DEBUG ANALYSIS COMPLETE');
    console.log('=' .repeat(80));

  } catch (error) {
    console.error('❌ Error during debugging:');
    console.error(error.message);
    console.error();
    console.error('Stack trace:');
    console.error(error.stack);
  }
}

// Run the debug tool
debugTallyExtraction();