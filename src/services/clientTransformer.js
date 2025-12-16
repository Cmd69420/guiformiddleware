// src/services/clientTransformer.js - Enhanced Data Cleaning Service
class ClientTransformer {
  constructor(options = {}) {
    this.debug = options.debug || false;
    this.extractionStats = {
      attempted: 0,
      successful: 0,
      nameExtracted: 0,
      emailExtracted: 0,
      phoneExtracted: 0,
      addressExtracted: 0,
      pincodeExtracted: 0
    };
  }

  transform(ledger) {
    this.extractionStats.attempted++;

    try {
      // Extract all fields
      const name = this.cleanName(this.unwrapTallyValue(ledger.NAME) || this.unwrapTallyValue(ledger.MAILINGNAME) || 'Unknown');
      const email = this.extractEmail(ledger);
      const phone = this.extractPhone(ledger);
      const address = this.extractAddress(ledger);
      const pincode = this.extractPincode(ledger);
      
      // Update stats
      if (name && name !== 'Unknown') this.extractionStats.nameExtracted++;
      if (email) this.extractionStats.emailExtracted++;
      if (phone) this.extractionStats.phoneExtracted++;
      if (address) this.extractionStats.addressExtracted++;
      if (pincode) this.extractionStats.pincodeExtracted++;

      const client = {
        tally_guid: this.unwrapTallyValue(ledger.GUID) || null,
        name: name,
        email: email,
        phone: phone,
        address: address,
        pincode: pincode,
        latitude: null,
        longitude: null,
        status: 'active',
        notes: this.buildNotes(ledger),
        source: 'tally',
        mailing_names: this.extractMailingNames(ledger),
        // Additional metadata
        raw_parent: this.unwrapTallyValue(ledger.PARENT) || null,
        raw_state: this.unwrapTallyValue(ledger.STATENAME) || null,
        raw_country: this.unwrapTallyValue(ledger.COUNTRYNAME) || null
      };

      if (this.debug) {
        console.log('\n--- Transform Debug ---');
        console.log('Input:', JSON.stringify(ledger, null, 2));
        console.log('Output:', JSON.stringify(client, null, 2));
      }

      this.extractionStats.successful++;
      return client;

    } catch (err) {
      console.error(`❌ Failed to transform ledger:`, err.message);
      if (this.debug) {
        console.error('Ledger data:', JSON.stringify(ledger, null, 2));
      }
      return null;
    }
  }

  transformBatch(ledgers) {
    console.log(`📄 Transforming ${ledgers.length} ledgers...`);
    
    const clients = ledgers
      .map(l => this.transform(l))
      .filter(Boolean)
      .filter(c => c.name && c.name !== 'Unknown');
    
    console.log(`✅ Transformed ${clients.length} valid clients`);
    console.log('\n📊 Extraction Statistics:');
    console.log(`   Attempted: ${this.extractionStats.attempted}`);
    console.log(`   Successful: ${this.extractionStats.successful}`);
    console.log(`   Names: ${this.extractionStats.nameExtracted} (${(this.extractionStats.nameExtracted/this.extractionStats.attempted*100).toFixed(1)}%)`);
    console.log(`   Emails: ${this.extractionStats.emailExtracted} (${(this.extractionStats.emailExtracted/this.extractionStats.attempted*100).toFixed(1)}%)`);
    console.log(`   Phones: ${this.extractionStats.phoneExtracted} (${(this.extractionStats.phoneExtracted/this.extractionStats.attempted*100).toFixed(1)}%)`);
    console.log(`   Addresses: ${this.extractionStats.addressExtracted} (${(this.extractionStats.addressExtracted/this.extractionStats.attempted*100).toFixed(1)}%)`);
    console.log(`   Pincodes: ${this.extractionStats.pincodeExtracted} (${(this.extractionStats.pincodeExtracted/this.extractionStats.attempted*100).toFixed(1)}%)`);
    
    return clients;
  }

  // Helper to unwrap Tally's {_: "value", TYPE: "String"} format
  unwrapTallyValue(field) {
    if (!field) return null;
    if (typeof field === 'string') return field;
    if (typeof field === 'object' && field._) return field._;
    if (typeof field === 'object' && field._ === '') return null;
    return null;
  }

  cleanName(name) {
    if (!name) return 'Unknown';
    
    // Remove leading colons (seen in your data: ":A-One Engineering Services")
    name = name.replace(/^:+/, '').trim();
    
    // Remove common prefixes
    name = name.replace(/^(Mr\.|Mrs\.|Ms\.|Dr\.|M\/S|M\/s|Shri|Smt\.)/i, '').trim();
    
    // Remove special characters but keep spaces, commas, hyphens, ampersands, dots, parentheses
    name = name.replace(/[^a-zA-Z0-9\s,\-&.()]/g, '').trim();
    
    // Remove extra spaces
    name = name.replace(/\s+/g, ' ');
    
    return name || 'Unknown';
  }

  extractPhone(ledger) {
    let phones = [];

    // Priority 1: Check standard phone fields
    const phoneFields = ['MOBILE', 'LEDGERPHONE', 'PHONE', 'PHONENUMBER', 'LEDGERCONTACT'];
    
    for (const field of phoneFields) {
      const raw = ledger[field];
      if (!raw) continue;

      const value = this.unwrapTallyValue(raw);
      if (value) {
        const extracted = this.parsePhoneFromText(value);
        if (extracted) phones.push(extracted);
      }
    }

    // Priority 2: Extract from ADDRESS.LIST if no phone found yet
    if (phones.length === 0 && ledger['ADDRESS.LIST']) {
      const addressList = ledger['ADDRESS.LIST'];
      const addresses = addressList.ADDRESS;
      
      if (addresses) {
        const arr = Array.isArray(addresses) ? addresses : [addresses];
        
        for (const line of arr) {
          const lineText = this.unwrapTallyValue(line);
          if (lineText) {
            // Enhanced phone pattern matching
            // Matches: "mobile num :9930051867", "Mo No -9560480035", "phone: 1234567890"
            const phonePatterns = [
              /(?:mobile|mo|phone|tel|contact)[\s:_-]*(?:num|no|number)?[\s:_-]*(\d[\d\s-]{8,14}\d)/gi,
              /\b(\+?91[\s-]?\d{10})\b/g,
              /\b(\d{10})\b/g
            ];
            
            for (const pattern of phonePatterns) {
              const matches = lineText.matchAll(pattern);
              for (const match of matches) {
                const extracted = this.parsePhoneFromText(match[1]);
                if (extracted) {
                  phones.push(extracted);
                  break;
                }
              }
              if (phones.length > 0) break;
            }
            
            if (phones.length > 0) break;
          }
        }
      }
    }

    return phones.length > 0 ? phones[0] : null;
  }

  parsePhoneFromText(text) {
    if (!text) return null;

    // Remove all spaces, dashes, parentheses for cleaning
    let cleaned = text.toString()
      .replace(/[\s\-()]/g, '')
      .replace(/[^\d+]/g, '');
    
    // Remove leading zeros
    cleaned = cleaned.replace(/^0+/, '');

    // Extract first valid 10-digit sequence
    const tenDigitMatch = cleaned.match(/\d{10}/);
    if (tenDigitMatch) {
      return `+91-${tenDigitMatch[0]}`;
    }

    // Handle 12-digit with country code
    if (cleaned.length === 12 && cleaned.startsWith('91')) {
      return `+${cleaned.slice(0, 2)}-${cleaned.slice(2)}`;
    }

    // Handle other formats (7-11 digits)
    if (cleaned.length >= 7 && cleaned.length <= 11) {
      return cleaned;
    }

    return null;
  }

  extractEmail(ledger) {
    let emails = [];

    // Priority 1: Check standard email fields
    const emailFields = ['EMAIL', 'LEDGEREMAIL', 'EMAILID', 'LEDGERCONTACT'];

    for (const field of emailFields) {
      const raw = ledger[field];
      if (!raw) continue;

      const value = this.unwrapTallyValue(raw);
      if (value) {
        const extracted = this.parseEmailFromText(value);
        if (extracted) emails.push(extracted);
      }
    }

    // Priority 2: Extract from ADDRESS.LIST if no email found
    if (emails.length === 0 && ledger['ADDRESS.LIST']) {
      const addressList = ledger['ADDRESS.LIST'];
      const addresses = addressList.ADDRESS;
      
      if (addresses) {
        const arr = Array.isArray(addresses) ? addresses : [addresses];
        
        for (const line of arr) {
          const lineText = this.unwrapTallyValue(line);
          if (lineText) {
            const emailMatch = lineText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
            if (emailMatch) {
              const extracted = this.parseEmailFromText(emailMatch[0]);
              if (extracted) {
                emails.push(extracted);
                break;
              }
            }
          }
        }
      }
    }

    return emails.length > 0 ? emails[0] : null;
  }

  parseEmailFromText(text) {
    if (!text) return null;

    // Clean and validate
    text = text.toString().toLowerCase().trim();

    // Enhanced email validation
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (emailRegex.test(text)) {
      return text;
    }

    // Try to extract email from text
    const emailMatch = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    if (emailMatch) {
      return emailMatch[0].toLowerCase();
    }

    return null;
  }

  extractPincode(ledger) {
    try {
      // Priority 1: PINCODE field
      let pincode = this.unwrapTallyValue(ledger.PINCODE);
      
      if (pincode) {
        const cleaned = this.parsePincodeFromText(pincode);
        if (cleaned) return cleaned;
      }

      // Priority 2: Extract from ADDRESS.LIST
      if (!pincode && ledger['ADDRESS.LIST']) {
        const addressList = ledger['ADDRESS.LIST'];
        const addresses = addressList.ADDRESS;
        
        if (addresses) {
          const arr = Array.isArray(addresses) ? addresses : [addresses];
          
          for (const line of arr) {
            const lineText = this.unwrapTallyValue(line);
            if (lineText) {
              // Look for 6-digit pincode pattern
              const pincodeMatch = lineText.match(/\b[1-9]\d{5}\b/);
              if (pincodeMatch) {
                return pincodeMatch[0];
              }
            }
          }
        }
      }

      return null;

    } catch (err) {
      if (this.debug) {
        console.error(`❌ Error extracting pincode:`, err.message);
      }
      return null;
    }
  }

  parsePincodeFromText(text) {
    if (!text) return null;

    // Clean pincode
    const cleaned = text.toString().trim().replace(/\D/g, '');

    // Validate Indian pincode (6 digits, starts with 1-9)
    if (cleaned.length === 6 && /^[1-9]/.test(cleaned)) {
      return cleaned;
    }

    return null;
  }

  extractAddress(ledger) {
    try {
      let addressParts = [];

      // Extract from ADDRESS.LIST
      const addressList = ledger["ADDRESS.LIST"];
      if (addressList) {
        const addresses = addressList.ADDRESS;
        if (addresses) {
          const arr = Array.isArray(addresses) ? addresses : [addresses];
          const lines = arr
            .map(line => this.unwrapTallyValue(line))
            .filter(Boolean);

          addressParts.push(...lines);
        }
      }

      // Fallback: Single ADDRESS field
      if (addressParts.length === 0 && ledger.ADDRESS) {
        const addr = this.unwrapTallyValue(ledger.ADDRESS);
        if (addr) addressParts.push(addr);
      }

      // Fallback: MAILINGNAME.ADDRESS
      if (addressParts.length === 0 && ledger['MAILINGNAME.ADDRESS']) {
        const addr = this.unwrapTallyValue(ledger['MAILINGNAME.ADDRESS']);
        if (addr) addressParts.push(addr);
      }

      if (addressParts.length === 0) return null;

      // Join and clean
      let address = addressParts.join(", ");
      address = this.cleanAddress(address);

      return address || null;

    } catch (err) {
      if (this.debug) {
        console.error('❌ Error extracting address:', err.message);
      }
      return null;
    }
  }

  cleanAddress(address) {
    if (!address) return null;

    // Remove common labels and their content
    address = address.replace(/(?:contact\s+person\s*[:]*\s*)[^,]*/gi, '');
    address = address.replace(/(?:mobile\s+num\s*[:]*\s*)[^,]*/gi, '');
    address = address.replace(/(?:mo\s+no\s*[:]*\s*)[^,]*/gi, '');
    address = address.replace(/(?:email\s+id\s*[:]*\s*)[^,]*/gi, '');
    address = address.replace(/(?:phone\s*[:]*\s*)[^,]*/gi, '');
    address = address.replace(/(?:tel\s*[:]*\s*)[^,]*/gi, '');
    
    // Remove PAN numbers
    address = address.replace(/\b[A-Z]{5}\d{4}[A-Z]\b/gi, '');
    
    // Remove GST numbers
    address = address.replace(/\b\d{2}[A-Z]{5}\d{4}[A-Z]{1}[A-Z\d]{1}[Z]{1}[A-Z\d]{1}\b/gi, '');
    
    // Remove standalone email addresses
    address = address.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g, '');
    
    // Remove standalone phone numbers
    address = address.replace(/\+?91[\s-]?\d{10}/g, '');
    address = address.replace(/\b\d{10}\b/g, '');
    
    // Remove URLs
    address = address.replace(/https?:\/\/[^\s,]+/gi, '');
    
    // Remove extra punctuation
    address = address.replace(/[_*#]/g, '');
    
    // Clean up spaces and commas
    address = address.replace(/\s+/g, ' ');
    address = address.replace(/,\s*,+/g, ',');
    address = address.replace(/^[,\s]+|[,\s]+$/g, '');
    
    // Remove very short standalone parts
    address = address.split(',')
      .map(part => part.trim())
      .filter(part => part.length > 1)
      .join(', ');

    return address.trim() || null;
  }

  extractMailingNames(ledger) {
    try {
      const mailingList = ledger['MAILINGNAME.LIST'];
      if (!mailingList) return null;

      const names = mailingList.MAILINGNAME;
      if (!names) return null;

      const arr = Array.isArray(names) ? names : [names];
      const cleaned = arr
        .map(n => this.unwrapTallyValue(n))
        .filter(Boolean)
        .join(', ');

      return cleaned || null;
    } catch (err) {
      return null;
    }
  }

  buildNotes(ledger) {
    const notes = [];

    const parent = this.unwrapTallyValue(ledger.PARENT);
    if (parent) {
      notes.push(`Group: ${parent}`);
    }

    const state = this.unwrapTallyValue(ledger.STATENAME);
    if (state) {
      notes.push(`State: ${state}`);
    }

    const balance = this.unwrapTallyValue(ledger.OPENINGBALANCE);
    if (balance) {
      notes.push(`Opening Balance: ${balance}`);
    }

    notes.push('Synced from Tally');

    return notes.join(' | ');
  }

  getStats() {
    return this.extractionStats;
  }

  resetStats() {
    this.extractionStats = {
      attempted: 0,
      successful: 0,
      nameExtracted: 0,
      emailExtracted: 0,
      phoneExtracted: 0,
      addressExtracted: 0,
      pincodeExtracted: 0
    };
  }
}

module.exports = ClientTransformer;