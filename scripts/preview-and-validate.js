// preview-and-validate.js
// Preview extracted data before sending to server

require('dotenv').config();
const TallyConnector = require('../src/services/tallyConnector');
const ClientTransformer = require('../src/services/clientTransformer');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

// Configuration
const config = {
  tallyUrl: process.env.TALLY_URL || 'http://localhost:9000',
  companyName: process.env.TALLY_COMPANY || '',
  username: process.env.TALLY_USERNAME || '',
  password: process.env.TALLY_PASSWORD || ''
};

// Create preview directory
const previewDir = path.join(__dirname, 'preview-output');
if (!fs.existsSync(previewDir)) {
  fs.mkdirSync(previewDir, { recursive: true });
}

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

function question(prompt) {
  return new Promise((resolve) => {
    rl.question(prompt, resolve);
  });
}

async function previewAndValidate() {
  console.log('\n' + '='.repeat(80));
  console.log('🔍 TALLY DATA PREVIEW & VALIDATION TOOL');
  console.log('='.repeat(80));
  console.log('\nThis tool will:');
  console.log('  1. Extract data from Tally');
  console.log('  2. Save it locally for your review');
  console.log('  3. Generate human-readable reports');
  console.log('  4. Highlight potential issues');
  console.log('  5. Calculate upload size estimate');
  console.log('  6. Let YOU decide before uploading\n');
  console.log('='.repeat(80));
  console.log();

  try {
    // Step 1: Connect to Tally
    console.log('📡 Step 1: Connecting to Tally...\n');
    const connector = new TallyConnector(
      config.tallyUrl,
      config.companyName,
      config.username,
      config.password
    );

    const isConnected = await connector.testConnection();
    if (!isConnected) {
      console.error('❌ Cannot connect to Tally. Exiting.');
      rl.close();
      return;
    }
    console.log('✅ Connected to Tally!\n');

    // Step 2: Fetch data
    console.log('📊 Step 2: Fetching ledgers from Tally...\n');
    const ledgers = await connector.fetchLedgers();
    console.log(`✅ Fetched ${ledgers.length} ledgers\n`);

    if (ledgers.length === 0) {
      console.log('⚠️  No ledgers found. Nothing to preview.');
      rl.close();
      return;
    }

    // Step 3: Transform data
    console.log('🔄 Step 3: Transforming data...\n');
    const transformer = new ClientTransformer({ debug: false });
    const clients = transformer.transformBatch(ledgers);
    console.log();

    // Step 4: Analyze data quality
    console.log('=' .repeat(80));
    console.log('📈 DATA QUALITY ANALYSIS');
    console.log('=' .repeat(80));
    console.log();

    const analysis = analyzeDataQuality(clients);
    displayAnalysis(analysis);

    // Step 5: Save files
    console.log('\n' + '='.repeat(80));
    console.log('💾 SAVING PREVIEW FILES');
    console.log('=' .repeat(80));
    console.log();

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').split('T')[0];
    
    // Save raw JSON
    const rawJsonPath = path.join(previewDir, `${timestamp}_raw-ledgers.json`);
    fs.writeFileSync(rawJsonPath, JSON.stringify(ledgers, null, 2));
    console.log(`✅ Raw ledgers saved: ${rawJsonPath}`);

    // Save transformed JSON
    const transformedJsonPath = path.join(previewDir, `${timestamp}_transformed-clients.json`);
    fs.writeFileSync(transformedJsonPath, JSON.stringify(clients, null, 2));
    console.log(`✅ Transformed clients saved: ${transformedJsonPath}`);

    // Save human-readable report
    const reportPath = path.join(previewDir, `${timestamp}_report.txt`);
    const report = generateHumanReadableReport(clients, analysis);
    fs.writeFileSync(reportPath, report);
    console.log(`✅ Human-readable report saved: ${reportPath}`);

    // Save CSV for Excel review
    const csvPath = path.join(previewDir, `${timestamp}_clients.csv`);
    const csv = generateCSV(clients);
    fs.writeFileSync(csvPath, csv);
    console.log(`✅ CSV file saved: ${csvPath}`);

    // Save issues report
    const issuesPath = path.join(previewDir, `${timestamp}_issues.txt`);
    const issuesReport = generateIssuesReport(clients, analysis);
    fs.writeFileSync(issuesPath, issuesReport);
    console.log(`✅ Issues report saved: ${issuesPath}`);

    // Calculate upload size
    const uploadSize = calculateUploadSize(clients);
    console.log(`\n📦 Estimated upload size: ${uploadSize.readable}`);
    console.log(`   Number of records: ${clients.length}`);
    console.log(`   Average per record: ${uploadSize.avgPerRecord}`);

    // Step 6: Display sample records
    console.log('\n' + '='.repeat(80));
    console.log('👀 SAMPLE RECORDS (First 5)');
    console.log('=' .repeat(80));
    console.log();

    clients.slice(0, 5).forEach((client, index) => {
      console.log(`\n--- Record ${index + 1} ---`);
      console.log(`Name: ${client.name}`);
      console.log(`Email: ${client.email || '❌ MISSING'}`);
      console.log(`Phone: ${client.phone || '❌ MISSING'}`);
      console.log(`Address: ${client.address || '❌ MISSING'}`);
      console.log(`Pincode: ${client.pincode || '❌ MISSING'}`);
      if (client.address) {
        console.log(`Address Length: ${client.address.length} characters`);
        console.log(`Address Preview: ${client.address.substring(0, 100)}${client.address.length > 100 ? '...' : ''}`);
      }
    });

    // Step 7: Show problematic records
    const problematic = findProblematicRecords(clients);
    if (problematic.length > 0) {
      console.log('\n' + '='.repeat(80));
      console.log('⚠️  POTENTIALLY PROBLEMATIC RECORDS');
      console.log('=' .repeat(80));
      console.log();
      
      problematic.slice(0, 10).forEach((record, index) => {
        console.log(`\n${index + 1}. ${record.name}`);
        console.log(`   Issues: ${record.issues.join(', ')}`);
      });

      if (problematic.length > 10) {
        console.log(`\n... and ${problematic.length - 10} more problematic records`);
      }
      console.log(`\nSee ${issuesPath} for complete list`);
    }

    // Step 8: Interactive review
    console.log('\n' + '='.repeat(80));
    console.log('🎯 REVIEW YOUR DATA');
    console.log('=' .repeat(80));
    console.log();
    console.log('All files have been saved to: ' + previewDir);
    console.log();
    console.log('Please review:');
    console.log(`  📄 ${path.basename(reportPath)} - Overview and statistics`);
    console.log(`  📊 ${path.basename(csvPath)} - Open in Excel/Sheets for detailed review`);
    console.log(`  ⚠️  ${path.basename(issuesPath)} - Check problematic records`);
    console.log(`  🔧 ${path.basename(transformedJsonPath)} - Full JSON data`);
    console.log();

    // Interactive menu
    let exit = false;
    while (!exit) {
      console.log('\n' + '='.repeat(80));
      console.log('What would you like to do?');
      console.log('=' .repeat(80));
      console.log('1. View more sample records');
      console.log('2. Search for a specific client');
      console.log('3. Show records missing address');
      console.log('4. Show records missing phone/email');
      console.log('5. Validate a specific address format');
      console.log('6. Export to server (generate upload payload)');
      console.log('7. Exit');
      console.log();

      const choice = await question('Enter your choice (1-7): ');

      switch (choice.trim()) {
        case '1':
          await showMoreSamples(clients);
          break;
        case '2':
          await searchClient(clients);
          break;
        case '3':
          await showMissingAddress(clients);
          break;
        case '4':
          await showMissingContactInfo(clients);
          break;
        case '5':
          await validateAddressFormat(clients);
          break;
        case '6':
          await generateUploadPayload(clients);
          break;
        case '7':
          exit = true;
          break;
        default:
          console.log('Invalid choice. Please try again.');
      }
    }

    console.log('\n✅ Preview complete. Exiting...\n');
    rl.close();

  } catch (error) {
    console.error('\n❌ Error:', error.message);
    console.error(error.stack);
    rl.close();
  }
}

function analyzeDataQuality(clients) {
  const analysis = {
    total: clients.length,
    withEmail: 0,
    withPhone: 0,
    withAddress: 0,
    withPincode: 0,
    withComplete: 0, // Has all fields
    addressLengths: [],
    missingFields: {
      email: [],
      phone: [],
      address: [],
      pincode: []
    }
  };

  clients.forEach(client => {
    if (client.email) analysis.withEmail++;
    else analysis.missingFields.email.push(client.name);

    if (client.phone) analysis.withPhone++;
    else analysis.missingFields.phone.push(client.name);

    if (client.address) {
      analysis.withAddress++;
      analysis.addressLengths.push(client.address.length);
    } else {
      analysis.missingFields.address.push(client.name);
    }

    if (client.pincode) analysis.withPincode++;
    else analysis.missingFields.pincode.push(client.name);

    if (client.email && client.phone && client.address && client.pincode) {
      analysis.withComplete++;
    }
  });

  // Calculate address stats
  if (analysis.addressLengths.length > 0) {
    analysis.addressStats = {
      min: Math.min(...analysis.addressLengths),
      max: Math.max(...analysis.addressLengths),
      avg: Math.round(analysis.addressLengths.reduce((a, b) => a + b, 0) / analysis.addressLengths.length)
    };
  }

  return analysis;
}

function displayAnalysis(analysis) {
  const pct = (count) => ((count / analysis.total) * 100).toFixed(1);

  console.log(`Total Valid Clients: ${analysis.total}`);
  console.log(`Complete Records: ${analysis.withComplete} (${pct(analysis.withComplete)}%)`);
  console.log();
  console.log('Field Coverage:');
  console.log(`  📧 Email:   ${analysis.withEmail} (${pct(analysis.withEmail)}%)`);
  console.log(`  📞 Phone:   ${analysis.withPhone} (${pct(analysis.withPhone)}%)`);
  console.log(`  🏠 Address: ${analysis.withAddress} (${pct(analysis.withAddress)}%)`);
  console.log(`  📮 Pincode: ${analysis.withPincode} (${pct(analysis.withPincode)}%)`);

  if (analysis.addressStats) {
    console.log();
    console.log('Address Statistics:');
    console.log(`  Min length: ${analysis.addressStats.min} chars`);
    console.log(`  Max length: ${analysis.addressStats.max} chars`);
    console.log(`  Avg length: ${analysis.addressStats.avg} chars`);
  }

  // Quality assessment
  console.log();
  const avgCoverage = (analysis.withEmail + analysis.withPhone + analysis.withAddress + analysis.withPincode) / 4 / analysis.total * 100;
  
  let quality;
  if (avgCoverage >= 80) quality = '🟢 EXCELLENT';
  else if (avgCoverage >= 60) quality = '🟡 GOOD';
  else if (avgCoverage >= 40) quality = '🟠 FAIR';
  else quality = '🔴 NEEDS IMPROVEMENT';

  console.log(`Overall Data Quality: ${quality} (${avgCoverage.toFixed(1)}% avg coverage)`);
}

function findProblematicRecords(clients) {
  return clients.map(client => {
    const issues = [];
    
    if (!client.email) issues.push('No email');
    if (!client.phone) issues.push('No phone');
    if (!client.address) issues.push('No address');
    if (!client.pincode) issues.push('No pincode');
    if (client.address && client.address.length < 10) issues.push('Address too short');
    if (client.address && client.address.length > 500) issues.push('Address very long');
    
    return issues.length > 0 ? { name: client.name, issues } : null;
  }).filter(Boolean);
}

function generateHumanReadableReport(clients, analysis) {
  const lines = [];
  
  lines.push('=' .repeat(80));
  lines.push('TALLY CLIENT DATA PREVIEW REPORT');
  lines.push('Generated: ' + new Date().toLocaleString());
  lines.push('=' .repeat(80));
  lines.push('');
  
  lines.push('SUMMARY');
  lines.push('-'.repeat(80));
  lines.push(`Total Clients: ${analysis.total}`);
  lines.push(`Complete Records: ${analysis.withComplete} (${((analysis.withComplete/analysis.total)*100).toFixed(1)}%)`);
  lines.push('');
  
  lines.push('FIELD COVERAGE');
  lines.push('-'.repeat(80));
  lines.push(`Email:   ${analysis.withEmail}/${analysis.total} (${((analysis.withEmail/analysis.total)*100).toFixed(1)}%)`);
  lines.push(`Phone:   ${analysis.withPhone}/${analysis.total} (${((analysis.withPhone/analysis.total)*100).toFixed(1)}%)`);
  lines.push(`Address: ${analysis.withAddress}/${analysis.total} (${((analysis.withAddress/analysis.total)*100).toFixed(1)}%)`);
  lines.push(`Pincode: ${analysis.withPincode}/${analysis.total} (${((analysis.withPincode/analysis.total)*100).toFixed(1)}%)`);
  lines.push('');
  
  if (analysis.addressStats) {
    lines.push('ADDRESS STATISTICS');
    lines.push('-'.repeat(80));
    lines.push(`Min Length: ${analysis.addressStats.min} characters`);
    lines.push(`Max Length: ${analysis.addressStats.max} characters`);
    lines.push(`Avg Length: ${analysis.addressStats.avg} characters`);
    lines.push('');
  }
  
  lines.push('SAMPLE RECORDS (First 10)');
  lines.push('-'.repeat(80));
  clients.slice(0, 10).forEach((client, index) => {
    lines.push('');
    lines.push(`${index + 1}. ${client.name}`);
    lines.push(`   Email: ${client.email || 'N/A'}`);
    lines.push(`   Phone: ${client.phone || 'N/A'}`);
    lines.push(`   Address: ${client.address || 'N/A'}`);
    lines.push(`   Pincode: ${client.pincode || 'N/A'}`);
  });
  
  return lines.join('\n');
}

function generateIssuesReport(clients, analysis) {
  const lines = [];
  
  lines.push('ISSUES AND MISSING DATA REPORT');
  lines.push('=' .repeat(80));
  lines.push('');
  
  if (analysis.missingFields.address.length > 0) {
    lines.push(`MISSING ADDRESS (${analysis.missingFields.address.length} records)`);
    lines.push('-'.repeat(80));
    analysis.missingFields.address.forEach(name => lines.push(`  - ${name}`));
    lines.push('');
  }
  
  if (analysis.missingFields.email.length > 0) {
    lines.push(`MISSING EMAIL (${analysis.missingFields.email.length} records)`);
    lines.push('-'.repeat(80));
    analysis.missingFields.email.slice(0, 20).forEach(name => lines.push(`  - ${name}`));
    if (analysis.missingFields.email.length > 20) {
      lines.push(`  ... and ${analysis.missingFields.email.length - 20} more`);
    }
    lines.push('');
  }
  
  if (analysis.missingFields.phone.length > 0) {
    lines.push(`MISSING PHONE (${analysis.missingFields.phone.length} records)`);
    lines.push('-'.repeat(80));
    analysis.missingFields.phone.slice(0, 20).forEach(name => lines.push(`  - ${name}`));
    if (analysis.missingFields.phone.length > 20) {
      lines.push(`  ... and ${analysis.missingFields.phone.length - 20} more`);
    }
    lines.push('');
  }
  
  return lines.join('\n');
}

function generateCSV(clients) {
  const headers = ['Name', 'Email', 'Phone', 'Address', 'Pincode', 'Status', 'Notes'];
  const rows = [headers];
  
  clients.forEach(client => {
    rows.push([
      client.name || '',
      client.email || '',
      client.phone || '',
      (client.address || '').replace(/"/g, '""'), // Escape quotes
      client.pincode || '',
      client.status || '',
      (client.notes || '').replace(/"/g, '""')
    ].map(field => `"${field}"`));
  });
  
  return rows.map(row => row.join(',')).join('\n');
}

function calculateUploadSize(clients) {
  const json = JSON.stringify(clients);
  const bytes = Buffer.byteLength(json, 'utf8');
  
  return {
    bytes: bytes,
    readable: formatBytes(bytes),
    avgPerRecord: formatBytes(bytes / clients.length)
  };
}

function formatBytes(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(2) + ' KB';
  return (bytes / 1024 / 1024).toFixed(2) + ' MB';
}

// Interactive functions
async function showMoreSamples(clients) {
  const start = await question('\nStarting from record number: ');
  const count = await question('How many records to show: ');
  
  const startNum = parseInt(start) - 1;
  const countNum = parseInt(count);
  
  if (isNaN(startNum) || isNaN(countNum)) {
    console.log('Invalid input.');
    return;
  }
  
  console.log();
  clients.slice(startNum, startNum + countNum).forEach((client, index) => {
    console.log(`\n--- Record ${startNum + index + 1} ---`);
    console.log(`Name: ${client.name}`);
    console.log(`Email: ${client.email || '❌ MISSING'}`);
    console.log(`Phone: ${client.phone || '❌ MISSING'}`);
    console.log(`Address: ${client.address || '❌ MISSING'}`);
    console.log(`Pincode: ${client.pincode || '❌ MISSING'}`);
  });
}

async function searchClient(clients) {
  const query = await question('\nEnter client name to search: ');
  const results = clients.filter(c => 
    c.name.toLowerCase().includes(query.toLowerCase())
  );
  
  if (results.length === 0) {
    console.log('\nNo clients found matching: ' + query);
    return;
  }
  
  console.log(`\nFound ${results.length} matching client(s):\n`);
  results.forEach((client, index) => {
    console.log(`${index + 1}. ${client.name}`);
    console.log(`   Email: ${client.email || 'N/A'}`);
    console.log(`   Phone: ${client.phone || 'N/A'}`);
    console.log(`   Address: ${client.address || 'N/A'}`);
    console.log(`   Pincode: ${client.pincode || 'N/A'}`);
    console.log();
  });
}

async function showMissingAddress(clients) {
  const missing = clients.filter(c => !c.address);
  console.log(`\nClients missing address: ${missing.length}\n`);
  missing.slice(0, 20).forEach((client, index) => {
    console.log(`${index + 1}. ${client.name}`);
  });
  if (missing.length > 20) {
    console.log(`... and ${missing.length - 20} more`);
  }
}

async function showMissingContactInfo(clients) {
  const missing = clients.filter(c => !c.phone || !c.email);
  console.log(`\nClients missing phone or email: ${missing.length}\n`);
  missing.slice(0, 20).forEach((client, index) => {
    const issues = [];
    if (!client.phone) issues.push('No phone');
    if (!client.email) issues.push('No email');
    console.log(`${index + 1}. ${client.name} - ${issues.join(', ')}`);
  });
  if (missing.length > 20) {
    console.log(`... and ${missing.length - 20} more`);
  }
}

async function validateAddressFormat(clients) {
  console.log('\nChecking address formats...\n');
  
  const withAddress = clients.filter(c => c.address);
  const tooShort = withAddress.filter(c => c.address.length < 10);
  const tooLong = withAddress.filter(c => c.address.length > 500);
  const noComma = withAddress.filter(c => !c.address.includes(','));
  
  console.log(`Total with address: ${withAddress.length}`);
  console.log(`Very short (<10 chars): ${tooShort.length}`);
  console.log(`Very long (>500 chars): ${tooLong.length}`);
  console.log(`No comma separator: ${noComma.length}`);
  
  if (tooShort.length > 0) {
    console.log('\nSample short addresses:');
    tooShort.slice(0, 5).forEach(c => {
      console.log(`  ${c.name}: "${c.address}"`);
    });
  }
}

async function generateUploadPayload(clients) {
  console.log('\n' + '='.repeat(80));
  console.log('📤 GENERATE UPLOAD PAYLOAD');
  console.log('=' .repeat(80));
  console.log();
  
  const payloadPath = path.join(previewDir, `upload-payload-${Date.now()}.json`);
  const payload = {
    clients: clients,
    metadata: {
      totalCount: clients.length,
      generatedAt: new Date().toISOString(),
      source: 'tally-middleware-preview'
    }
  };
  
  fs.writeFileSync(payloadPath, JSON.stringify(payload, null, 2));
  console.log(`✅ Upload payload saved to: ${payloadPath}`);
  console.log();
  console.log('You can now:');
  console.log('  1. Review this file');
  console.log('  2. Manually POST it to your server when ready');
  console.log('  3. Or modify your sync code to use this validated data');
  console.log();
  console.log(`Size: ${formatBytes(Buffer.byteLength(JSON.stringify(payload)))}`);
}

// Run the preview tool
previewAndValidate();