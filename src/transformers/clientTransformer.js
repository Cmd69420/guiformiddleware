import { logger } from '../utils/logger.js';

export default class ClientTransformer {
  constructor() {}

  //
  // ======================================================
  // BASIC HELPERS
  // ======================================================
  //

  convertToString(value) {
    if (!value) return "";

    if (typeof value === "string") return value.trim();

    if (Array.isArray(value)) {
      return value
        .map(v => this.convertToString(v))
        .filter(v => v && v.trim() !== "")
        .join(", ");
    }

    if (typeof value === "object") {
      if ("_" in value) return this.convertToString(value._);
      return Object.values(value)
        .map(v => this.convertToString(v))
        .filter(v => v && v.trim() !== "")
        .join(", ");
    }

    return String(value).trim();
  }

  getNestedValue(obj, path) {
    if (!obj || !path) return null;
    return path.split(".").reduce((acc, part) => (acc ? acc[part] : null), obj);
  }

  isValidEmail(email) {
    if (!email) return false;
    return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email);
  }

  //
  // ======================================================
  // UNIVERSAL SCRAPER / TEXT CLEANER
  // ======================================================
  //

  scrubText(text) {
    if (!text) return null;

    let t = this.convertToString(text);

    if (!t || t.trim() === "") return null;

    const lower = t.toLowerCase();

    // remove raw emails
    if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(t)) return null;

    // remove segments containing phone numbers
    if (/\b[0-9]{10}\b/.test(t)) return null;
    if (/[0-9]{5}\s*[0-9]{5}/.test(t)) return null;

    // remove contact keywords entirely
    if (/(mobile|mob|mo no|phone|ph|contact)/.test(lower)) return null;

    // remove personal titles (names)
    if (/^(mr|ms|mrs|shri|smt|m\/s)\b/.test(lower)) return null;

    // remove trailing hyphens
    t = t.replace(/-\s*$/, "");

    // normalize punctuation
    t = t.replace(/,+/g, ",").replace(/\s*,\s*/g, ", ").trim();

    return t.length ? t : null;
  }

  //
  // ======================================================
  // EMAIL EXTRACTION
  // ======================================================
  //

  extractEmail(ledger, address) {
    const fields = [
      "EMAIL",
      "LEDGERCONTACT.EMAIL",
      "MAILINGNAME.EMAIL",
      "CONTACT.EMAIL"
    ];

    for (const field of fields) {
      const raw = this.getNestedValue(ledger, field);
      if (raw) {
        const email = this.convertToString(raw).toLowerCase();
        if (this.isValidEmail(email)) return email;
      }
    }

    // fallback from messy address
    if (address) {
      const match = address.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/gi);
      if (match) return match[0].toLowerCase();
    }

    return null;
  }

  //
  // ======================================================
  // PHONE EXTRACTION
  // ======================================================
  //

  extractPhone(ledger, address) {
    const fields = [
      "MOBILE",
      "MOBILE.NO",
      "CONTACT.MOBILE",
      "LEDGERPHONE",
      "PHONENUMBER",
      "CONTACT.PHONE"
    ];

    for (const field of fields) {
      const raw = this.getNestedValue(ledger, field);
      if (raw) {
        const digits = this.convertToString(raw).replace(/\D/g, "");
        if (digits.length >= 10) return "+91-" + digits.slice(-10);
      }
    }

    if (address) {
      const match = address.match(/\b\d{10}\b/g);
      if (match && match.length > 0) return "+91-" + match[0];
    }

    return null;
  }

  //
  // ======================================================
  // PINCODE EXTRACTION
  // ======================================================
  //

  extractPincode(ledger, address) {
    const direct = this.convertToString(
      ledger.PINCODE || ledger["PIN CODE"] || ledger.POSTAL_CODE
    );

    if (direct && /^[1-9][0-9]{5}$/.test(direct)) return direct;

    if (address) {
      const match = address.match(/\b[1-9][0-9]{5}\b/);
      if (match) return match[0];
    }

    return null;
  }

  //
  // ======================================================
  // ADDRESS CLEANING
  // ======================================================
  //

  extractAddress(ledger) {
  const addrList = ledger["ADDRESS.LIST"];

  if (!addrList) {
    return this.convertToString(ledger.ADDRESS) || null;
  }

  let addr = addrList.ADDRESS;

  // Case 1 — Missing / null
  if (!addr) return null;

  // Case 2 — Single string
  if (typeof addr === "string") {
    return this.convertToString(addr);
  }

  // Case 3 — Object like { _: "Line 1" }
  if (typeof addr === "object" && !Array.isArray(addr)) {
    return this.convertToString(addr._ || addr);
  }

  // Case 4 — Normal array case
  if (Array.isArray(addr)) {
    return addr
      .map(a => this.convertToString(a))
      .filter(v => v && v.trim().length > 1)
      .join(", ");
  }

  return null;
}


  cleanAddress(raw) {
    if (!raw) return null;

    let text = raw;
    text = text.replace(/,+/g, ",").replace(/\s*,\s*/g, ", ").trim();

    let parts = text.split(",").map(p => p.trim()).filter(Boolean);

    const cleaned = [];

    for (let part of parts) {
      const lower = part.toLowerCase();

      if (/^(mr|ms|mrs|shri|smt|m\/s)\b/.test(lower)) continue;
      if (/(mobile|mob|mo no|phone|ph|contact)/.test(lower)) continue;

      if (/\b[0-9]{10}\b/.test(part)) continue;
      if (/[0-9]{5}\s*[0-9]{5}/.test(part)) continue;

      part = part.replace(/-\s*$/, "").trim();

      if (part.length > 0) cleaned.push(part);
    }

    const finalAddress = cleaned.join(", ");
    return finalAddress.length ? finalAddress : null;
  }

  //
  // ======================================================
  // MAIN LEDGER → CLIENT TRANSFORMER
  // ======================================================
  //

  transform(ledger) {
    if (!ledger) return null;

    // NAME
    let name =
      this.scrubText(ledger.NAME) || this.convertToString(ledger.NAME);
    if (!name) return null;
    name = name.replace(/^[:\- ]+/, "").trim();

    // ADDRESS
    const rawAddress = this.extractAddress(ledger);
    const address = this.cleanAddress(rawAddress);

    // EMAIL + PHONE
    const email = this.extractEmail(ledger, rawAddress);
    const phone = this.extractPhone(ledger, rawAddress);

    // PINCODE
    const pincode = this.extractPincode(ledger, rawAddress);

    // MAILING NAMES
    const mailingRaw = ledger["MAILINGNAME.LIST"]?.MAILINGNAME || [];
    const mailingNames = mailingRaw
      .map(n => this.scrubText(n))
      .filter(Boolean)
      .join(", ");

    // CLEAN PARENT GROUP
    const parentClean =
      this.scrubText(ledger.PARENT) || this.convertToString(ledger.PARENT);

    // NOTES
    const notes =
      `Group: ${parentClean || "Tally"} | ` +
      `Balance: ${this.convertToString(ledger.BALANCE) || "0.00"} | ` +
      `Synced from Tally`;

    return {
      tally_guid: this.convertToString(ledger.GUID),
      name,
      email,
      phone,
      address,
      pincode,
      latitude: null,
      longitude: null,
      status: "active",
      notes,
      source: "tally",
      created_by: null,
      mailing_names: mailingNames || null
    };
  }

  //
  // ======================================================
  // BATCH TRANSFORM (FAST)
  // ======================================================
  //

  transformBatch(ledgers) {
    const results = [];

    for (const ledger of ledgers) {
      try {
        const obj = this.transform(ledger);
        if (obj) results.push(obj);
      } catch (err) {
        logger.error(
          `❌ Transform error for ${this.convertToString(ledger?.NAME)}: ${err.message}`
        );
      }
    }

    return results;
  }
}
