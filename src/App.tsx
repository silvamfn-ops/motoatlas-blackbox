import React, { useEffect, useState } from 'react';
import {
  Compass,
  Disc,
  Map as MapIcon,
  Navigation,
  Radio,
  ShieldAlert,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  TacticalMapView,
  type EstiloMapaTatico,
  type PerspetivaMapaTatico,
} from './components/TacticalMapView';
import { RADARES_SINCRO_PT, type RadarSINCRO } from './data/radaresPT';
import { PONTOS_NEGROS_ANSR_PT } from './data/pontosNegrosPT';
import {
  adicionarRadarPessoal,
  carregarConfiguracaoBlackbox,
  guardarConfiguracaoBlackbox,
  listarRadaresPessoais,
} from './services/localDbService';
import {
  telemetryEngine,
  type EstadoTelemetriaVivo,
} from './services/telemetryEngineService';
import { voiceCopilot } from './services/voiceCopilotService';

export function App() {
  const [telemetria, setTelemetria] = useState<EstadoTelemetriaVivo>(() =>
    telemetryEngine.obterEstado()
  );
  const [seguirPosicao, setSeguirPosicao] = useState(true);
  const [estiloMapa, setEstiloMapa] = useState<EstiloMapaTatico>('noite');
  const [perspetivaMapa, setPerspetivaMapa] =
    useState<PerspetivaMapaTatico>('3d_simples');
  const [vozAtiva, setVozAtiva] = useState(true);
  const [radaresTotais, setRadaresTotais] =
    useState<RadarSINCRO[]>(RADARES_SINCRO_PT);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const mostrarToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 3500);
  };

  useEffect(() => {
    let ativo = true;

    async function inicializar() {
      const cfg = await carregarConfiguracaoBlackbox();
      if (!ativo) return;

      setEstiloMapa(cfg.estiloMapa);
      setPerspetivaMapa(cfg.perspetivaMapa);
      setVozAtiva(cfg.vozAtiva);
      telemetryEngine.atualizarConfiguracao(cfg);

      const pessoais = await listarRadaresPessoais();
      const combinados = [...RADARES_SINCRO_PT, ...pessoais];
      setRadaresTotais(combinados);

      telemetryEngine.atualizarContextoAlertas({
        radares: combinados,
        pontosNegros: PONTOS_NEGROS_ANSR_PT,
        incidentes: [],
      });

      telemetryEngine.iniciarGPS();
    }

    void inicializar();
    const unsub = telemetryEngine.subscrever(setTelemetria);

    return () => {
      ativo = false;
      unsub();
    };
  }, []);

  const alternarGravacao = async () => {
    voiceCopilot.desbloquearAudioNoToque();
    await telemetryEngine.ativarSensoresInclinacao();

    if (telemetria.gravando) {
      const concluida = await telemetryEngine.pararGravacaoCaixaNegra();
      if (concluida) {
        mostrarToast(
          `Viagem guardada: ${concluida.distanciaTotalKm.toFixed(2)} km (${concluida.totalPontos} pts)`
        );
      }
    } else {
      await telemetryEngine.iniciarGravacaoCaixaNegra({
        titulo: 'Teste de Campo MotoAtlas',
      });
      mostrarToast('Caixa Negra a gravar em IndexedDB (1 Hz)');
    }
  };

  const alternarVoz = async () => {
    voiceCopilot.desbloquearAudioNoToque();
    const novoEstado = !vozAtiva;
    setVozAtiva(novoEstado);
    const cfg = await guardarConfiguracaoBlackbox({ vozAtiva: novoEstado });
    telemetryEngine.atualizarConfiguracao(cfg);
    if (novoEstado) {
      voiceCopilot.falar('Copiloto de voz ativo.', 'alta');
    }
  };

  const alternarPerspetiva = async () => {
    const ordem: PerspetivaMapaTatico[] = [
      '3d_simples',
      'bird_view',
      '2d',
      'carta_militar',
    ];
    const proxima = ordem[(ordem.indexOf(perspetivaMapa) + 1) % ordem.length];
    setPerspetivaMapa(proxima);
    await guardarConfiguracaoBlackbox({ perspetivaMapa: proxima });
  };

  const marcarRadarAqui = async (coords?: { lat: number; lng: number }) => {
    voiceCopilot.desbloquearAudioNoToque();
    const alvoLat = coords?.lat ?? telemetria.lat;
    const alvoLng = coords?.lng ?? telemetria.lng;

    if (typeof alvoLat !== 'number' || typeof alvoLng !== 'number') {
      mostrarToast('A aguardar sinal GPS para marcar radar.');
      return;
    }

    const novo = await adicionarRadarPessoal({
      lat: alvoLat,
      lng: alvoLng,
      limiteKmh: 50,
      direcaoGraus: telemetria.rumoGraus,
    });

    const atualizados = [...radaresTotais, novo];
    setRadaresTotais(atualizados);
    telemetryEngine.atualizarContextoAlertas({ radares: atualizados });
    voiceCopilot.falar('Radar pessoal registado.', 'alta');
    mostrarToast('Radar pessoal guardado no mapa e IndexedDB!');
  };

  return (
    <div className="relative w-screen h-screen bg-[#0E1318] text-white overflow-hidden font-sans">
      <TacticalMapView
        lat={telemetria.lat}
        lng={telemetria.lng}
        rumoGraus={telemetria.rumoGraus}
        velocidadeKmh={telemetria.velocidadeKmh}
        seguirPosicao={seguirPosicao}
        onDesativarSeguimento={() => setSeguirPosicao(false)}
        estiloMapa={estiloMapa}
        perspetivaMapa={perspetivaMapa}
        radares={radaresTotais}
        pontosNegros={PONTOS_NEGROS_ANSR_PT}
        incidentes={[]}
        onLongPressMapa={(c) => void marcarRadarAqui(c)}
      />

      <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-2 bg-[#0E1318]/90 border border-slate-800 backdrop-blur-md px-3 py-2 rounded-2xl shadow-lg">
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              telemetria.gpsAtivo ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
            }`}
          />
          <span className="text-xs font-bold tracking-wider uppercase text-slate-200">
            {telemetria.gpsAtivo
              ? `GPS ±${telemetria.precisaoM}m`
              : telemetria.erroGps || 'A localizar...'}
          </span>
          <span className="text-xs text-slate-500">|</span>
          <span className="text-xs font-semibold text-emerald-400">
            {radaresTotais.length} Radares · {PONTOS_NEGROS_ANSR_PT.length} ANSR
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            onClick={() => void alternarPerspetiva()}
            className="flex items-center gap-1.5 bg-[#0E1318]/90 border border-slate-700 px-3 py-2 rounded-2xl text-xs font-bold uppercase tracking-wider active:scale-95"
          >
            <MapIcon className="w-4 h-4 text-emerald-400" />
            <span>{perspetivaMapa.replace('_', ' ')}</span>
          </button>

          <button
            onClick={() => void alternarVoz()}
            className={`p-2.5 rounded-2xl border active:scale-95 ${
              vozAtiva
                ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-400'
                : 'bg-[#0E1318]/90 border-slate-700 text-slate-400'
            }`}
            aria-label="Alternar Voz"
          >
            {vozAtiva ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {(telemetria.radarProximo || telemetria.pontoNegroProximo) && (
        <div className="absolute top-16 left-3 right-3 flex justify-center pointer-events-none">
          <div className="bg-red-600/95 border border-red-400 px-4 py-2.5 rounded-2xl shadow-2xl flex items-center gap-3">
            <ShieldAlert className="w-6 h-6 text-white shrink-0" />
            <div className="text-sm font-extrabold">
              {telemetria.radarProximo
                ? `RADAR ${telemetria.radarProximo.radar.limiteKmh} KM/H a ${Math.round(
                    telemetria.radarProximo.distanciaMetros
                  )}m`
                : `PONTO NEGRO ANSR a ${Math.round(
                    telemetria.pontoNegroProximo!.distanciaMetros
                  )}m`}
            </div>
          </div>
        </div>
      )}

      {toastMsg && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 bg-slate-900/95 border border-emerald-500/50 text-emerald-300 text-xs font-bold px-4 py-2 rounded-full shadow-xl z-30">
          {toastMsg}
        </div>
      )}

      <div className="absolute bottom-4 left-3 right-3 flex items-end justify-between gap-3 pointer-events-none">
        <div className="pointer-events-auto bg-[#0E1318]/92 border border-slate-800 backdrop-blur-md px-5 py-3 rounded-3xl shadow-2xl flex items-baseline gap-2">
          <span className="text-5xl font-black tracking-tighter tabular-nums text-white">
            {telemetria.velocidadeKmh}
          </span>
          <div className="flex flex-col text-[11px] font-bold uppercase text-slate-400 leading-tight">
            <span>km/h</span>
            <span className="text-emerald-400">{telemetria.inclinacaoGraus}°</span>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          {!seguirPosicao && (
            <button
              onClick={() => setSeguirPosicao(true)}
              className="flex items-center gap-1.5 bg-emerald-500 text-slate-950 font-extrabold text-xs uppercase px-3.5 py-3 rounded-2xl shadow-lg active:scale-95"
            >
              <Navigation className="w-4 h-4" />
              <span>Centrar</span>
            </button>
          )}

          <button
            onClick={() => void marcarRadarAqui()}
            className="flex items-center gap-1.5 bg-slate-900/95 border border-red-500/50 text-red-400 font-bold text-xs uppercase px-3.5 py-3 rounded-2xl shadow-lg active:scale-95"
            title="Marcar Radar na posição atual (ou pressão longa no mapa)"
          >
            <Radio className="w-4 h-4" />
            <span>+ Radar</span>
          </button>

          <button
            onClick={() => void alternarGravacao()}
            className={`flex items-center gap-2 font-extrabold text-xs uppercase px-4 py-3 rounded-2xl shadow-lg active:scale-95 ${
              telemetria.gravando
                ? 'bg-red-600 text-white animate-pulse'
                : 'bg-emerald-500 text-slate-950'
            }`}
          >
            {telemetria.gravando ? (
              <>
                <Square className="w-4 h-4 fill-current" />
                <span>
                  Parar ({telemetria.viagemAtiva?.distanciaTotalKm.toFixed(1) ?? '0.0'} km)
                </span>
              </>
            ) : (
              <>
                <Disc className="w-4 h-4" />
                <span>Gravar</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="absolute bottom-24 right-3 pointer-events-none bg-[#0E1318]/85 border border-slate-800 px-2.5 py-1.5 rounded-xl flex items-center gap-1 text-[11px] font-bold text-slate-300">
        <Compass className="w-3.5 h-3.5 text-emerald-400" />
        <span>{telemetria.rumoGraus}°</span>
      </div>
    </div>
  );
}

export default App;
