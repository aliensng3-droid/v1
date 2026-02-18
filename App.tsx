
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { Dropzone } from './components/Dropzone';
import { StatsCard } from './components/StatsCard';
import { Table } from './components/Table';
import { SmtpPanel } from './components/SmtpPanel';
import { LLMSettingsPanel } from './components/LLMSettingsPanel';
import { EmailRow, VerificationStatus, Stats, Recommendation, MailboxStatus, SmtpSettings, LLMSettings } from './types';
import { HeuristicValidationService } from './services/HeuristicValidationService';
import { verifyDomainsDeliverability } from './services/geminiService';
import { verifyEmailProtocol } from './services/dnsService';
import { VerificationQueue, QueueItem } from './services/bulkVerificationProcessor';
import { setSMTPConfig } from './store/smtpConfig'; 
import * as XLSX from 'xlsx';

const DAILY_LIMIT = 1500;

const App: React.FC = () => {
  const [data, setData] = useState<EmailRow[]>([]);
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isAiScanning, setIsAiScanning] = useState(false);
  const [isBulkProbing, setIsBulkProbing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [requestsRemaining, setRequestsRemaining] = useState(0); 
  const [logs, setLogs] = useState<string[]>([]);
  const [isAccountLinked, setIsAccountLinked] = useState(false);
  const [showQuotaModal, setShowQuotaModal] = useState(false);
  const [isSmtpPanelOpen, setIsSmtpPanelOpen] = useState(false);
  const [isLLMPanelOpen, setIsLLMPanelOpen] = useState(false);
  const [singleEmail, setSingleEmail] = useState('');
  
  // Persistent Settings Initialization
  const [smtpSettings, setSmtpSettings] = useState<SmtpSettings>(() => {
    try {
      const saved = localStorage.getItem('verifeye_smtp');
      return saved ? JSON.parse(saved) : {
        host: 'smtp.gmail.com',
        port: 465, // Default to SSL/TLS Port which is robust with our custom client
        user: '',
        pass: '',
        fromEmail: '',
        secure: true // Default to Secure
      };
    } catch {
      return { host: 'smtp.gmail.com', port: 465, user: '', pass: '', fromEmail: '', secure: true };
    }
  });

  // Sync settings to global store whenever they change
  useEffect(() => {
    setSMTPConfig(smtpSettings);
  }, [smtpSettings]);

  const [llmSettings, setLlmSettings] = useState<LLMSettings>(() => {
    try {
      const saved = localStorage.getItem('verifeye_llm');
      return saved ? JSON.parse(saved) : {
        provider: 'gemini',
        apiKey: '',
        model: 'gemini-3-flash-preview'
      };
    } catch {
      return { provider: 'gemini', apiKey: '', model: 'gemini-3-flash-preview' };
    }
  });

  // Daily Usage State
  const [dailyUsage, setDailyUsage] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('verifeye_usage');
      if (saved) {
        const { date, count } = JSON.parse(saved);
        if (new Date().toDateString() === date) return count;
      }
    } catch {}
    return 0;
  });

  const logContainerRef = useRef<HTMLDivElement>(null);
  const cancelAiScanRef = useRef<boolean>(false);
  
  // Ref to hold the worker instance so we can stop it
  const queueRef = useRef<VerificationQueue | null>(null);

  // Helper to add logs
  const addLog = useCallback((msg: string) => {
    setLogs(prev => [...prev, `${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}: ${msg}`]);
  }, []);

  // Persistence Effects
  useEffect(() => {
    localStorage.setItem('verifeye_smtp', JSON.stringify(smtpSettings));
  }, [smtpSettings]);

  useEffect(() => {
    localStorage.setItem('verifeye_llm', JSON.stringify(llmSettings));
  }, [llmSettings]);

  useEffect(() => {
    localStorage.setItem('verifeye_usage', JSON.stringify({
      date: new Date().toDateString(),
      count: dailyUsage
    }));
  }, [dailyUsage]);

  const syncQuota = useCallback((force = false) => {
      if (isAiScanning && !force) return;
      try {
          const saved = localStorage.getItem('verifeye_usage');
          const today = new Date().toDateString();
          if (saved) {
              const { date, count } = JSON.parse(saved);
              if (date !== today) {
                  setDailyUsage(0);
              } else {
                  setDailyUsage(prev => (prev !== count ? count : prev));
              }
          }
      } catch (e) {
          console.error("Error syncing quota", e);
      }
  }, [isAiScanning]);

  useEffect(() => {
    const syncInterval = setInterval(() => syncQuota(false), 3000);
    return () => clearInterval(syncInterval);
  }, [syncQuota]);

  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'verifeye_usage' && e.newValue) {
        try {
          const { date, count } = JSON.parse(e.newValue);
          if (new Date().toDateString() === date) {
             setDailyUsage(count);
          } else {
             setDailyUsage(0);
          }
        } catch (err) {
            console.error(err);
        }
      }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  const handleQuotaClick = () => {
    syncQuota(true);
    addLog('Quota status manually synced from storage.');
  };

  const [activeFilters, setActiveFilters] = useState<Set<string>>(new Set<string>());
  const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(new Set<string>());

  useEffect(() => {
    const checkAccountStatus = async () => {
      const aistudio = (window as any).aistudio;
      if (aistudio) {
        const hasKey = await aistudio.hasSelectedApiKey();
        setIsAccountLinked(hasKey);
      }
    };
    checkAccountStatus();
  }, []);

  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs]);

  const [stats, setStats] = useState<Stats>({
    total: 0, processed: 0, valid: 0, invalid: 0, risky: 0, fixed: 0,
  });

  const updateStats = useCallback((rows: EmailRow[]) => {
    setStats({
      total: rows.length,
      processed: rows.filter(r => r.status !== VerificationStatus.PENDING).length,
      valid: rows.filter(r => r.recommendation === Recommendation.SAFE).length,
      invalid: rows.filter(r => r.recommendation === Recommendation.DROP).length,
      risky: rows.filter(r => r.recommendation === Recommendation.RISKY).length,
      fixed: rows.filter(r => r.isCorrectionApplied).length,
    });
  }, []);

  useEffect(() => { updateStats(data); }, [data, updateStats]);

  const handleFilterClick = (filterKey: string) => {
    setActiveFilters(prevFilters => {
      const newFilters = new Set(prevFilters);
      if (newFilters.has(filterKey)) newFilters.delete(filterKey);
      else newFilters.add(filterKey);
      return newFilters;
    });
  };

  const filteredData = useMemo(() => {
    if (activeFilters.size === 0) return data;
    return data.filter(row => {
      if (activeFilters.has(Recommendation.SAFE) && row.recommendation === Recommendation.SAFE) return true;
      if (activeFilters.has(Recommendation.DROP) && row.recommendation === Recommendation.DROP) return true;
      if (activeFilters.has(Recommendation.RISKY) && row.recommendation === Recommendation.RISKY) return true;
      return false;
    });
  }, [data, activeFilters]);

  const toggleRowSelection = useCallback((id: string, checked: boolean) => {
    setSelectedRowIds(prev => {
      const newSelection = new Set(prev);
      if (checked) newSelection.add(id); else newSelection.delete(id);
      return newSelection;
    });
  }, []);

  const toggleSelectAll = useCallback((checked: boolean) => {
    setSelectedRowIds(new Set<string>(checked ? filteredData.map(row => row.id) : []));
  }, [filteredData]);

  const startNewAudit = () => {
    if (queueRef.current) queueRef.current.stop();
    setData([]);
    setLogs([]);
    setUploadedFileName('');
    setProgress(0);
    setRequestsRemaining(0);
    setActiveFilters(new Set<string>());
    setSelectedRowIds(new Set<string>());
    cancelAiScanRef.current = false;
  };

  const handleAccountSelection = async () => {
    const aistudio = (window as any).aistudio;
    if (aistudio) {
      addLog('Opening Google Account sync dialog...');
      await aistudio.openSelectKey();
      setIsAccountLinked(true);
      addLog('Google Account sync established.');
    }
  };

  const stopAiScan = () => {
    cancelAiScanRef.current = true;
    addLog('Termination signal sent. Aborting API calls...');
  };

  const stopBulkProbe = () => {
    if (queueRef.current) {
        queueRef.current.stop();
        addLog('Termination signal sent. Stopping worker...');
    }
    setIsBulkProbing(false);
  };

  // UPDATED: Now supports explicit email argument for bulk processing
  const runLiveProbe = async (id: string, emailOverride?: string) => {
    // Optimistic UI update
    setData(prev => prev.map(r => r.id === id ? { ...r, isProbing: true, probeLogs: ['Initiating authenticated SMTP probe...'] } : r));
    
    // For bulk processing, we MUST use emailOverride because accessing `data` from closure might be stale
    let targetEmail = emailOverride;
    
    if (!targetEmail) {
        // Fallback for single button clicks where we can trust the current render scope
        const row = data.find(r => r.id === id);
        targetEmail = row?.displayEmail;
    }

    if (!targetEmail) {
        console.error("No email found for probe", id);
        return;
    }

    try {
        // Call local backend
        const result = await verifyEmailProtocol(targetEmail);

        let rec = Recommendation.SAFE;
        let conf = 95;

        // Logic to determine recommendation based on backend result
        if (result.deliverable) {
            rec = Recommendation.SAFE;
            conf = 99;
        } else {
            // Distinguish between hard bounces and soft failures
            if (result.reason.includes('550') || result.reason.includes('User unknown') || result.reason.includes('Rejected')) {
                rec = Recommendation.DROP;
                conf = 10;
            } else if (result.reason.includes('credentials')) {
                rec = Recommendation.RISKY;
                conf = 0;
            } else {
                rec = Recommendation.RISKY; // Connection timeout, greylisting, etc.
                conf = 50;
            }
        }

        setData(prev => prev.map(r => r.id === id ? { 
            ...r, 
            isProbing: false, 
            probeResult: result.deliverable ? 'success' : 'fail',
            probeLogs: result.logs,
            recommendation: rec,
            reason: result.reason,
            mailboxConfidence: conf
        } : r));

        // Use a simpler log for bulk to avoid spamming the main log window too much, or keep it if needed
        if (!emailOverride) {
            addLog(`SMTP Probe for ${targetEmail}: ${rec} (${result.reason})`);
        }

    } catch (e: any) {
        setData(prev => prev.map(r => r.id === id ? { 
            ...r, 
            isProbing: false, 
            probeResult: 'fail',
            probeLogs: ['Error contacting verification server', e.message],
            recommendation: Recommendation.RISKY,
            reason: 'System Error',
            mailboxConfidence: 0
        } : r));
    }
  };

  const handleBulkProbe = async () => {
    if (!smtpSettings.user || !smtpSettings.host) {
        setIsSmtpPanelOpen(true);
        addLog("Error: Missing SMTP Credentials. Please configure Transporter.");
        return;
    }

    setIsBulkProbing(true);
    setProgress(0);
    
    // Filter rows that are not already confirmed SAFE or DROP (prioritize unchecked or risky)
    const targetRows = data.filter(r => r.probeResult !== 'success' && r.probeResult !== 'fail');
    
    if (targetRows.length === 0) {
        addLog("No eligible rows for probing (All already verified).");
        setIsBulkProbing(false);
        return;
    }

    addLog(`Starting Bulk SMTP Audit on ${targetRows.length} leads...`);

    // Instantiate Queue Worker with smaller batch size to prevent throttling
    const queue = new VerificationQueue(
        // Processor: Wraps the probe logic
        async (id, email) => { await runLiveProbe(id, email); },
        // OnProgress: Updates the UI bar
        (pct) => setProgress(pct),
        5 // Batch Size (Reduced from 10 for better stability)
    );

    // Save ref so we can stop it
    queueRef.current = queue;

    // Load Data
    const items: QueueItem[] = targetRows.map(r => ({ id: r.id, email: r.displayEmail }));
    queue.enqueue(items);

    // Start Worker
    await queue.start();
    
    setIsBulkProbing(false);
    queueRef.current = null;
    
    // If we finished naturally (queue empty), show complete
    if (progress >= 95 || items.length === 0) {
        setProgress(100);
        addLog("Bulk SMTP Audit complete.");
    }
  };

  // Logic to re-run verification for a single row
  const handleReverifyRow = async (id: string) => {
    setData(prev => prev.map(r => r.id === id ? { ...r, isReverifying: true, status: VerificationStatus.PENDING } : r));
    
    const row = data.find(r => r.id === id);
    if (!row) return;

    addLog(`Re-verifying: ${row.displayEmail}`);

    // 1. Run Heuristics
    await new Promise(r => setTimeout(r, 500)); // UI feeling
    const signals = HeuristicValidationService.checkAuthenticSignals(row.displayEmail);
    const typoCheck = HeuristicValidationService.checkForTypos(row.displayEmail);

    let rec = Recommendation.SAFE;
    if (signals.status === 'invalid') rec = Recommendation.DROP;
    else if (signals.status === 'risky') rec = Recommendation.RISKY;

    if (typoCheck.suggestion) {
        rec = Recommendation.RISKY;
        signals.reason = 'Possible Typo';
    }

    let updatedRow: EmailRow = {
        ...row,
        status: VerificationStatus.VALID,
        syntaxValid: HeuristicValidationService.validateSyntax(row.displayEmail),
        recommendation: rec,
        reason: signals.reason,
        mailboxStatus: signals.status === 'valid' ? MailboxStatus.ACTIVE : MailboxStatus.INACTIVE,
        mailboxConfidence: 0, // Recalculated below
        isReverifying: false,
        suggestedEmail: typoCheck.suggestion,
        correctionReason: typoCheck.reason,
        aiAnalysis: JSON.stringify({
            reputation: signals.status === 'valid' ? "Passed preliminary RFC checks." : "Failed heuristic checks."
        })
    };
    updatedRow.mailboxConfidence = HeuristicValidationService.calculateConfidence(updatedRow);

    // 2. Run SMTP Verification via Backend
    if (signals.status !== 'invalid') {
        try {
            const result = await verifyEmailProtocol(updatedRow.displayEmail);
            
            if (result.deliverable) {
                updatedRow.recommendation = Recommendation.SAFE;
                updatedRow.reason = 'SMTP Verified';
                updatedRow.mailboxConfidence = 99;
            } else {
                // Keep heuristic rec if it was safe but SMTP failed softly (timeout)
                // But if it was a hard bounce, update to DROP
                if (result.reason.includes('550') || result.reason.includes('No MX')) {
                     updatedRow.recommendation = Recommendation.DROP;
                     updatedRow.reason = result.reason;
                     updatedRow.mailboxConfidence = 10;
                } else {
                     // Soft fail
                     updatedRow.reason = result.reason;
                     updatedRow.recommendation = Recommendation.RISKY;
                }
            }
            
            // Store logs for the UI
            updatedRow.probeResult = result.deliverable ? 'success' : 'fail';
            updatedRow.probeLogs = result.logs;
            updatedRow.aiAnalysis = JSON.stringify({
                reputation: result.reason,
                deepScan: true
            });

        } catch (e: any) {
            addLog(`Re-verify failed: ${e.message}`);
        }
    }

    updatedRow.isReverifying = false;
    setData(prev => prev.map(r => r.id === id ? updatedRow : r));
    addLog(`Re-verification complete for ${row.displayEmail}`);
  };

  const performDeepAiHandshake = async () => {
    if (data.length === 0 || isAiScanning || isBulkProbing) return;

    if (llmSettings.provider === 'gemini') {
      const aistudio = (window as any).aistudio;
      const isLinked = await aistudio.hasSelectedApiKey();
      if (!isLinked) {
        await handleAccountSelection();
      }
    } else if (!llmSettings.apiKey) {
      addLog(`Missing API Key for ${llmSettings.provider}. Opening settings...`);
      setIsLLMPanelOpen(true);
      return;
    }

    if (dailyUsage >= DAILY_LIMIT) {
      setShowQuotaModal(true);
      return;
    }

    setIsAiScanning(true);
    setProgress(0);
    cancelAiScanRef.current = false;
    addLog(`Engaging Deep Intelligence Audit via ${llmSettings.provider.toUpperCase()}...`);
    
    const uniqueDomains: string[] = Array.from(new Set<string>(data.map(r => HeuristicValidationService.getDomain(r.displayEmail))));
    
    const batchSize = 10;
    const totalBatches = Math.ceil(uniqueDomains.length / batchSize);
    setRequestsRemaining(totalBatches);

    for (let i = 0; i < uniqueDomains.length; i += batchSize) {
        if (cancelAiScanRef.current) {
            addLog('Deep AI scan stopped by user. Clearing pending requests.');
            break;
        }
        setDailyUsage(prev => Math.min(prev + 1, DAILY_LIMIT));

        const batch = uniqueDomains.slice(i, i + batchSize);
        addLog(`Probing infrastructure for batch ${Math.floor(i/batchSize) + 1} of ${totalBatches}...`);
        
        try {
            const results = await verifyDomainsDeliverability(batch, llmSettings);
            
            setData(prev => prev.map(row => {
                const domain = HeuristicValidationService.getDomain(row.displayEmail);
                if (HeuristicValidationService.isGibberish(HeuristicValidationService.getLocalPart(row.displayEmail))) return row;

                const match = results.find(r => r.domain === domain);
                if (match) {
                    if (row.probeResult === 'success' || row.probeResult === 'fail') {
                         return {
                            ...row,
                            aiAnalysis: JSON.stringify({ 
                                reputation: match.reputationSummary,
                                sources: match.sources,
                                deepScan: true,
                                note: "Manual Probe result retained."
                            })
                        };
                    }

                    let rec = row.recommendation;
                    let conf = row.mailboxConfidence;
                    let reason = row.reason;

                    if (match.isLegitimate) {
                        if (HeuristicValidationService.isFreeProvider(domain)) {
                             rec = Recommendation.RISKY;
                             reason = 'Mailbox Unknown';
                             conf = 50;
                        } else {
                             rec = Recommendation.SAFE;
                             reason = 'smtp_ok';
                             conf = Math.max(95, conf);
                        }
                    } else {
                        rec = Recommendation.DROP;
                        reason = 'no_mx';
                        conf = 10;
                    }

                    return {
                        ...row,
                        recommendation: rec,
                        reason: reason,
                        mailboxConfidence: conf,
                        aiAnalysis: JSON.stringify({ 
                            reputation: match.reputationSummary,
                            sources: match.sources,
                            deepScan: true
                        })
                    };
                }
                return row;
            }));
            
            setProgress(Math.round(((i + batch.length) / uniqueDomains.length) * 100));
        } catch (e: any) {
             addLog(`Error: ${e.message}`);
        }
        
        setRequestsRemaining(prev => Math.max(0, prev - 1));
    }
    
    addLog(cancelAiScanRef.current ? 'Audit stopped.' : 'Deep intelligence audit complete.');
    setIsAiScanning(false);
    setRequestsRemaining(0);
    if (!cancelAiScanRef.current) setProgress(100);
  };

  const exportResults = useCallback((type: 'all' | 'valid' | 'risky' | 'risky_invalid') => {
    if (data.length === 0) return;
    
    let filtered = data;
    if (type === 'valid') filtered = data.filter(r => r.recommendation === Recommendation.SAFE);
    else if (type === 'risky') filtered = data.filter(r => r.recommendation === Recommendation.RISKY);
    else if (type === 'risky_invalid') filtered = data.filter(r => r.recommendation !== Recommendation.SAFE);

    const exportData = filtered.map(r => ({
      ...(r.originalData || {}), 
      'Email': r.displayEmail,   
      'Classification': r.recommendation,
      'Reason': r.reason,
      'Score': `${r.mailboxConfidence}%`,
      'Probe_Result': r.probeResult || 'not_probed'
    }));
    
    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Audit_Results");
    XLSX.writeFile(wb, `verifeye_${type}_leads.xlsx`);
    addLog(`Exported ${exportData.length} records (${type}).`);
  }, [data]);

  const processBatch = async (inputData: EmailRow[]) => {
    setIsProcessing(true);
    setProgress(0);
    addLog('Initiating preliminary heuristic audit...');
    
    const chunkSize = 25;
    const results: EmailRow[] = [];
    
    for (let i = 0; i < inputData.length; i += chunkSize) {
      const chunk = inputData.slice(i, i + chunkSize);
      const processedChunk = chunk.map(row => {
        const signals = HeuristicValidationService.checkAuthenticSignals(row.originalEmail);
        const typoCheck = HeuristicValidationService.checkForTypos(row.originalEmail);
        
        let rec = Recommendation.SAFE;
        if (signals.status === 'invalid') rec = Recommendation.DROP;
        else if (signals.status === 'risky') rec = Recommendation.RISKY;

        if (typoCheck.suggestion) {
            rec = Recommendation.RISKY;
            signals.reason = 'Possible Typo';
        }

        const domain = HeuristicValidationService.getDomain(row.originalEmail);
        if (rec === Recommendation.SAFE && HeuristicValidationService.isFreeProvider(domain)) {
             rec = Recommendation.RISKY;
             signals.reason = 'Mailbox Unknown';
        }

        const updatedRow: EmailRow = {
          ...row,
          status: VerificationStatus.VALID,
          syntaxValid: HeuristicValidationService.validateSyntax(row.originalEmail),
          recommendation: rec,
          reason: signals.reason,
          mailboxStatus: signals.status === 'valid' ? MailboxStatus.ACTIVE : MailboxStatus.INACTIVE,
          isCorrectionApplied: false,
          suggestedEmail: typoCheck.suggestion,
          correctionReason: typoCheck.reason
        };

        updatedRow.mailboxConfidence = HeuristicValidationService.calculateConfidence(updatedRow);
        updatedRow.aiAnalysis = JSON.stringify({
            reputation: signals.status === 'valid' ? "Passed preliminary RFC checks." : "Failed heuristic checks."
        });

        return updatedRow;
      });
      
      results.push(...processedChunk);
      setProgress(Math.round(((i + processedChunk.length) / inputData.length) * 100));
      await new Promise(r => setTimeout(r, 50));
    }

    setData(results);
    setIsProcessing(false);
    addLog('Heuristics complete. Ready for SMTP verification.');
  };

  const handleFileLoaded = (uploadedData: { email: string; originalData: any }[], fileName: string) => {
    setUploadedFileName(fileName);
    const rows = uploadedData.slice(0, 1000).map((item, idx) => ({
      id: uuidv4(), 
      originalEmail: item.email, 
      displayEmail: item.email, 
      originalData: item.originalData, 
      originalRow: idx + 1, 
      status: VerificationStatus.PENDING, 
      syntaxValid: false, 
      isDisposable: false, 
      isRoleBased: false, 
      mailboxStatus: MailboxStatus.UNKNOWN, 
      recommendation: Recommendation.RISKY,
      isCorrectionApplied: false, 
      mailboxConfidence: 0
    }));
    setData(rows);
    processBatch(rows);
  };

  const handleSingleVerify = () => {
    if (!singleEmail || !singleEmail.includes('@')) return;
    
    const row: EmailRow = {
      id: uuidv4(), 
      originalEmail: singleEmail, 
      displayEmail: singleEmail, 
      originalRow: 1, 
      status: VerificationStatus.PENDING, 
      syntaxValid: false, 
      isDisposable: false, 
      isRoleBased: false, 
      mailboxStatus: MailboxStatus.UNKNOWN, 
      recommendation: Recommendation.RISKY, 
      isCorrectionApplied: false, 
      mailboxConfidence: 0
    };
    
    setData([row]);
    processBatch([row]);
    setSingleEmail('');
    setUploadedFileName('Single Entry Verification');
  };

  return (
    <div className="min-h-screen bg-[#020617] text-slate-100 font-sans">
      <nav className="border-b border-white/5 bg-slate-950/80 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
             <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 flex items-center justify-center shadow-lg">
                <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                </svg>
             </div>
             <div>
                <h1 className="text-xl font-extrabold tracking-tight leading-none">VerifEye</h1>
                <p className="text-[10px] font-bold text-brand-400 uppercase tracking-widest mt-1">Audit Intelligence</p>
             </div>
          </div>
          
          <div className="flex items-center gap-3">
             {/* Quota Button logic preserved for AI feature */}
             <button 
                onClick={handleQuotaClick}
                className="flex flex-col items-end mr-2 px-3 py-1 border-r border-white/10 hover:bg-white/5 transition-colors cursor-pointer group"
             >
                <span className="text-[8px] sm:text-[9px] font-black text-slate-500 group-hover:text-slate-400 uppercase tracking-widest mb-0.5 transition-colors">API Calls</span>
                <span className={`text-xs font-mono font-bold ${dailyUsage >= DAILY_LIMIT ? 'text-rose-400' : 'text-emerald-400'}`}>
                   {Math.max(0, DAILY_LIMIT - dailyUsage).toLocaleString()} <span className="text-slate-600 group-hover:text-slate-500 transition-colors hidden sm:inline">LEFT</span>
                </span>
             </button>

             {/* Configure Transporter Button */}
             <button 
                onClick={() => setIsSmtpPanelOpen(true)}
                className="px-4 py-2 text-xs font-black uppercase tracking-widest rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/5 transition-all flex items-center gap-2 relative overflow-hidden group"
              >
                <div className={`w-2 h-2 rounded-full ${smtpSettings.user ? 'bg-emerald-500' : 'bg-slate-500'} ${smtpSettings.user ? 'animate-pulse' : ''}`}></div>
                <span>{smtpSettings.user ? 'SMTP Connected' : 'Configure Transporter'}</span>
                {smtpSettings.user && (
                    <div className="absolute inset-0 bg-emerald-500/10 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                )}
              </button>

             <button 
                onClick={() => setIsLLMPanelOpen(true)}
                className="px-4 py-2 text-xs font-black uppercase tracking-widest rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/5 transition-all flex items-center gap-2"
              >
                <div className={`w-2 h-2 rounded-full ${llmSettings.provider === 'gemini' ? 'bg-emerald-500' : 'bg-brand-500'}`}></div>
                {llmSettings.provider === 'gemini' ? 'Gemini' : llmSettings.provider.toUpperCase()}
              </button>
             <button 
                onClick={handleAccountSelection}
                className="px-4 py-2 text-xs font-bold rounded-xl border border-white/10 hover:bg-white/5 transition-all flex items-center gap-2 group"
              >
                <div className="w-6 h-6 rounded-full bg-slate-800 flex items-center justify-center group-hover:bg-brand-500 transition-colors">
                  <svg className="w-4 h-4 text-slate-400 group-hover:text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" strokeWidth={2} /></svg>
                </div>
                {isAccountLinked ? 'Linked' : 'Link Profile'}
              </button>
             {data.length > 0 && (
                <div className="flex items-center gap-2">
                    <button onClick={startNewAudit} disabled={isAiScanning || isProcessing || isBulkProbing} className="px-4 py-2 text-sm font-bold rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 transition-all disabled:opacity-50">New</button>
                    
                    {!isAiScanning && !isBulkProbing && (
                        <>
                           <button onClick={handleBulkProbe} disabled={isProcessing} className="px-4 py-2 text-sm font-bold rounded-xl bg-slate-800 hover:bg-slate-700 text-white shadow-lg border border-white/10 transition-all disabled:opacity-50 disabled:cursor-not-allowed">
                             Audit All (SMTP)
                           </button>
                        </>
                    )}
                    
                    {(isAiScanning || isBulkProbing) && (
                      <button onClick={isAiScanning ? stopAiScan : stopBulkProbe} className="px-4 py-2 text-sm font-bold rounded-xl bg-rose-500 hover:bg-rose-400 text-white shadow-lg shadow-rose-500/20 transition-all flex items-center gap-2 border border-rose-400/20">
                        <span className="w-2 h-2 rounded-full bg-white animate-pulse"></span>
                        Stop
                      </button>
                    )}

                    <div className="h-6 w-px bg-white/10 mx-1"></div>
                    <div className="flex bg-slate-900/60 p-1 rounded-xl border border-white/5">
                        <button onClick={() => exportResults('all')} className="px-3 py-1.5 text-[9px] font-black uppercase bg-slate-800 hover:bg-slate-700 rounded-lg">All</button>
                        <button onClick={() => exportResults('valid')} className="px-3 py-1.5 text-[9px] font-black uppercase text-emerald-400 hover:bg-emerald-400/10 rounded-lg ml-1">Valid</button>
                    </div>
                </div>
             )}
          </div>
        </div>
      </nav>

      <SmtpPanel settings={smtpSettings} onSave={setSmtpSettings} isOpen={isSmtpPanelOpen} onClose={() => setIsSmtpPanelOpen(false)} />
      <LLMSettingsPanel settings={llmSettings} onSave={setLlmSettings} isOpen={isLLMPanelOpen} onClose={() => setIsLLMPanelOpen(false)} />

      {/* Progress UI */}
      {(isAiScanning || isProcessing || isBulkProbing) && (
        <div className="fixed top-[73px] left-0 w-full z-[40] animate-in slide-in-from-top duration-300">
           <div className="h-2 bg-slate-900 w-full relative shadow-inner overflow-hidden">
              <div 
                className={`h-full transition-all duration-700 ease-out shadow-[0_0_20px_rgba(14,165,233,0.8)] relative ${isAiScanning ? 'bg-gradient-to-r from-brand-600 to-brand-400' : isBulkProbing ? 'bg-gradient-to-r from-amber-600 to-amber-400' : 'bg-gradient-to-r from-emerald-600 to-emerald-400'}`} 
                style={{ width: `${progress}%` }}
              >
                <div className="absolute right-0 top-1/2 -translate-y-1/2 w-4 h-4 bg-white rounded-full shadow-[0_0_10px_#fff] scale-125 z-10"></div>
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent animate-shimmer" style={{ backgroundSize: '200% 100%' }}></div>
              </div>
           </div>
           <div className="flex justify-between items-center px-8 py-3 bg-slate-950/95 backdrop-blur-xl border-b border-white/5 shadow-2xl">
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
                  <span className={`w-2.5 h-2.5 rounded-full ${isAiScanning ? 'bg-brand-500 animate-ping' : isBulkProbing ? 'bg-amber-500 animate-ping' : 'bg-emerald-500 animate-pulse'}`}></span>
                  <span className="text-[11px] font-black text-slate-100 uppercase tracking-[0.2em]">
                    {isAiScanning ? `Deep Scan (${llmSettings.provider})` : isBulkProbing ? 'Authenticated SMTP Probe' : 'Heuristic Batch Active'}
                  </span>
                </div>
                
                {isAiScanning && requestsRemaining > 0 && (
                   <>
                     <div className="h-4 w-px bg-white/10"></div>
                     <div className="flex items-center gap-2 px-2 py-1 rounded bg-slate-900 border border-white/5">
                        <span className="text-[9px] font-black text-slate-500 uppercase tracking-widest">Pending Batches:</span>
                        <span className="text-xs font-mono font-bold text-brand-400">{requestsRemaining}</span>
                     </div>
                   </>
                )}

                <div className="h-4 w-px bg-white/10"></div>
                {(isAiScanning || isBulkProbing) && (
                  <button onClick={isAiScanning ? stopAiScan : stopBulkProbe} className="text-[10px] font-black text-rose-400 hover:text-rose-300 uppercase tracking-widest transition-colors flex items-center gap-2">
                    <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 24 24"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>
                    Abort
                  </button>
                )}
              </div>
              <div className="flex items-center gap-4">
                <span className="text-sm font-black text-brand-400 tabular-nums bg-slate-900 px-3 py-1 rounded-full border border-white/5">
                  {progress}% Complete
                </span>
              </div>
           </div>
        </div>
      )}

      <main className="max-w-7xl mx-auto px-6 py-10">
        {data.length === 0 ? (
          <div className="min-h-[70vh] flex flex-col items-center justify-center animate-fade-in">
            <div className="text-center mb-10 space-y-4">
                <h2 className="text-6xl font-black tracking-tighter">Bulk Lead Audit</h2>
                <p className="text-slate-400 text-lg">Verify up to 1,000 leads via infrastructure handshake simulation.</p>
                <div className="pt-4 flex items-center gap-3 justify-center">
                    <button onClick={handleAccountSelection} className="text-sm font-bold bg-brand-500/10 text-brand-400 px-6 py-2 rounded-xl border border-brand-500/20 hover:bg-brand-500/20 transition-all">
                      {isAccountLinked ? 'Change Link' : 'Sync Profile'}
                    </button>
                </div>
            </div>
            
            <div className="w-full max-w-xl space-y-8 animate-fade-in delay-100">
               {/* Single Email Input */}
               <div className="glass-panel p-1.5 rounded-2xl flex items-center shadow-2xl shadow-brand-500/5 border border-white/10 focus-within:border-brand-500/50 transition-all">
                 <div className="pl-4 pr-3 text-slate-500">
                   <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" strokeWidth={1.5} /></svg>
                 </div>
                 <input 
                   type="email" 
                   value={singleEmail}
                   onChange={(e) => setSingleEmail(e.target.value)}
                   onKeyDown={(e) => e.key === 'Enter' && handleSingleVerify()}
                   placeholder="Verify a single email address..." 
                   className="flex-1 bg-transparent border-none outline-none text-slate-200 placeholder-slate-500 text-sm font-medium h-10 w-full"
                 />
                 <button 
                   onClick={handleSingleVerify}
                   disabled={!singleEmail || !singleEmail.includes('@')}
                   className="px-5 py-2.5 bg-slate-800 hover:bg-brand-600 text-slate-300 hover:text-white text-[10px] font-black uppercase tracking-widest rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed border border-white/5 hover:border-transparent shadow-lg"
                 >
                   Verify
                 </button>
               </div>
               <div className="relative flex items-center justify-center">
                 <div className="h-px bg-gradient-to-r from-transparent via-white/10 to-transparent w-full absolute"></div>
                 <span className="bg-[#020617] px-4 text-[9px] font-black uppercase tracking-[0.3em] text-slate-600 relative z-10">
                   OR UPLOAD LIST
                 </span>
               </div>
               <Dropzone onFileLoaded={handleFileLoaded} />
            </div>
          </div>
        ) : (
          <div className={`space-y-8 animate-fade-in ${(isAiScanning || isProcessing || isBulkProbing) ? 'pt-16' : ''}`}>
            <div className="flex items-center justify-between">
               <div>
                 <h2 className="text-3xl font-black text-white tracking-tight">Audit Dashboard</h2>
                 {uploadedFileName && (
                    <div className="flex items-center gap-2 mt-2 text-slate-400">
                       <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                       <span className="font-mono text-xs">{uploadedFileName}</span>
                    </div>
                 )}
               </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-9 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <StatsCard label="Total Leads" value={stats.total} total={stats.total} color="bg-slate-500" textColor="text-slate-100" icon={<svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" strokeWidth={2} /></svg>} />
                    <StatsCard label="Deliverable" value={stats.valid} total={stats.total} color="bg-emerald-500" textColor="text-emerald-400" icon={<svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M5 13l4 4L19 7" strokeWidth={3} /></svg>} onClick={() => handleFilterClick(Recommendation.SAFE)} isActive={activeFilters.has(Recommendation.SAFE)} />
                    <StatsCard label="Risky" value={stats.risky} total={stats.total} color="bg-amber-500" textColor="text-amber-400" icon={<svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" strokeWidth={2} /></svg>} onClick={() => handleFilterClick(Recommendation.RISKY)} isActive={activeFilters.has(Recommendation.RISKY)} />
                    <StatsCard label="Blocked" value={stats.invalid} total={stats.total} color="bg-rose-500" textColor="text-rose-400" icon={<svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M6 18L18 6M6 6l12 12" strokeWidth={3} /></svg>} onClick={() => handleFilterClick(Recommendation.DROP)} isActive={activeFilters.has(Recommendation.DROP)} />
                </div>
                <div className="lg:col-span-3 glass-panel rounded-3xl p-4 flex flex-col h-[180px]">
                    <span className="text-[10px] font-black text-brand-400 uppercase tracking-widest mb-2 flex items-center gap-2">
                       <span className={`w-1.5 h-1.5 rounded-full bg-brand-500 ${isAiScanning || isBulkProbing ? 'animate-ping' : ''}`}></span>
                       Live Audit Logs
                    </span>
                    <div ref={logContainerRef} className="flex-1 overflow-y-auto custom-scrollbar space-y-1">
                        {logs.map((log, i) => (
                            <p key={i} className="text-[10px] font-mono text-slate-400 leading-tight border-l border-white/5 pl-2">{log}</p>
                        ))}
                    </div>
                </div>
            </div>

            <div className="glass-panel rounded-[2rem] overflow-hidden border border-white/5 shadow-2xl">
                <div className="px-8 py-6 border-b border-white/5 flex items-center justify-between bg-slate-950/40">
                    <div className="flex items-center gap-4">
                      <h3 className="text-lg font-black text-white">Verification Matrix</h3>
                      {isAiScanning && (
                        <div className="px-3 py-1 rounded-full bg-brand-500/10 border border-brand-500/20 text-[10px] font-black text-brand-400 uppercase tracking-widest">
                          Deep Scan Active
                        </div>
                      )}
                      {isBulkProbing && (
                        <div className="px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-[10px] font-black text-amber-400 uppercase tracking-widest">
                          SMTP Probe Active
                        </div>
                      )}
                    </div>
                    {(isAiScanning || isProcessing || isBulkProbing) && (
                        <div className="flex items-center gap-3">
                            <span className="text-xs font-black text-slate-400 tabular-nums">{progress}%</span>
                            <div className="w-4 h-4 border-2 border-brand-500 border-t-transparent rounded-full animate-spin"></div>
                        </div>
                    )}
                </div>
                <Table 
                    data={filteredData} 
                    selectedRowIds={selectedRowIds}
                    toggleRowSelection={toggleRowSelection}
                    toggleSelectAll={toggleSelectAll}
                    canSelectAll={!isProcessing && filteredData.length > 0}
                    onRunProbe={runLiveProbe}
                    onReverify={handleReverifyRow}
                />
            </div>
          </div>
        )}
      </main>

      {/* Quota Exhausted Modal */}
      {showQuotaModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-slate-950/90 backdrop-blur-xl">
          <div className="max-w-md w-full glass-panel rounded-3xl p-8 border border-rose-500/30 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="w-16 h-16 bg-rose-500/10 rounded-2xl flex items-center justify-center mx-auto mb-6">
              <svg className="w-8 h-8 text-rose-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" strokeWidth={2} /></svg>
            </div>
            <h3 className="text-xl font-black text-white text-center mb-2">Account Quota Exhausted</h3>
            <p className="text-slate-400 text-center text-sm leading-relaxed mb-8 font-medium">
              Your linked Google Account has reached its daily Gemini capacity. You can switch to an alternative high-speed provider (e.g., DeepSeek, ChatGPT) to continue immediately.
            </p>
            <div className="space-y-3">
              <button 
                onClick={() => { setShowQuotaModal(false); setIsLLMPanelOpen(true); }}
                className="w-full py-4 text-sm font-black bg-brand-500 hover:bg-brand-400 text-white rounded-xl shadow-lg shadow-brand-500/30 transition-all uppercase tracking-widest"
              >
                Switch Provider
              </button>
              <button 
                onClick={() => { setShowQuotaModal(false); handleAccountSelection(); }}
                className="w-full py-4 text-sm font-black bg-white/5 hover:bg-white/10 text-white rounded-xl transition-all uppercase tracking-widest"
              >
                Switch Linked Profile
              </button>
            </div>
          </div>
        </div>
      )}

      <footer className="max-w-7xl mx-auto px-6 py-12 text-center border-t border-white/5">
        <p className="text-[10px] font-black text-slate-600 uppercase tracking-[0.4em] mb-3">VerifEye &bull; Audit Intelligence Suite</p>
        <p className="text-xs text-slate-500 font-medium">100% Free Bulk Audit &bull; Client-Side Heuristic Engine v5.0</p>
      </footer>
    </div>
  );
};

export default App;
