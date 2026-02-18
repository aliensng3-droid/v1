
import React from 'react';
import { Recommendation } from '../types';

interface StatusBadgeProps {
  recommendation: Recommendation;
  reason?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ recommendation, reason }) => {
  let style = "text-slate-500";
  let boxColor = "bg-slate-700";
  let label = "Unknown";

  if (recommendation === Recommendation.SAFE) {
    style = "text-emerald-400";
    boxColor = "bg-emerald-600";
    label = "Deliverable";
  } else if (recommendation === Recommendation.DROP) {
    style = "text-rose-400";
    boxColor = "bg-rose-600";
    label = "Blocked";
  } else if (recommendation === Recommendation.RISKY) {
    style = "text-amber-400";
    boxColor = "bg-amber-600";
    label = "Risky";
  }

  return (
    <div className="flex items-center gap-2">
      <div className={`w-3 h-3 rounded-sm ${boxColor} shadow-sm`}></div>
      <div className="flex flex-col">
        <span className={`text-[11px] font-black uppercase tracking-wider ${style}`}>
          {label}
        </span>
        {reason && reason !== 'Safe' && (
          <span className="text-[9px] text-slate-600 font-bold uppercase tracking-widest truncate max-w-[120px]">
            {reason}
          </span>
        )}
      </div>
    </div>
  );
};
