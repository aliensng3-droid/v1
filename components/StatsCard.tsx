
import React from 'react';

interface StatsCardProps {
  label: string;
  value: number;
  total: number;
  color: string;
  textColor: string;
  icon: React.ReactNode;
  onClick?: () => void;
  isActive?: boolean;
}

export const StatsCard: React.FC<StatsCardProps> = ({ label, value, total, color, textColor, icon, onClick, isActive }) => {
  const percentage = total > 0 ? Math.round((value / total) * 100) : 0;

  return (
    <div 
        onClick={onClick}
        className={`
            relative p-6 rounded-3xl border transition-all duration-300 overflow-hidden
            ${onClick ? 'cursor-pointer active:scale-[0.98]' : ''}
            ${isActive 
                ? 'bg-slate-800 border-brand-500/50 shadow-2xl shadow-brand-500/20' 
                : 'bg-slate-900/40 border-white/5 hover:border-white/10 hover:-translate-y-1 shadow-xl'}
        `}
    >
      <div className="relative z-10 flex flex-col gap-6">
        <div className="flex items-start justify-between">
          <div className={`p-3 rounded-2xl bg-slate-950 shadow-inner ${textColor}`}>
              {icon}
          </div>
          <div className="text-right">
            <div className={`text-4xl font-black tracking-tighter ${textColor}`}>
              {value.toLocaleString()}
            </div>
          </div>
        </div>
        
        <div className="space-y-2">
          <div className="flex justify-between items-end">
              <h4 className="text-slate-500 text-[10px] font-black uppercase tracking-widest">{label}</h4>
              <span className={`text-[11px] font-bold font-mono ${textColor}`}>{percentage}%</span>
          </div>
          <div className="w-full h-1.5 bg-slate-950 rounded-full overflow-hidden p-[1px] border border-white/5">
              <div 
                  className={`h-full rounded-full transition-all duration-1000 ease-in-out ${color}`} 
                  style={{ width: `${percentage}%` }}
              />
          </div>
        </div>
      </div>
      
      {/* Subtile background pattern */}
      <div className="absolute top-0 right-0 -translate-y-1/2 translate-x-1/2 w-32 h-32 bg-white/5 rounded-full blur-2xl pointer-events-none"></div>
    </div>
  );
};