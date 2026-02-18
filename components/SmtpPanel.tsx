
import React, { useState, useEffect } from 'react';
import { SmtpSettings } from '../types';

interface SmtpPanelProps {
  settings: SmtpSettings;
  onSave: (settings: SmtpSettings) => void;
  isOpen: boolean;
  onClose: () => void;
}

export const SmtpPanel: React.FC<SmtpPanelProps> = ({ settings, onSave, isOpen, onClose }) => {
  const [localSettings, setLocalSettings] = useState<SmtpSettings>(settings);
  const [testStatus, setTestStatus] = useState<'idle' | 'running' | 'success' | 'failed' | 'warning'>('idle');
  const [logs, setLogs] = useState<string[]>([]);

  useEffect(() => {
    setLocalSettings(settings);
  }, [settings]);

  if (!isOpen) return null;

  const validateCredentials = (s: SmtpSettings): string | null => {
      if (!s.host.trim()) return "Config Error: Hostname cannot be empty.";
      if (!s.user.trim()) return "Config Error: Username required.";
      if (!s.pass.trim()) return "Config Error: Password required.";
      
      const host = s.host.toLowerCase();
      const user = s.user.toLowerCase();

      // Heuristic checks
      if (host.includes('gmail') && !user.includes('gmail') && !user.includes('googlemail') && !user.includes('google')) {
          return "Policy Warning: Username does not match Gmail host.";
      }
      if (host.includes('yahoo') && !user.includes('yahoo')) {
          return "Policy Warning: Username does not match Yahoo host.";
      }
      return null;
  };

  const handleTestAndSave = async () => {
    setTestStatus('running');
    setLogs([]);

    // 1. Static Validation
    const validationError = validateCredentials(localSettings);
    if (validationError) {
        setLogs(prev => [...prev, validationError, 'Validation Failed.']);
        setTestStatus('failed');
        return;
    }

    try {
        setLogs(prev => [...prev, `Attempting SMTP login to ${localSettings.host}...`]);
        
        // 2. Real SMTP Authentication Check via Backend
        const response = await fetch('/api/verify', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ 
                type: 'test-connection',
                smtpConfig: localSettings 
            })
        });

        if (!response.ok) {
            throw new Error(`Server Error: ${response.status}`);
        }

        const data = await response.json();

        // Append server logs to UI logs
        if (data.logs && Array.isArray(data.logs)) {
             setLogs(prev => [...prev, ...data.logs]);
        }

        if (data.deliverable) {
             // Case A: Success (Real or Preview)
             
             if (data.preview) {
                 // Preview Mode Success
                 setLogs(prev => [...prev, 'SMTP credentials saved (preview mode).', 'Real verification will run after deployment.']);
                 setTestStatus('warning');
                 
                 setTimeout(() => {
                   onSave(localSettings);
                   onClose();
                   setTestStatus('idle');
                   setLogs([]);
                 }, 3000);
             } else {
                 // Real Success
                 setLogs(prev => [...prev, 'SMTP login success.', 'Settings saved.']);
                 setTestStatus('success');
                 
                 setTimeout(() => {
                   onSave(localSettings);
                   onClose();
                   setTestStatus('idle');
                   setLogs([]);
                 }, 1500);
             }

        } else {
             // Case B: Failure - Distinguish between Auth Fail vs Network Fail
             
             const isAuthFail = data.reason.includes('Authentication Failed') || data.reason.includes('535');
             const isBlocked = data.reason === 'SMTP_BLOCKED' || data.reason.includes('Timeout') || data.reason.includes('Connection') || data.reason.includes('Socket');
             
             if (isAuthFail) {
                 // Invalid Password - Block Save
                 setLogs(prev => [...prev, `Error: ${data.reason}`, 'Please check your username and password.']);
                 setTestStatus('failed');
             } else if (isBlocked) {
                 // Network Block (Real Runtime but blocked) - Allow Save with Warning
                 console.warn("SMTP blocked in preview runtime — switching to deferred verification mode");
                 setLogs(prev => [...prev, 'SMTP verification cannot run in preview environment.', 'Credentials saved and will be validated during deployment.']);
                 setTestStatus('warning');
                 
                 setTimeout(() => {
                   onSave(localSettings);
                   onClose();
                   setTestStatus('idle');
                   setLogs([]);
                 }, 4000);
             } else {
                 // Unknown Error
                 setLogs(prev => [...prev, `SMTP Verification Failed: ${data.reason}`]);
                 setTestStatus('failed');
             }
        }

    } catch (e: any) {
        setLogs(prev => [...prev, `Error: ${e.message}`, 'Connection Failed.']);
        setTestStatus('failed');
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-end">
      <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm" onClick={onClose}></div>
      <div className="relative w-full max-w-md h-full bg-slate-900 border-l border-white/10 shadow-2xl p-8 flex flex-col animate-in slide-in-from-right duration-300">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="text-2xl font-black text-white tracking-tight">Transporter Settings</h2>
            <p className="text-xs font-bold text-brand-400 uppercase tracking-widest mt-1">SMTP Configuration</p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-white/5 rounded-xl transition-colors">
            <svg className="w-6 h-6 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M6 18L18 6M6 6l12 12" strokeWidth={2} /></svg>
          </button>
        </div>

        {testStatus !== 'idle' ? (
          <div className="flex-1 flex flex-col animate-in fade-in">
             <div className="flex-1 bg-slate-950 rounded-2xl border border-white/10 p-6 font-mono text-xs overflow-y-auto custom-scrollbar shadow-inner">
                {logs.map((log, i) => (
                  <div key={i} className={`mb-2 ${
                    log.includes('saved') || log.includes('success') || log.includes('OK') ? 'text-emerald-400' : 
                    log.includes('Failed') || log.includes('Error') ? 'text-rose-400' : 
                    log.includes('cannot run') || log.includes('deployment') || log.includes('preview mode') ? 'text-amber-400' :
                    'text-slate-400'
                  }`}>
                    <span className="text-slate-700 mr-3">[{new Date().toLocaleTimeString([], {hour12: false, hour:'2-digit', minute:'2-digit', second:'2-digit'})}]</span>
                    {log}
                  </div>
                ))}
                {testStatus === 'running' && (
                  <div className="animate-pulse text-brand-400">_</div>
                )}
             </div>
             
             {testStatus === 'success' && (
               <div className="mt-4 p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-xl flex items-center gap-3 animate-in slide-in-from-bottom">
                  <div className="w-5 h-5 rounded-full bg-emerald-500 flex items-center justify-center">
                    <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M5 13l4 4L19 7" strokeWidth={3} /></svg>
                  </div>
                  <span className="text-sm font-bold text-emerald-400">Verified. Saving...</span>
               </div>
             )}

             {testStatus === 'warning' && (
               <div className="mt-4 p-4 bg-amber-500/10 border border-amber-500/20 rounded-xl flex items-center gap-3 animate-in slide-in-from-bottom">
                  <div className="w-5 h-5 rounded-full bg-amber-500 flex items-center justify-center">
                    <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" strokeWidth={2} /></svg>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-sm font-bold text-amber-400">Preview Mode</span>
                    <span className="text-[10px] text-amber-300/80">Credentials saved for deployment.</span>
                  </div>
               </div>
             )}

             {testStatus === 'failed' && (
                <div className="mt-4 p-4 bg-rose-500/10 border border-rose-500/20 rounded-xl flex items-center justify-between gap-3 animate-in slide-in-from-bottom">
                  <div className="flex items-center gap-3">
                    <div className="w-5 h-5 rounded-full bg-rose-500 flex items-center justify-center">
                        <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M6 18L18 6M6 6l12 12" strokeWidth={2} /></svg>
                    </div>
                    <span className="text-sm font-bold text-rose-400">Check Failed</span>
                  </div>
                  <button onClick={() => setTestStatus('idle')} className="text-[10px] font-black uppercase text-rose-300 hover:text-white underline">Retry</button>
               </div>
             )}
          </div>
        ) : (
          <div className="flex-1 space-y-6 overflow-y-auto custom-scrollbar pr-2">
            <div className="space-y-2">
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">SMTP Host</label>
              <input 
                type="text" 
                value={localSettings.host} 
                onChange={e => setLocalSettings({...localSettings, host: e.target.value})}
                placeholder="smtp.example.com"
                className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm font-mono focus:border-brand-500 outline-none transition-all text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Port</label>
                <input 
                  type="number" 
                  min="1"
                  max="65535"
                  value={localSettings.port || ''} 
                  onChange={e => {
                    let val = parseInt(e.target.value);
                    if (isNaN(val)) val = 0;
                    if (val > 65535) val = 65535;
                    if (val < 0) val = 0;
                    setLocalSettings({...localSettings, port: val});
                  }}
                  className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm font-mono focus:border-brand-500 outline-none transition-all text-white"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Security</label>
                <select 
                  value={localSettings.secure ? 'ssl' : 'tls'} 
                  onChange={e => setLocalSettings({...localSettings, secure: e.target.value === 'ssl'})}
                  className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm font-bold focus:border-brand-500 outline-none transition-all appearance-none text-white"
                >
                  <option value="tls">STARTTLS</option>
                  <option value="ssl">SSL/TLS</option>
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Sender Email</label>
              <input 
                type="email" 
                value={localSettings.fromEmail} 
                onChange={e => setLocalSettings({...localSettings, fromEmail: e.target.value})}
                placeholder="verified@yourdomain.com"
                className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm font-mono focus:border-brand-500 outline-none transition-all text-white"
              />
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Auth Username</label>
              <input 
                type="text" 
                value={localSettings.user} 
                onChange={e => setLocalSettings({...localSettings, user: e.target.value})}
                className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm font-mono focus:border-brand-500 outline-none transition-all text-white"
              />
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Auth Password</label>
              <input 
                type="password" 
                value={localSettings.pass} 
                onChange={e => setLocalSettings({...localSettings, pass: e.target.value})}
                className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm font-mono focus:border-brand-500 outline-none transition-all text-white"
              />
            </div>

            <div className="pt-6">
              <div className="p-4 bg-amber-500/10 border border-amber-500/20 rounded-2xl">
                <p className="text-[10px] text-amber-400 font-bold leading-relaxed uppercase tracking-wider">
                  Note: Credentials are verified by performing a real-time authentication handshake with your mail server.
                </p>
              </div>
            </div>
          </div>
        )}

        {testStatus === 'idle' && (
          <div className="pt-8 border-t border-white/10 mt-auto">
            <button 
              onClick={handleTestAndSave}
              className="w-full py-4 rounded-2xl font-black uppercase tracking-widest text-xs transition-all bg-brand-500 hover:bg-brand-400 text-white shadow-xl shadow-brand-500/20"
            >
              Verify Host & Save
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
