
export const DISPOSABLE_DOMAINS = new Set([
  'tempmail.com', 'throwawaymail.com', 'mailinator.com', 'guerrillamail.com', 
  'yopmail.com', '10minutemail.com', 'sharklasers.com', 'getnada.com',
  'dispostable.com', 'grr.la', 'mailvh.com', 'mytemp.email', 'onemail.com',
  'tempr.email', 'trashmail.com', 'newyork.com', 'mintemail.com', 'ktk.net', 'incognitomail.org',
  'guerrillamail.net', 'guerrillamail.org', 'guerrillamail.biz', 'guerrillamailblock.com',
  'spam4.me', 'sidenotes.com', 'inbox.testmail.app', 'binkmail.com'
]);

export const FREE_EMAIL_PROVIDERS = new Set([
  'gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'aol.com', 'icloud.com', 
  'live.com', 'msn.com', 'protonmail.com', 'mail.com', 'yandex.com', 'zoho.com', 
  'gmx.com', 'me.com', 'mac.com', 'googlemail.com', 'rocketmail.com', 'att.net',
  'comcast.net', 'sbcglobal.net', 'verizon.net'
]);

export const ROLE_BASED_PREFIXES = new Set([
  'admin', 'support', 'info', 'sales', 'marketing', 'contact', 'office', 
  'hr', 'help', 'webmaster', 'billing', 'jobs', 'noreply', 'no-reply',
  'enquiries', 'reception', 'reservations', 'editor', 'finance', 'accounts'
]);

export const COMMON_DOMAIN_TYPOS: Map<string, string> = new Map([
  ['gamil.com', 'gmail.com'],
  ['yaho.com', 'yahoo.com'],
  ['hotmal.com', 'hotmail.com'],
  ['outlook.co', 'outlook.com'],
  ['live.co', 'live.com'],
  ['aol.co', 'aol.com'],
  ['gmal.com', 'gmail.com'],
  ['oulook.com', 'outlook.com'],
  ['yahool.com', 'yahoo.com'],
  ['homail.com', 'hotmail.com'],
  ['gmial.com', 'gmail.com'],
  ['outlok.com', 'outlook.com'],
  ['yahooo.com', 'yahoo.com'],
  ['hotmil.com', 'hotmail.com'],
  ['gnail.com', 'gmail.com'],
  ['otlook.com', 'outlook.com'],
  ['yaho.co.uk', 'yahoo.co.uk'],
  ['hotmail.co.uk', 'hotmail.co.uk'],
  ['googlemail.co', 'googlemail.com'],
  ['gooogle.com', 'google.com']
]);

export const WELL_KNOWN_LEGIT_DOMAINS = new Set([
  // Consumer / Global (These are legit domains, but mailbox check is hard)
  'gmail.com', 'google.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'aol.com',
  'icloud.com', 'protonmail.com', 'mail.com', 'zoho.com', 'microsoft.com',
  'live.com', 'outlook.co.uk', 'yahoo.co.uk', 'googlemail.com', 'me.com',
  'mac.com', 'yandex.com', 'mail.ru', 'gmx.com', 'fastmail.com',
  
  // Major Business / Tech
  'amazon.com', 'apple.com', 'meta.com', 'facebook.com', 'netflix.com', 
  'adobe.com', 'salesforce.com', 'ibm.com', 'oracle.com', 'cisco.com',
  'intel.com', 'nvidia.com', 'uber.com', 'airbnb.com', 'zoom.us',
  'slack.com', 'github.com', 'linkedin.com', 'twitter.com', 'tiktok.com',
  
  // Banking / Finance
  'chase.com', 'bankofamerica.com', 'wellsfargo.com', 'citibank.com', 
  'goldmansachs.com', 'morganstanley.com', 'paypal.com', 'stripe.com',
  
  // Other High-Authority
  'harvard.edu', 'stanford.edu', 'mit.edu', 'ox.ac.uk', 'cam.ac.uk',
  'gov.uk', 'usa.gov', 'nasa.gov', 'un.org', 'who.int'
]);

export const LOW_ENTROPY_LOCAL_PARTS = new Set([
  'test', 'info', 'admin', 'support', 'hello', 'email', 'contact', 'user', 'guest',
  'root', 'postmaster', 'hostmaster', 'webmaster', 'abuse', 'security', 'null', 'void', 'fake'
]);

// Definitions for strict corporate format validation
// format: 'dot' = first.last, 'f.last' = f.last, 'first' = first
export const CORPORATE_PATTERNS: Record<string, 'dot' | 'f.last' | 'first'> = {
  'ibm.com': 'dot',         // Usually first.last@ibm.com
  'oracle.com': 'dot',      // first.last@oracle.com
  'adobe.com': 'dot',       // first.last@adobe.com
  'microsoft.com': 'dot',   // first.last@microsoft.com
  'salesforce.com': 'dot',  // first.last@salesforce.com
  'intel.com': 'dot',       // first.last@intel.com
  'cisco.com': 'dot',       // first.last@cisco.com
  'nvidia.com': 'dot',      // first.last@nvidia.com
  'apple.com': 'dot',       // first.last@apple.com
  'amazon.com': 'dot',      // first.last@amazon.com
  'google.com': 'dot',      // first.last@google.com (corporate)
  'meta.com': 'dot',        // first.last@meta.com
  'netflix.com': 'dot',     // first.last@netflix.com
};
