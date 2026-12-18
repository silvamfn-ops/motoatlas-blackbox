import React from 'react';
import { Compass, ShieldCheck, Radio } from 'lucide-react';

export default function App() {
  return (
    <main className="min-h-screen w-full bg-[#0A0E14] text-white flex flex-col items-center justify-between p-6 select-none">
      <header className="w-full max-w-md flex items-center justify-between pt-2">
        <span className="text-xs font-mono tracking-widest uppercase text-[#CDAD6D]">
          MOTOATLAS BLACKBOX v3.0
        </span>
        <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[#00E676]">
          <ShieldCheck className="w-4 h-4" /> PWA READY
        </span>
      </header>

      <section className="flex flex-col items-center text-center max-w-md gap-5">
        <img
          src="./icon-192.png"
          alt="MotoAtlas Blackbox"
          className="w-28 h-28 rounded-3xl shadow-2xl border border-[#CDAD6D]/30"
        />
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight">
            MotoAtlas <span className="text-[#CDAD6D]">Blackbox</span>
          </h1>
          <p className="text-sm text-slate-400">
            Fundação do repositório concluída. Pronto para iniciar a Fase 1 (Contratos TypeScript e IndexedDB).
          </p>
        </div>

        <div className="w-full grid grid-cols-2 gap-3 pt-2">
          <div className="bg-[#111822] border border-slate-800 rounded-2xl p-4 flex flex-col items-center gap-1">
            <Compass className="w-5 h-5 text-[#00E5FF]" />
            <span className="text-xs text-slate-400">Navegação</span>
            <span className="text-sm font-semibold text-white">Local-First</span>
          </div>
          <div className="bg-[#111822] border border-slate-800 rounded-2xl p-4 flex flex-col items-center gap-1">
            <Radio className="w-5 h-5 text-[#FF2A4B]" />
            <span className="text-xs text-slate-400">Telemetria</span>
            <span className="text-sm font-semibold text-white">1 Hz Blackbox</span>
          </div>
        </div>
      </section>

      <footer className="text-xs text-slate-500 font-mono pb-2">
        iOS 15.8.8 &amp; Android Compatible
      </footer>
    </main>
  );
}
