// scripts/analyze-ledger-groups.js
// Analyze what types of ledgers are being extracted

require('dotenv').config();
const TallyConnector = require('../src/services/tallyConnector');

async function analyzeLedgerGroups() {
  console.log('\n' + '='.repeat(80));
  console.log('🔍 LEDGER GROUP ANALYSIS');
  console.log('='.repeat(80));
  console.log('\nThis tool shows you EXACTLY what ledger groups are being extracted.\n');

  try {
    const connector = new TallyConnector(
      process.env.TALLY_URL || 'http://localhost:9000',
      process.env.TALLY_COMPANY || '',
      process.env.TALLY_USERNAME || '',
      process.env.TALLY_PASSWORD || ''
    );

    // Test connection
    console.log('📡 Connecting to Tally...');
    const connected = await connector.testConnection();
    if (!connected) {
      console.error('❌ Cannot connect to Tally');
      return;
    }
    console.log('✅ Connected!\n');

    // Fetch ledgers
    console.log('📊 Fetching ledgers...');
    const ledgers = await connector.fetchLedgers();
    console.log(`✅ Fetched ${ledgers.length} ledgers\n`);

    // Analyze parent groups
    const groupCounts = {};
    const groupExamples = {};

    ledgers.forEach(ledger => {
      // Extract parent group (unwrap Tally format)
      let parent = ledger.PARENT;
      if (typeof parent === 'object' && parent._) {
        parent = parent._;
      }
      
      const groupName = parent || 'No Parent Group';
      
      // Count
      groupCounts[groupName] = (groupCounts[groupName] || 0) + 1;
      
      // Store examples (first 3 per group)
      if (!groupExamples[groupName]) {
        groupExamples[groupName] = [];
      }
      if (groupExamples[groupName].length < 3) {
        let name = ledger.NAME;
        if (typeof name === 'object' && name._) {
          name = name._;
        }
        groupExamples[groupName].push(name || 'Unknown');
      }
    });

    // Display results
    console.log('='.repeat(80));
    console.log('📋 LEDGER GROUPS FOUND');
    console.log('='.repeat(80));
    console.log();

    const sortedGroups = Object.entries(groupCounts)
      .sort((a, b) => b[1] - a[1]);

    sortedGroups.forEach(([group, count], index) => {
      const percentage = ((count / ledgers.length) * 100).toFixed(1);
      console.log(`${index + 1}. ${group}`);
      console.log(`   Count: ${count} ledgers (${percentage}%)`);
      console.log(`   Examples:`);
      groupExamples[group].forEach(name => {
        console.log(`     - ${name}`);
      });
      console.log();
    });

    // Summary
    console.log('='.repeat(80));
    console.log('📊 SUMMARY');
    console.log('='.repeat(80));
    console.log();
    console.log(`Total Ledgers: ${ledgers.length}`);
    console.log(`Unique Groups: ${Object.keys(groupCounts).length}`);
    console.log();

    // Check if only Sundry Debtors
    const sundryDebtorsCount = groupCounts['Sundry Debtors'] || 0;
    const otherCount = ledgers.length - sundryDebtorsCount;

    if (otherCount === 0) {
      console.log('✅ CORRECT: Only extracting "Sundry Debtors" (Customers)');
      console.log('   This is the expected behavior for a customer management system.');
    } else if (sundryDebtorsCount === 0) {
      console.log('⚠️  WARNING: Not extracting "Sundry Debtors"!');
      console.log('   You may be getting the wrong ledgers.');
      console.log('   Expected: Customers under "Sundry Debtors" group');
      console.log(`   Getting: ${Object.keys(groupCounts).join(', ')}`);
    } else {
      console.log('⚠️  MIXED EXTRACTION:');
      console.log(`   Sundry Debtors (Customers): ${sundryDebtorsCount} (${((sundryDebtorsCount/ledgers.length)*100).toFixed(1)}%)`);
      console.log(`   Other Groups: ${otherCount} (${((otherCount/ledgers.length)*100).toFixed(1)}%)`);
      console.log();
      console.log('   This means you\'re extracting ledgers from multiple groups.');
      console.log('   For customer management, you typically only want "Sundry Debtors".');
    }

    console.log();
    console.log('='.repeat(80));
    console.log('💡 WHAT THIS MEANS');
    console.log('='.repeat(80));
    console.log();
    console.log('Tally Ledger Group Hierarchy:');
    console.log('  All Accounts');
    console.log('  ├── Sundry Debtors (CUSTOMERS) ← You want this');
    console.log('  ├── Sundry Creditors (VENDORS)');
    console.log('  ├── Bank Accounts');
    console.log('  ├── Cash in Hand');
    console.log('  └── ... other groups');
    console.log();

    if (otherCount > 0) {
      console.log('🔧 TO FIX: If you only want customers:');
      console.log('   1. Check your tallyConnector.js');
      console.log('   2. Ensure <CHILDOF>Sundry Debtors</CHILDOF> is set correctly');
      console.log('   3. Check if your Tally has custom group structures');
      console.log();
    }

    // Check for sub-groups
    console.log('='.repeat(80));
    console.log('🌳 GROUP STRUCTURE ANALYSIS');
    console.log('='.repeat(80));
    console.log();

    const hierarchicalGroups = sortedGroups.filter(([group]) => 
      group.includes('/') || group.includes('\\') || group.includes('-')
    );

    if (hierarchicalGroups.length > 0) {
      console.log('Found hierarchical/sub-groups:');
      hierarchicalGroups.forEach(([group, count]) => {
        console.log(`  - ${group} (${count} ledgers)`);
      });
      console.log();
      console.log('This suggests you have custom group structures in Tally.');
      console.log('All these ledgers may be under the main "Sundry Debtors" group.');
    } else {
      console.log('No sub-group hierarchies detected.');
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

analyzeLedgerGroups();