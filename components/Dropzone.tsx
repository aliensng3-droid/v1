
import React, { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { HeuristicValidationService } from '../services/HeuristicValidationService';

interface DropzoneProps {
  onFileLoaded: (data: { email: string; originalData: any }[], fileName: string) => void;
}

export const Dropzone: React.FC<DropzoneProps> = ({ onFileLoaded }) => {
  const [isDragging, setIsDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const processFile = async (file: File) => {
    setLoading(true);
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        const workbook = XLSX.read(data, { type: 'binary' });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        
        // Use sheet_to_json without header:1 to get objects with column keys
        const rows = XLSX.utils.sheet_to_json(sheet);
        
        const processedData: { email: string; originalData: any }[] = [];
        
        rows.forEach((row: any) => {
          // Heuristic to find the email field in the row
          let email: string | null = null;
          
          // 1. Try to find a key that looks like an email header
          const keys = Object.keys(row);
          const emailKey = keys.find(k => k.toLowerCase().includes('email') || k.toLowerCase() === 'mail');
          
          if (emailKey && row[emailKey] && typeof row[emailKey] === 'string' && row[emailKey].includes('@')) {
              email = row[emailKey];
          }
          
          // 2. Fallback: Search all values for something that looks like an email
          if (!email) {
              const values = Object.values(row);
              const potentialEmail = values.find(val => 
                  typeof val === 'string' && val.includes('@') && HeuristicValidationService.validateSyntax(val.trim())
              );
              if (potentialEmail) email = potentialEmail as string;
          }

          if (email && HeuristicValidationService.validateSyntax(email.trim())) {
              processedData.push({
                  email: email.trim(),
                  originalData: row
              });
          }
        });

        if (processedData.length === 0) {
            alert("Verification Failed: No email addresses detected in the provided file.");
        } else {
            // Limit to 1000 rows
            onFileLoaded(processedData.slice(0, 1000), file.name); 
        }
      } catch (err) {
        console.error("File parse error", err);
        alert("System Error: Critical failure during file ingestion.");
      } finally {
        setLoading(false);
      }
    };

    reader.readAsBinaryString(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  return (
    <div
      onClick={() => fileInputRef.current?.click()}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`
        group relative overflow-hidden rounded-[3rem] p-16 text-center cursor-pointer transition-all duration-500
        border-2 border-dashed
        ${isDragging 
          ? 'border-brand-500 bg-brand-500/10 scale-[1.01]' 
          : 'border-slate-800 bg-slate-900/40 hover:bg-slate-900/60 hover:border-brand-500/40 shadow-2xl shadow-black/40'}
      `}
    >
      <input 
        type="file" 
        ref={fileInputRef} 
        onChange={(e) => e.target.files && processFile(e.target.files[0])} 
        className="hidden" 
        accept=".xlsx,.xls,.csv"
      />
      
      {/* Visual Accents */}
      <div className="absolute top-0 right-0 w-32 h-32 bg-brand-500/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2 group-hover:bg-brand-500/20 transition-all"></div>
      <div className="absolute bottom-0 left-0 w-32 h-32 bg-emerald-500/10 rounded-full blur-3xl translate-y-1/2 -translate-x-1/2 group-hover:bg-emerald-500/20 transition-all"></div>

      <div className="relative z-10 flex flex-col items-center justify-center gap-8">
        {loading ? (
            <div className="flex flex-col items-center gap-6 py-4">
              <div className="w-16 h-16 border-4 border-slate-800 border-t-brand-500 rounded-full animate-spin"></div>
              <div className="space-y-2">
                <p className="text-xl font-black text-white tracking-tighter">Analyzing Data Package</p>
                <p className="text-sm text-slate-500 font-medium">Optimizing heuristics...</p>
              </div>
            </div>
        ) : (
            <>
              <div className="w-20 h-20 rounded-3xl bg-slate-950 flex items-center justify-center shadow-xl border border-white/5 group-hover:scale-110 transition-transform duration-500">
                <svg className="w-8 h-8 text-brand-400 group-hover:text-white transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                </svg>
              </div>
              
              <div className="space-y-2">
                 <p className="text-3xl font-black text-white tracking-tighter">Begin New Audit</p>
                 <p className="text-base text-slate-400 font-medium max-w-[280px] mx-auto leading-tight">Drag your Excel or CSV list here to initiate the intelligence scan</p>
                 <div className="pt-6 flex items-center justify-center gap-3">
                    <span className="px-3 py-1 rounded-full bg-slate-950/80 border border-white/5 text-[9px] font-black text-slate-500 uppercase tracking-[0.2em]">.CSV</span>
                    <span className="px-3 py-1 rounded-full bg-slate-950/80 border border-white/5 text-[9px] font-black text-slate-500 uppercase tracking-[0.2em]">.XLSX</span>
                    <span className="px-3 py-1 rounded-full bg-slate-950/80 border border-white/5 text-[9px] font-black text-slate-500 uppercase tracking-[0.2em]">UP TO 1,000</span>
                 </div>
              </div>
            </>
        )}
      </div>
    </div>
  );
};
