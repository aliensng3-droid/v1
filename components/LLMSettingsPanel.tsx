
import React, { useState, useEffect } from 'react';
import { LLMSettings, LLMProvider } from '../types';

interface LLMSettingsPanelProps {
  settings: LLMSettings;
  onSave: (settings: LLMSettings) => void;
  isOpen: boolean;
  onClose: () => void;
}

const PROVIDERS: { id: LLMProvider; name: string; defaultModel: string; icon: string }[] = [
  { id: 'gemini', name: 'Google Gemini', defaultModel: 'gemini-3-flash-preview', icon: 'M19.424 5.053c-4.469-1.394-8.875 1.776-8.875 1.776s.891-5.637-2.67-8.156C3.41 1.624.5.5.5.5s1.296 3.896-.703 6.643c-2.43 3.34-6.417 3.313-6.417 3.313s4.306 1.773 5.753 5.488c1.558 3.996 1.139 7.42 1.139 7.42s3.65-2.298 5.787-5.908c2.096-3.535 2.16-8.232 2.16-8.232s5.118-2.316 11.204-4.17z' },
  { id: 'openai', name: 'OpenAI (ChatGPT)', defaultModel: 'gpt-4o', icon: 'M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1195 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1 .6765 8.1643l-.142-.0805-4.7784-2.7629a.7948.7948 0 0 0-.3927-.6813zm2.0269-3.6331a4.4708 4.4708 0 0 1 .5346 3.0137l-.142-.0852-4.783-2.7582a.7712.7712 0 0 0-.7806 0L9.9502 11.6565V9.3241a.0804.0804 0 0 1 .0332-.0615l4.873-2.8149a4.4944 4.4944 0 0 1 6.1441 1.6464zM6.46 14.6593v-6.68h.142a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944l2.02-1.1686a.7995.7995 0 0 0 .3927-.6813zM9.1683 8.3569l2.8441-1.6464 2.8252 1.6369v3.2552l-2.8252 1.6369-2.8441-1.6369z' },
  { id: 'deepseek', name: 'DeepSeek', defaultModel: 'deepseek-chat', icon: 'M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8z' },
  { id: 'grok', name: 'Grok (xAI)', defaultModel: 'grok-beta', icon: 'M17.47 6.12h3.36l-7.34 8.39 8.64 11.42H15.3l-5.32-6.96-6.13 6.96H.56l7.73-8.83L0 6.12h6.8l4.91 6.48 5.76-6.48zm-1.18 17.8h1.86L6.5 7.6H4.5z' },
  { id: 'claude', name: 'Anthropic Claude', defaultModel: 'claude-3-5-sonnet-20240620', icon: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 15h-2v-6h2v6zm0-8h-2V7h2v2z' }
];

export const LLMSettingsPanel: React.FC<LLMSettingsPanelProps> = ({ settings, onSave, isOpen, onClose }) => {
  const [localSettings, setLocalSettings] = useState<LLMSettings>(settings);

  useEffect(() => {
    setLocalSettings(settings);
  }, [settings]);

  if (!isOpen) return null;

  const handleProviderChange = (providerId: LLMProvider) => {
    const provider = PROVIDERS.find(p => p.id === providerId);
    setLocalSettings({
      ...localSettings,
      provider: providerId,
      model: provider?.defaultModel || ''
    });
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-end">
      <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm" onClick={onClose}></div>
      <div className="relative w-full max-w-md h-full bg-slate-900 border-l border-white/10 shadow-2xl p-8 flex flex-col animate-in slide-in-from-right duration-300">
        <div className="flex items-center justify-between mb-10">
          <div>
            <h2 className="text-2xl font-black text-white tracking-tight">Intelligence Engine</h2>
            <p className="text-xs font-bold text-brand-400 uppercase tracking-widest mt-1">Provider Configuration</p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-white/5 rounded-xl transition-colors">
            <svg className="w-6 h-6 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M6 18L18 6M6 6l12 12" strokeWidth={2} /></svg>
          </button>
        </div>

        <div className="flex-1 space-y-8 overflow-y-auto custom-scrollbar pr-2">
          
          <div className="space-y-4">
             <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest block">Select AI Provider</label>
             <div className="grid grid-cols-1 gap-3">
               {PROVIDERS.map(p => (
                 <button
                   key={p.id}
                   onClick={() => handleProviderChange(p.id)}
                   className={`
                     relative flex items-center gap-4 p-4 rounded-xl border transition-all text-left group
                     ${localSettings.provider === p.id 
                       ? 'bg-brand-500/10 border-brand-500/50' 
                       : 'bg-slate-950 border-white/5 hover:border-white/20'}
                   `}
                 >
                    <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${localSettings.provider === p.id ? 'bg-brand-500 text-white' : 'bg-slate-800 text-slate-400'}`}>
                       {/* Simplified Icon Placeholder */}
                       {p.id === 'gemini' ? (
                         <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.4 7.2h7.6l-6 4.8 2.4 7.2-6-4.8-6 4.8 2.4-7.2-6-4.8h7.6z"/></svg>
                       ) : (
                         <span className="font-bold text-xs">{p.name.charAt(0)}</span>
                       )}
                    </div>
                    <div>
                       <div className={`font-bold text-sm ${localSettings.provider === p.id ? 'text-white' : 'text-slate-300'}`}>{p.name}</div>
                       <div className="text-[10px] text-slate-500 font-mono mt-0.5">Model: {localSettings.model}</div>
                    </div>
                    {localSettings.provider === p.id && (
                      <div className="absolute right-4 w-2 h-2 rounded-full bg-brand-500 shadow-[0_0_10px_rgba(14,165,233,0.8)]"></div>
                    )}
                 </button>
               ))}
             </div>
          </div>

          <div className="space-y-4 pt-4 border-t border-white/5">
            <div className="space-y-2">
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Model Name (Override)</label>
              <input 
                type="text" 
                value={localSettings.model} 
                onChange={e => setLocalSettings({...localSettings, model: e.target.value})}
                className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm font-mono focus:border-brand-500 outline-none transition-all text-white"
              />
            </div>

            {localSettings.provider !== 'gemini' && (
              <div className="space-y-2 animate-in fade-in">
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">API Key</label>
                <input 
                  type="password" 
                  value={localSettings.apiKey} 
                  onChange={e => setLocalSettings({...localSettings, apiKey: e.target.value})}
                  placeholder={`Enter your ${localSettings.provider} API Key`}
                  className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm font-mono focus:border-brand-500 outline-none transition-all text-white placeholder-slate-600"
                />
                <p className="text-[10px] text-slate-500 leading-relaxed">
                  Keys are stored locally in browser memory and sent directly to the provider endpoint via client-side fetch.
                </p>
              </div>
            )}
            
            {localSettings.provider === 'gemini' && (
              <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-xl">
                 <p className="text-[10px] font-bold text-emerald-400">
                   Gemini uses the securely linked Google Account token. No manual key required.
                 </p>
              </div>
            )}
          </div>
        </div>

        <div className="pt-8 border-t border-white/10 mt-auto">
          <button 
            onClick={() => { onSave(localSettings); onClose(); }}
            className="w-full py-4 rounded-2xl font-black uppercase tracking-widest text-xs transition-all bg-brand-500 hover:bg-brand-400 text-white shadow-xl shadow-brand-500/20"
          >
            Save Configuration
          </button>
        </div>
      </div>
    </div>
  );
};
