// src/services/clientTransformer.js - Data Cleaning Service
class ClientTransformer {
  transform(ledger) {
    try {
      const client = {
        tally_guid: ledger.GUID || null,
        name: this.cleanName(ledger.NAME || ledger.MAILINGNAME || 'Unknown'),
        email: this.extractEmail(ledger),
        phone: this.extractPhone(ledger),
        address: this.extractAddress(ledger),
        pincode: this.extractPincode(ledger),
        latitude: null,
        longitude: null,
        status: 'active',
        notes: this.buildNotes(ledger),
        source: 'tally',
        mailing_names: this.extractMailingNames(ledger)
      };

      return client;

    } catch (err) {
      console.error(`❌ Failed to transform ledger:`, err.message);
      return null;
    }
  }

  transformBatch(ledgers) {
    console.log(`📄 Transforming ${ledgers.length} ledgers...`);
    const clients = ledgers
      .map(l => this.transform(l))
      .filter(Boolean)
      .filter(c => c.name && c.name !== 'Unknown'); // Filter out invalid clients
    
    console.log(`✅ Transformed ${clients.length} valid clients`);
    return clients;
  }

  cleanName(name) {
    if (!name) return 'Unknown';
    
    // Remove common prefixes
    let cleaned = name.replace(/^(Mr\.|Mrs\.|Ms\.|Dr\.|M\/S|M\/s)/i, '').trim();
    
    // Remove special characters but keep spaces, commas, and hyphens
    cleaned = cleaned.replace(/[^a-zA-Z0-9\s,\-&.]/g, '').trim();
    
    return cleaned;
  }

  extractPhone(ledger) {
    // Try multiple phone fields
    const raw = ledger.MOBILE || 
                ledger.LEDGERPHONE || 
                ledger.LEDGERCONTACT || 
                ledger.PHONE || 
                ledger.PHONENUMBER;

    if (!raw) return null;

    // Tally sometimes returns object instead of string
    let value = typeof raw === "object" ? raw._ : raw;

    if (!value) return null;

    // Cleanup: remove all non-digits
    value = value.toString().replace(/\D/g, "");

    // Format if 10 digits (Indian format)
    if (value.length === 10) {
      return `+91-${value}`;
    }

    // Return as-is if different length
    if (value.length > 0) {
      return value;
    }

    return null;
  }

  extractEmail(ledger) {
    // Try multiple email fields
    const raw = ledger.EMAIL || 
                ledger.LEDGEREMAIL || 
                ledger.EMAILID ||
                (ledger.LEDGERCONTACT ? ledger.LEDGERCONTACT.EMAIL : null);

    if (!raw) return null;

    // Tally object case
    let value = typeof raw === "object" ? raw._ : raw;

    if (!value) return null;

    // Clean and validate
    value = value.toString().toLowerCase().trim();

    // Basic email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (emailRegex.test(value)) {
      return value;
    }

    return null;
  }

  extractPincode(ledger) {
    try {
      const raw = ledger.PINCODE;

      if (!raw) return null;

      // Tally sometimes returns object instead of string
      let value = typeof raw === "object" ? raw._ : raw;

      if (!value) return null;

      // Clean and validate pincode (Indian pincodes are 6 digits)
      value = value.toString().trim().replace(/\D/g, "");

      // Validate it's a 6-digit pincode starting with 1-9
      if (value.length === 6 && /^[1-9]/.test(value)) {
        return value;
      }

      return null;

    } catch (err) {
      console.error(`❌ Error extracting pincode:`, err.message);
      return null;
    }
  }

  extractAddress(ledger) {
    try {
      let addressParts = [];

      // 1) Multi-line address format: ADDRESS.LIST > ADDRESS
      const addressList = ledger["ADDRESS.LIST"]?.ADDRESS;
      if (addressList) {
        const arr = Array.isArray(addressList) ? addressList : [addressList];
        const lines = arr
          .map(line => {
            if (typeof line === "string") return line;
            if (typeof line === "object" && line._) return line._;
            return "";
          })
          .filter(Boolean);

        addressParts.push(...lines);
      }

      // 2) Single-line address: ADDRESS
      if (ledger.ADDRESS && addressParts.length === 0) {
        const raw = ledger.ADDRESS;
        if (typeof raw === "string") {
          addressParts.push(raw);
        } else if (typeof raw === "object" && raw._) {
          addressParts.push(raw._);
        } else if (Array.isArray(raw)) {
          addressParts.push(...raw);
        }
      }

      // 3) MailingAddress field
      if (ledger['MAILINGNAME.ADDRESS'] && addressParts.length === 0) {
        const raw = ledger['MAILINGNAME.ADDRESS'];
        if (Array.isArray(raw)) {
          addressParts.push(...raw);
        } else if (typeof raw === "string") {
          addressParts.push(raw);
        }
      }

      if (addressParts.length === 0) return null;

      // Clean address: remove PAN, emails, extra phone numbers
      let address = addressParts.join(", ");
      
      // Remove PAN numbers (format: XXXXX1234X)
      address = address.replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, '');
      
      // Remove email addresses from address
      address = address.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g, '');
      
      // Remove phone numbers (10 digits or +91 format)
      address = address.replace(/(\+91[\s-]?)?\d{10}/g, '');
      
      // Remove common labels
      address = address.replace(/(Email Address:|PAN:|Phone:|Mobile:)/gi, '');
      
      // Clean up extra spaces and commas
      address = address.replace(/\s+/g, ' ').replace(/,\s*,/g, ',').trim();
      address = address.replace(/^,|,$/g, '').trim();

      return address || null;

    } catch (err) {
      console.error('❌ Error extracting address:', err.message);
      return null;
    }
  }

  extractMailingNames(ledger) {
    try {
      const mailingList = ledger['MAILINGNAME.LIST'];
      if (!mailingList) return null;

      const names = mailingList.MAILINGNAME;
      if (!names) return null;

      const arr = Array.isArray(names) ? names : [names];
      const cleaned = arr
        .map(n => typeof n === 'string' ? n : n._)
        .filter(Boolean)
        .join(', ');

      return cleaned || null;
    } catch (err) {
      return null;
    }
  }

  buildNotes(ledger) {
    const notes = [];

    if (ledger.PARENT) {
      notes.push(`Group: ${ledger.PARENT}`);
    }

    notes.push('Synced from Tally');

    return notes.join(' | ');
  }
}

module.exports = ClientTransformer;