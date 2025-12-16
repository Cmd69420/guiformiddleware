// scripts/find-missing-ledgers.js
// Find out why we're missing ~2,200 ledgers

require('dotenv').config();
const axios = require('axios');
const xml2js = require('xml2js');
const fs = require('fs');
const path = require('path');

const config = {
  tallyUrl: process.env.TALLY_URL || 'http://localhost:9000',
  companyName: process.env.TALLY_COMPANY || '',
  username: process.env.TALLY_USERNAME || '',
  password: process.env.TALLY_PASSWORD || ''
};

function escapeXml(text) {
  if (!text) return '';
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function unwrapValue(field) {
  if (!field) return null;
  if (typeof field === 'string') return field;
  if (typeof field === 'object' && field._) return field._;
  return null;
}

async function fetchAllLedgersComplete() {
  console.log('📡 Fetching ALL ledgers from Tally (complete extraction)...');
  
  // Request to get EVERYTHING - no filters
  const xmlRequest = `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>AllLedgers</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
        ${config.companyName ? `<SVCURRENTCOMPANY>${escapeXml(config.companyName)}</SVCURRENTCOMPANY>` : ''}
        ${config.username ? `<SVUSER>${escapeXml(config.username)}</SVUSER>` : ''}
        ${config.password ? `<SVPASSWORD>${escapeXml(config.password)}</SVPASSWORD>` : ''}
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="AllLedgers">
            <TYPE>Ledger</TYPE>
            <NATIVEMETHOD>*</NATIVEMETHOD>
            <FETCH>
              NAME,
              GUID,
              PARENT,
              ISREVENUE,
              ISDEEMEDPOSITIVE,
              LEDGERPHONE,
              LEDGERCONTACT,
              EMAIL,
              MOBILE,
              ADDRESS.LIST,
              ADDRESS,
              PINCODE,
              STATENAME,
              COUNTRYNAME,
              OPENINGBALANCE
            </FETCH>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;

  const response = await axios.post(config.tallyUrl, xmlRequest, {
    headers: { 'Content-Type': 'application/xml' },
    timeout: 120000 // 2 minutes for large dataset
  });

  const parser = new xml2js.Parser({ 
    explicitArray: false, 
    mergeAttrs: true, 
    trim: true 
  });
  
  const result = await parser.parseStringPromise(response.data);
  const ledgers = result?.ENVELOPE?.BODY?.DATA?.COLLECTION?.LEDGER;
  
  return Array.isArray(ledgers) ? ledgers : (ledgers ? [ledgers] : []);
}

async function fetchCurrentMethod() {
  console.log('📡 Fetching using current middleware method...');
  
  // Your current connector's method (with CHILDOF filter)
  const xmlRequest = `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>CurrentMethod</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
        ${config.companyName ? `<SVCURRENTCOMPANY>${escapeXml(config.companyName)}</SVCURRENTCOMPANY>` : ''}
        ${config.username ? `<SVUSER>${escapeXml(config.username)}</SVUSER>` : ''}
        ${config.password ? `<SVPASSWORD>${escapeXml(config.password)}</SVPASSWORD>` : ''}
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="CurrentMethod">
            <TYPE>Ledger</TYPE>
            <CHILDOF>Sundry Debtors</CHILDOF>
            <BELONGSTO>Yes</BELONGSTO>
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

  const response = await axios.post(config.tallyUrl, xmlRequest, {
    headers: { 'Content-Type': 'application/xml' },
    timeout: 120000
  });

  const parser = new xml2js.Parser({ 
    explicitArray: false, 
    mergeAttrs: true, 
    trim: true 
  });
  
  const result = await parser.parseStringPromise(response.data);
  const ledgers = result?.ENVELOPE?.BODY?.DATA?.COLLECTION?.LEDGER;
  
  return Array.isArray(ledgers) ? ledgers : (ledgers ? [ledgers] : []);
}

async function findMissing() {
  console.log('\n' + '='.repeat(80));
  console.log('🔍 FINDING MISSING LEDGERS');
  console.log('='.repeat(80));
  console.log('\nAnalyzing why you\'re missing ~2,200 ledgers...\n');

  try {
    // Fetch both ways
    const allLedgers = await fetchAllLedgersComplete();
    console.log(`✅ Total in Tally: ${allLedgers.length} ledgers\n`);

    const currentLedgers = await fetchCurrentMethod();
    console.log(`✅ Currently extracting: ${currentLedgers.length} ledgers\n`);

    const missing = allLedgers.length - currentLedgers.length;

    console.log('='.repeat(80));
    console.log('📊 GAP ANALYSIS');
    console.log('='.repeat(80));
    console.log();
    console.log(`Total ledgers in Tally: ${allLedgers.length}`);
    console.log(`Currently extracting: ${currentLedgers.length}`);
    console.log(`Missing: ${missing} ledgers (${((missing/allLedgers.length)*100).toFixed(1)}%)`);
    console.log();

    if (missing <= 0) {
      console.log('✅ Great! You\'re extracting all ledgers.');
      return;
    }

    // Find which ones are missing
    console.log('🔍 Analyzing missing ledgers...\n');

    const currentGuids = new Set(
      currentLedgers.map(l => unwrapValue(l.GUID)).filter(Boolean)
    );

    const missingLedgers = allLedgers.filter(l => {
      const guid = unwrapValue(l.GUID);
      return guid && !currentGuids.has(guid);
    });

    console.log(`Found ${missingLedgers.length} missing ledgers\n`);

    // Analyze missing ledgers by parent group
    console.log('='.repeat(80));
    console.log('📋 MISSING LEDGERS BY GROUP');
    console.log('='.repeat(80));
    console.log();

    const missingByGroup = {};
    missingLedgers.forEach(ledger => {
      const parent = unwrapValue(ledger.PARENT) || 'No Parent';
      if (!missingByGroup[parent]) {
        missingByGroup[parent] = {
          count: 0,
          examples: []
        };
      }
      missingByGroup[parent].count++;
      if (missingByGroup[parent].examples.length < 3) {
        missingByGroup[parent].examples.push(unwrapValue(ledger.NAME) || 'Unknown');
      }
    });

    const sortedMissing = Object.entries(missingByGroup)
      .sort((a, b) => b[1].count - a[1].count);

    sortedMissing.forEach(([group, data], index) => {
      const pct = ((data.count / missingLedgers.length) * 100).toFixed(1);
      console.log(`${index + 1}. ${group}`);
      console.log(`   Missing: ${data.count} ledgers (${pct}%)`);
      console.log(`   Examples:`);
      data.examples.forEach(name => console.log(`     - ${name}`));
      console.log();
    });

    // Analyze ALL ledgers by group for comparison
    console.log('='.repeat(80));
    console.log('📋 ALL LEDGERS BY GROUP (for reference)');
    console.log('='.repeat(80));
    console.log();

    const allByGroup = {};
    allLedgers.forEach(ledger => {
      const parent = unwrapValue(ledger.PARENT) || 'No Parent';
      allByGroup[parent] = (allByGroup[parent] || 0) + 1;
    });

    const sortedAll = Object.entries(allByGroup).sort((a, b) => b[1] - a[1]);
    
    console.log('Top 15 groups in Tally:');
    sortedAll.slice(0, 15).forEach(([group, count], index) => {
      const pct = ((count / allLedgers.length) * 100).toFixed(1);
      const extracting = allByGroup[group] - (missingByGroup[group]?.count || 0);
      const missing = missingByGroup[group]?.count || 0;
      console.log(`  ${index + 1}. ${group}: ${count} total (${pct}%)`);
      console.log(`     Extracting: ${extracting}, Missing: ${missing}`);
    });

    // Save missing ledgers to file
    console.log('\n' + '='.repeat(80));
    console.log('💾 SAVING DETAILS');
    console.log('='.repeat(80));
    console.log();

    const outputDir = path.join(__dirname, '../preview-output');
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const missingPath = path.join(outputDir, 'missing-ledgers.json');
    fs.writeFileSync(missingPath, JSON.stringify(missingLedgers, null, 2));
    console.log(`✅ Missing ledgers saved to: ${missingPath}`);

    const reportPath = path.join(outputDir, 'missing-ledgers-report.txt');
    const report = generateReport(allLedgers.length, currentLedgers.length, sortedMissing);
    fs.writeFileSync(reportPath, report);
    console.log(`✅ Report saved to: ${reportPath}`);

    // Recommendations
    console.log('\n' + '='.repeat(80));
    console.log('💡 RECOMMENDATIONS');
    console.log('='.repeat(80));
    console.log();

    console.log('To extract ALL 17,068 ledgers, you have 2 options:\n');

    console.log('OPTION 1: Remove the CHILDOF filter (Extract Everything)');
    console.log('  Pros: Gets all ledgers');
    console.log('  Cons: Includes banks, vendors, expenses, etc.');
    console.log('  Use when: You want a complete ledger sync\n');

    console.log('OPTION 2: Keep CHILDOF but add more groups');
    console.log('  Pros: More targeted extraction');
    console.log('  Cons: Need to know which groups to include');
    console.log('  Use when: You want specific ledger types\n');

    console.log('Based on the missing ledgers, you should:');
    if (sortedMissing.length > 0) {
      console.log(`  - Main missing group: ${sortedMissing[0][0]} (${sortedMissing[0][1].count} ledgers)`);
      console.log(`  - Consider if you need these ledgers in your system`);
    }

    console.log();
    console.log('='.repeat(80));
    console.log('✅ ANALYSIS COMPLETE');
    console.log('='.repeat(80));

  } catch (error) {
    console.error('\n❌ Error:', error.message);
    console.error(error.stack);
  }
}

function generateReport(total, current, missingGroups) {
  const lines = [];
  
  lines.push('MISSING LEDGERS REPORT');
  lines.push('='.repeat(80));
  lines.push('');
  lines.push(`Total ledgers in Tally: ${total}`);
  lines.push(`Currently extracting: ${current}`);
  lines.push(`Missing: ${total - current}`);
  lines.push('');
  lines.push('MISSING LEDGERS BY GROUP:');
  lines.push('-'.repeat(80));
  
  missingGroups.forEach(([group, data]) => {
    lines.push('');
    lines.push(`Group: ${group}`);
    lines.push(`Missing: ${data.count} ledgers`);
    lines.push('Examples:');
    data.examples.forEach(name => lines.push(`  - ${name}`));
  });
  
  return lines.join('\n');
}

findMissing();