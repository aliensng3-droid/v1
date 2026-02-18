
import { SmtpSettings } from '../types';

let currentConfig: SmtpSettings | null = null;

export const setSMTPConfig = (config: SmtpSettings) => {
  currentConfig = config;
};

export const getSMTPConfig = (): SmtpSettings | null => {
  return currentConfig;
};
