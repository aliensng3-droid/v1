
import React, { useMemo, useState } from 'react';
import { EmailRow, Recommendation } from '../types';
import { StatusBadge } from './StatusBadge'; 

interface TableProps {
  data: EmailRow[];
  selectedRowIds: Set<string>;
  toggleRowSelection: (id: string, checked: boolean) => void;
  toggleSelectAll: (checked: boolean) => void;
  canSelectAll: boolean;
  onRunProbe: (id: string) => void;
  onReverify: (id: string) => void;
}

export const Table: React.FC<TableProps> = ({ 
  data, selectedRowIds, toggleRowSelection, toggleSelectAll, canSelectAll, onRunProbe, onReverify
}) => {
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());
  const allRowsSelected = useMemo(() => data.length > 0 && data.every(row => selectedRowIds.has(row.id)), [data, selectedRowIds]);

  const toggleExpand = (id: string) => {
    setExpandedRows(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="overflow-x-auto custom-scrollbar">
      <table className="w-full text-left border-collapse table-fixed">
        <thead className="bg-slate-950/50 text-[9px] font-black uppercase tracking-[0.2em] text-slate-500 border-b border-white/5">
          <tr>
            <th className="px-8 py-5 w-16">
               <input 
                type="checkbox" 
                className="form-checkbox h-4 w-4 rounded border-slate-700 bg-slate-800 text-brand-500 focus:ring-0 focus:ring-offset-0 transition-all cursor-pointer" 
                checked={allRowsSelected} 
                onChange={(e) => toggleSelectAll(e.target.checked)} 
                disabled={!canSelectAll} 
               />
            </th>
            <th className="px-4 py-5 w-[35%]">Target Email</th>
            <th className="px-4 py-5 w-40">Classification</th>
            <th className="px-4 py-5">Audit Intelligence</th>
            <th className="px-4 py-5 w-24 text-center">Score</th>
            <th className="px-8 py-5 w-32 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {data.length === 0 ? (
            <tr><td colSpan={6} className="px-8 py-20 text-center text-slate-500 text-sm font-medium italic">No leads match current filters.</td></tr>
          ) : (
            data.map((row) => {
              const auditData = JSON.parse(row.aiAnalysis || '{}');
              const isSelected = selectedRowIds.has(row.id);
              const isExpanded = expandedRows.has(row.id);

              return (
                <React.Fragment key={row.id}>
                  <tr className={`group transition-all ${isSelected ? 'bg-brand-500/10' : 'hover:bg-white/[0.02]'} ${isExpanded ? 'bg-slate-950/40 border-l-2 border-brand-500' : ''}`}>
                    <td className="px-8 py-5">
                        <input 
                          type="checkbox" 
                          className="form-checkbox h-4 w-4 rounded border-slate-700 bg-slate-800 text-brand-500 focus:ring-0 focus:ring-offset-0 transition-all cursor-pointer" 
                          checked={isSelected} 
                          onChange={(e) => toggleRowSelection(row.id, e.target.checked)} 
                        />
                    </td>
                    <td className="px-4 py-5">
                       <span className={`font-mono text-sm tracking-tight truncate ${row.recommendation === Recommendation.DROP ? 'text-slate-600 line-through opacity-50' : 'text-slate-100 font-medium'}`}>{row.displayEmail}</span>
                    </td>
                    <td className="px-4 py-5">
                      <StatusBadge recommendation={row.recommendation} reason={row.reason} />
                    </td>
                    <td className="px-4 py-5">
                        <p className="text-[11px] font-medium leading-relaxed text-slate-400 line-clamp-1 italic">
                            {row.probeResult === 'success' ? '✓ Handshake Verified' : row.probeResult === 'fail' ? '✗ Handshake Rejected' : (auditData.reputation || "Awaiting verification signals...")}
                        </p>
                    </td>
                    <td className="px-4 py-5 text-center">
                       <span className={`font-mono font-black text-xs ${row.mailboxConfidence > 80 ? 'text-emerald-500' : row.mailboxConfidence > 40 ? 'text-amber-500' : 'text-rose-500'}`}>{row.mailboxConfidence}%</span>
                    </td>
                    <td className="px-8 py-5 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button 
                          onClick={(e) => { e.stopPropagation(); onReverify(row.id); }}
                          disabled={row.isReverifying || row.isProbing}
                          className={`p-2 rounded-lg transition-all border border-transparent ${row.isReverifying ? 'bg-brand-500/20 text-brand-400 animate-spin' : 'hover:bg-brand-500/10 hover:border-brand-500/20 text-slate-400 hover:text-brand-400'}`}
                          title="Force Re-verify"
                        >
                           <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /></svg>
                        </button>
                        <button 
                          onClick={(e) => { e.stopPropagation(); onRunProbe(row.id); }}
                          disabled={row.isProbing}
                          className={`p-2 rounded-lg transition-all border border-transparent ${row.isProbing ? 'bg-brand-500/20 text-brand-400 animate-pulse' : 'hover:bg-brand-500/10 hover:border-brand-500/20 text-slate-400 hover:text-brand-400'}`}
                          title="Run Live Probe"
                        >
                           <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M13 10V3L4 14h7v7l9-11h-7z" strokeWidth={2} /></svg>
                        </button>
                        <button onClick={() => toggleExpand(row.id)} className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 transition-colors">
                          <svg className={`w-4 h-4 transition-transform duration-300 ${isExpanded ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M19 9l-7 7-7-7" strokeWidth={2} /></svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                  {isExpanded && (
                    <tr className="bg-slate-950/60 animate-in fade-in slide-in-from-top-2">
                      <td colSpan={6} className="px-8 py-8">
                        <div className="max-w-4xl border border-white/10 rounded-2xl bg-slate-900/40 p-10 overflow-hidden shadow-2xl relative backdrop-blur-md">
                            <h4 className="text-[11px] font-black uppercase tracking-[0.4em] text-brand-500 mb-10 pb-2 border-b border-brand-500/20 w-fit">Validation summary</h4>
                            
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                                <div className="space-y-8">
                                    <div className="flex items-start gap-8">
                                        <div className="text-[10px] font-black text-slate-500 uppercase w-32 pt-1 tracking-[0.2em] shrink-0">Input data:</div>
                                        <div className="font-mono text-base text-white font-bold tracking-tight">{row.displayEmail}</div>
                                    </div>
                                    <div className="flex items-start gap-8">
                                        <div className="text-[10px] font-black text-slate-500 uppercase w-32 pt-1 tracking-[0.2em] shrink-0">Classification:</div>
                                        <div className="flex items-center gap-3">
                                            <div className={`w-4 h-4 rounded-sm ${row.recommendation === Recommendation.SAFE ? 'bg-emerald-600' : row.recommendation === Recommendation.RISKY ? 'bg-amber-600' : 'bg-rose-600'}`}></div>
                                            <span className="text-base font-black text-slate-100">{row.recommendation === Recommendation.SAFE ? 'Deliverable' : row.recommendation === Recommendation.RISKY ? 'Risky' : 'Undeliverable'}</span>
                                        </div>
                                    </div>
                                    <div className="flex items-start gap-8">
                                        <div className="text-[10px] font-black text-slate-500 uppercase w-32 pt-1 tracking-[0.2em] shrink-0">Intelligence:</div>
                                        <div className="text-sm text-slate-300 leading-relaxed font-semibold">
                                            {row.probeResult === 'success' ? "Live SMTP handshake successfully verified recipient mailbox." : auditData.reputation || "Signals suggest potential delivery success."}
                                        </div>
                                    </div>
                                    <div className="pt-4 flex gap-3">
                                       <button 
                                          onClick={() => onRunProbe(row.id)}
                                          disabled={row.isProbing}
                                          className={`px-6 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all
                                            ${row.isProbing ? 'bg-slate-800 text-slate-600' : 'bg-white/5 hover:bg-white/10 text-white border border-white/10'}
                                          `}
                                       >
                                          {row.isProbing ? 'Probing...' : row.probeResult ? 'Re-Probe Mailbox' : 'Run Live Probe'}
                                       </button>

                                       <button 
                                          onClick={() => onReverify(row.id)}
                                          disabled={row.isReverifying}
                                          className={`px-6 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all
                                            ${row.isReverifying ? 'bg-slate-800 text-slate-600' : 'bg-white/5 hover:bg-white/10 text-white border border-white/10'}
                                          `}
                                       >
                                          {row.isReverifying ? 'Checking...' : 'Force Re-verify'}
                                       </button>
                                    </div>
                                </div>
                                
                                <div className="bg-slate-950/40 rounded-2xl border border-white/5 flex flex-col h-[300px] shadow-inner relative overflow-hidden">
                                    <div className="p-4 border-b border-white/5 bg-slate-950/40 flex items-center justify-between">
                                        <h5 className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-2">
                                            <span className={`w-1.5 h-1.5 rounded-full ${row.isProbing ? 'bg-brand-500 animate-pulse' : row.probeResult === 'success' ? 'bg-emerald-500' : row.probeResult === 'fail' ? 'bg-rose-500' : 'bg-slate-700'}`}></span>
                                            {row.isProbing ? 'Handshake Active' : 'Transporter Terminal'}
                                        </h5>
                                        {row.probeResult && (
                                           <span className={`text-[9px] font-black uppercase ${row.probeResult === 'success' ? 'text-emerald-500' : 'text-rose-500'}`}>
                                              {row.probeResult === 'success' ? 'PASS' : 'REJECTED'}
                                           </span>
                                        )}
                                    </div>
                                    <div className="flex-1 p-6 overflow-y-auto custom-scrollbar font-mono text-[10px] space-y-2">
                                        {row.probeLogs && row.probeLogs.length > 0 ? (
                                            row.probeLogs.map((log, i) => (
                                                <div key={i} className={`flex gap-3 ${log.startsWith('Resolving') ? 'text-brand-400' : log.includes('successful') || log.includes('250') ? 'text-emerald-400' : log.includes('Reject') || log.includes('550') ? 'text-rose-400' : 'text-slate-500'}`}>
                                                    <span className="opacity-30 shrink-0">[{i+1}]</span>
                                                    <span>{log}</span>
                                                </div>
                                            ))
                                        ) : (
                                            <div className="h-full flex flex-col items-center justify-center text-slate-600 text-center px-8 opacity-50 italic">
                                                <svg className="w-10 h-10 mb-4 opacity-20" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" strokeWidth={2} /></svg>
                                                <p>Transporter inactive. Initiate a Live Probe to visualize the handshake sequence.</p>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
};
