
import { DISPOSABLE_DOMAINS, ROLE_BASED_PREFIXES, WELL_KNOWN_LEGIT_DOMAINS, COMMON_DOMAIN_TYPOS, FREE_EMAIL_PROVIDERS, LOW_ENTROPY_LOCAL_PARTS, CORPORATE_PATTERNS } from '../constants';
import { EmailRow, Recommendation } from '../types';

/**
 * Robust RFC 5322 compliant regex for client-side validation
 */
const validateSyntax = (email: string): boolean => {
  const cleanEmail = email.trim();
  const re = /^(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;
  return re.test(cleanEmail);
};

const getDomain = (email: string): string => email.trim().split('@')[1]?.toLowerCase() || '';
const getLocalPart = (email: string): string => email.trim().split('@')[0]?.toLowerCase() || '';

const isDisposable = (domain: string): boolean => {
    const pyDisposables = new Set(["mailinator.com", "10minutemail.com", "guerrillamail.com"]);
    return DISPOSABLE_DOMAINS.has(domain) || pyDisposables.has(domain);
};

const isRoleBased = (localPart: string): boolean => {
    const pyRoles = new Set(["info", "support", "admin", "sales", "contact"]);
    return pyRoles.has(localPart) || ROLE_BASED_PREFIXES.has(localPart);
};

const isFreeProvider = (domain: string): boolean => {
  return FREE_EMAIL_PROVIDERS.has(domain);
};

// Validates against known corporate email patterns (e.g. IBM = first.last)
const validateCorporatePattern = (email: string): { valid: boolean; pattern?: string } => {
  const domain = getDomain(email);
  const local = getLocalPart(email);
  const format = CORPORATE_PATTERNS[domain];

  if (!format) return { valid: true }; // Unknown domain, pass through

  if (format === 'dot') {
    // Expecting first.last (at least one dot)
    // Also ensuring no numbers generally, though some corps allow them. Strict mode: no numbers.
    const hasDot = local.includes('.');
    const hasNumbers = /\d/.test(local);
    // Allow numbers if it's very long (collision) but simple first.last shouldn't have them usually
    if (hasDot && !hasNumbers) return { valid: true, pattern: 'first.last' };
    return { valid: false, pattern: 'first.last' };
  }

  return { valid: true };
};

// Detect keyboard mashing or random strings (e.g. "asdfghjk", "qwer12345", "asdasf")
const isGibberish = (localPart: string): boolean => {
  const lp = localPart.toLowerCase();

  // Explicit blocklist for fake/test users
  if (LOW_ENTROPY_LOCAL_PARTS.has(lp)) return true;
  
  // Length checks
  if (lp.length > 18) return true; // Suspiciously long
  if (lp.length < 3) return true; // Suspiciously short (unless rare)

  // No vowels check (allow numbers, but pure consonants are suspicious)
  if (!/[aeiouy0-9]/.test(lp) && lp.length > 4) return true;

  // Repetition check (aaa)
  if (/(.)\1{2,}/.test(lp)) return true; 
  
  // KEYBOARD MASH DETECTION
  // Checks if the username is composed entirely (or mostly) of keys from a single keyboard row.
  // Row 1: qwertyuiop, Row 2: asdfghjkl, Row 3: zxcvbnm
  const rows = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
  for (const row of rows) {
      let matchCount = 0;
      for (const char of lp) {
          if (row.includes(char)) matchCount++;
      }
      // If 100% of a string > 3 chars is from a single row, it's a mash (e.g. "asdasf")
      if (lp.length > 3 && matchCount === lp.length) return true;
  }
  
  // Common specific mash segments
  const mash = ["asd", "sdf", "dfg", "fgh", "ghj", "hjk", "jkl", "qwe", "wer", "ert", "rty", "tyu", "yui", "uio", "iop", "zxc", "xcv", "cvb", "vbn", "bnm", "12345"];
  if (mash.some(m => lp.includes(m))) return true;

  // High number density (e.g. john1928374)
  const numbers = lp.replace(/[^0-9]/g, "").length;
  if (numbers > 6 || (lp.length > 6 && numbers / lp.length > 0.5)) return true;

  return false;
};

const checkForTypos = (email: string): { suggestion?: string, reason?: string } => {
    const domain = getDomain(email);
    const local = getLocalPart(email);
    
    if (COMMON_DOMAIN_TYPOS.has(domain)) {
        const correctDomain = COMMON_DOMAIN_TYPOS.get(domain);
        return {
            suggestion: `${local}@${correctDomain}`,
            reason: 'Domain Typo'
        };
    }
    return {};
};

const checkAuthenticSignals = (email: string) => {
    const domain = getDomain(email);
    const local = getLocalPart(email);

    if (!validateSyntax(email)) return { status: 'invalid', reason: 'bad_syntax' };
    if (isDisposable(domain)) return { status: 'invalid', reason: 'disposable_domain' };
    
    // Catch made-up emails like "asdasf"
    if (isGibberish(local)) return { status: 'invalid', reason: 'likely_gibberish' }; 
    
    if (isRoleBased(local)) return { status: 'risky', reason: 'role_based' };
    
    // STRICT CORPORATE PATTERN CHECK
    const patternCheck = validateCorporatePattern(email);
    if (!patternCheck.valid) {
      return { status: 'invalid', reason: `pattern_mismatch_${patternCheck.pattern}` };
    }

    // Preliminary DNS logic: verify TLD length and part structure (Simulated MX presence)
    const parts = domain.split('.');
    if (parts.length < 2 || parts[parts.length - 1].length < 2) return { status: 'invalid', reason: 'no_mx' };

    // STRICTER VALIDATION: 
    // Client-side heuristics can ONLY verify the domain exists, NOT the user.
    // Marking these as 'SAFE' causes false positives for fake users on real domains (e.g. fake@isd.com).
    // We default to 'RISKY' (Valid Domain / Catch-All Risk) unless we have a specific reason to trust it.
    
    // Exception: If we have specific knowledge or it matches a strict corporate pattern perfectly, we might lean towards valid,
    // but generally, unknown business domains are Risky without SMTP handshake.
    
    return { status: 'risky', reason: 'domain_valid_only' };
};

const calculateConfidence = (row: EmailRow): number => {
  let score = 70; // Baseline
  const domain = getDomain(row.displayEmail);
  const local = getLocalPart(row.displayEmail);

  if (row.syntaxValid) score += 10;
  // Even well-known domains are risky if we can't verify the user
  if (WELL_KNOWN_LEGIT_DOMAINS.has(domain)) score += 5; 
  if (isRoleBased(local)) score -= 20;
  if (isDisposable(domain)) score -= 80;
  if (isGibberish(local)) score -= 60;

  // Corporate Pattern Bonus/Penalty
  const pattern = validateCorporatePattern(row.displayEmail);
  if (!pattern.valid) score -= 50;
  else if (CORPORATE_PATTERNS[domain]) score += 10; 
  
  // Cap confidence for unverifiable mailboxes
  // If we haven't done a Deep AI Scan, we can't be > 80% sure.
  if (isFreeProvider(domain) || !WELL_KNOWN_LEGIT_DOMAINS.has(domain)) {
     score = Math.min(score, 75); 
  }

  return Math.max(0, Math.min(100, score));
};

export const HeuristicValidationService = {
  validateSyntax,
  getDomain,
  getLocalPart,
  isDisposable,
  isRoleBased,
  isFreeProvider,
  isGibberish,
  checkForTypos,
  checkAuthenticSignals,
  calculateConfidence,
  validateCorporatePattern
};
