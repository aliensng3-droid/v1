
export enum VerificationStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  VALID = 'VALID',
  INVALID = 'INVALID',
  RISKY = 'RISKY', 
}

export enum MailboxStatus {
  ACTIVE = 'Active',      // Passed basic client-side checks
  INACTIVE = 'Inactive',  // Failed syntax or is disposable
  UNKNOWN = 'Unknown',    // Risky, e.g., role-based
}

export enum Recommendation {
  SAFE = 'SAFE TO SEND',
  RISKY = 'USE CAUTION',
  DROP = 'DO NOT SEND'
}

export interface SmtpSettings {
  host: string;
  port: number;
  user: string;
  pass: string;
  fromEmail: string;
  secure: boolean;
}

export type LLMProvider = 'gemini' | 'openai' | 'deepseek' | 'grok' | 'claude';

export interface LLMSettings {
  provider: LLMProvider;
  apiKey: string;
  model: string;
}

export interface EmailRow {
  id: string;
  originalEmail: string; 
  displayEmail: string; 
  originalRow: number;
  status: VerificationStatus;
  
  // Persist original file columns
  originalData?: any;

  syntaxValid: boolean;
  isDisposable: boolean; 
  isRoleBased: boolean;  

  mailboxConfidence: number; 
  aiAnalysis?: string; 
  
  isCorrectionApplied: boolean;
  suggestedEmail?: string;
  correctionReason?: string;

  mailboxStatus: MailboxStatus; 
  reason?: string; 
  recommendation: Recommendation;

  // Probe Status
  isProbing?: boolean;
  probeResult?: 'success' | 'fail' | 'deferred';
  probeLogs?: string[];

  // Re-verify Status
  isReverifying?: boolean;
}

export interface Stats {
  total: number;
  processed: number;
  valid: number;
  invalid: number;
  risky: number;
  fixed: number; 
}
