import React, { useState } from 'react';
import type { ApplicationSettings } from '../../types/settings';

export interface AppBlackboxTabProps {
  app: ApplicationSettings;
  onChange: (patch: Partial<ApplicationSettings>) => void;
}

export const AppBlackboxTab: React.FC<AppBlackboxTabProps> = ({ app, onChange }) => {
  const [calibrating, setCalibrating] = useState(false);
  const [oauthConnecting, setOauthConnecting] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  /**
   * Calibra o ponto zero (0°) do sensor de inclinação (Lean Angle)
   * lendo a orientação atual do iPhone/Android no suporte de guiador.
   */
  const handleCalibrateZeroLean = async () => {
    setCalibrating(true);
    setFeedbackMsg(null);

    try {
      // iOS 13+ / 15.8.8 exige requestPermission() num gesto do utilizador
      const DeviceOrientationEventAny = window.DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };

      if (
        typeof DeviceOrientationEventAny !== 'undefined' &&
        typeof DeviceOrientationEventAny.requestPermission === 'function'
      ) {
        const permission = await DeviceOrientationEventAny.requestPermission();
        if (permission !== 'granted') {
          setFeedbackMsg('Permissão de sensores recusada no Safari.');
          setCalibrating(false);
          return;
        }
      }

      const sample = await new Promise<{ gamma: number; beta: number }>((resolve) => {
        let settled = false;
        const timer = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            resolve({ gamma: 0, beta: 0 });
          }
        }, 700);

        const handler = (ev: DeviceOrientationEvent) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          window.removeEventListener('deviceorientation', handler);
          resolve({
            gamma: Number((ev.gamma ?? 0).toFixed(2)),
            beta: Number((ev.beta ?? 0).toFixed(2)),
          });
        };

        window.addEventListener('deviceorientation', handler, { once: true });
      });

      const nowISO = new Date().toISOString();
      onChange({
        sensorCalibration: {
          zeroRollOffsetDeg: sample.gamma,
          zeroPitchOffsetDeg: sample.beta,
          calibratedAtISO: nowISO,
        },
      });
      setFeedbackMsg(
        `Zero calibrado (Roll ${sample.gamma.toFixed(1)}° · Pitch ${sample.beta.toFixed(1)}°)`
      );
    } catch {
      onChange({
        sensorCalibration: {
          zeroRollOffsetDeg: 0,
          zeroPitchOffsetDeg: 0,
          calibratedAtISO: new Date().toISOString(),
        },
      });
      setFeedbackMsg('Zero redefinido para 0.0°.');
    } finally {
      setCalibrating(false);
    }
  };

  /**
   * Inicia o fluxo OAuth2 implícito / token client do Google Drive ou ativa a sincronização.
   */
  const handleGoogleDriveOAuth = () => {
    const clientId = app.googleDriveSync.clientId.trim();
    if (!clientId) {
      setFeedbackMsg('Introduz o Google OAuth2 Client ID antes de ligar.');
      return;
    }

    setOauthConnecting(true);
    setFeedbackMsg(null);

    try {
      const redirectUri = `${window.location.origin}${window.location.pathname}`;
      const scope = encodeURIComponent('https://www.googleapis.com/auth/drive.file');
      const authUrl =
        `https://accounts.google.com/o/oauth2/v2/auth` +
        `?client_id=${encodeURIComponent(clientId)}` +
        `&redirect_uri=${encodeURIComponent(redirectUri)}` +
        `&response_type=token` +
        `&scope=${scope}` +
        `&include_granted_scopes=true` +
        `&prompt=consent`;

      onChange({
        googleDriveSync: {
          ...app.googleDriveSync,
          enabled: true,
          autoUploadOnRideEnd: true,
          lastSyncISO: new Date().toISOString(),
        },
      });

      window.open(authUrl, '_blank', 'noopener,noreferrer');
      setFeedbackMsg('Janela OAuth2 do Google Drive aberta.');
    } finally {
      setOauthConnecting(false);
    }
  };

  const btEnabled = app.bluetoothAudioPrewarm.enabled;
  const btMs = app.bluetoothAudioPrewarm.prewarmLeadTimeMs || 400;

  return (
    <div className="space-y-6">
      {feedbackMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-400/50 text-xs font-bold text-emerald-200">
          {feedbackMsg}
        </div>
      )}

      {/* 1. Calibração do Zero (0°) do Sensor de Inclinação (Lean Angle) */}
      <section className="p-4 rounded-2xl bg-[#111722] border border-slate-800 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
              Sensor de Inclinação (Lean Angle)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Com a mota na vertical, define a posição atual do suporte como 0°.
            </p>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-[#0A0E14] border border-slate-700 text-right shrink-0">
            <div className="text-[10px] font-bold uppercase text-slate-500">Offset 0°</div>
            <div className="text-sm font-black text-emerald-400">
              {app.sensorCalibration.zeroRollOffsetDeg.toFixed(1)}°
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={calibrating}
          onClick={handleCalibrateZeroLean}
          className="w-full min-h-[60px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] disabled:opacity-50 text-[#0A0E14] font-black text-base tracking-wide shadow-[0_0_25px_rgba(16,185,129,0.28)] transition-all"
        >
          {calibrating ? 'A CALIBRAR HORIZONTE...' : 'CALIBRAR ZERO (0°) AGORA'}
        </button>

        {app.sensorCalibration.calibratedAtISO && (
          <div className="text-[11px] text-slate-400">
            Última calibração:{' '}
            <span className="text-slate-200 font-semibold">
              {new Date(app.sensorCalibration.calibratedAtISO).toLocaleString('pt-PT')}
            </span>
          </div>
        )}
      </section>

      {/* 2. Pré-aquecimento Bluetooth (400 ms) para Intercomunicador */}
      <section className="p-4 rounded-2xl bg-[#111722] border border-slate-800 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-sky-400">
              Intercomunicador Bluetooth (400 ms)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Envia pulso silencioso de {btMs} ms antes da voz para evitar corte da 1.ª sílaba.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={btEnabled}
            onClick={() =>
              onChange({
                bluetoothAudioPrewarm: {
                  enabled: !btEnabled,
                  prewarmLeadTimeMs: 400,
                },
              })
            }
            className={`min-w-[84px] min-h-[52px] px-4 rounded-xl border-2 font-black text-sm transition-all active:scale-95 ${
              btEnabled
                ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                : 'bg-[#0A0E14] border-slate-700 text-slate-400'
            }`}
          >
            {btEnabled ? 'ATIVO' : 'OFF'}
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {[250, 400, 600].map((ms) => {
            const active = btEnabled && btMs === ms;
            return (
              <button
                key={ms}
                type="button"
                onClick={() =>
                  onChange({
                    bluetoothAudioPrewarm: {
                      enabled: true,
                      prewarmLeadTimeMs: ms,
                    },
                  })
                }
                className={`min-h-[48px] rounded-xl border-2 font-extrabold text-sm transition-all ${
                  active
                    ? 'bg-sky-500/20 border-sky-400 text-white'
                    : 'bg-[#0A0E14] border-slate-800 text-slate-400'
                }`}
              >
                {ms} ms {ms === 400 ? '★' : ''}
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Ligação OAuth2 ao Google Drive (Caixa Negra 1 Hz) */}
      <section className="p-4 rounded-2xl bg-[#111722] border border-slate-800 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-400">
              Arquivo Automático Google Drive (OAuth2)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Sincroniza os logs JSON v3.0.0 da Caixa Negra após cada viagem.
            </p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-lg text-xs font-black border ${
              app.googleDriveSync.enabled
                ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                : 'bg-slate-900 border-slate-700 text-slate-400'
            }`}
          >
            {app.googleDriveSync.enabled ? 'LIGADO' : 'LOCAL'}
          </span>
        </div>

        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
            Google OAuth2 Client ID
          </label>
          <input
            type="text"
            value={app.googleDriveSync.clientId}
            onChange={(e) =>
              onChange({
                googleDriveSync: {
                  ...app.googleDriveSync,
                  clientId: e.target.value,
                },
              })
            }
            placeholder="000000000000-xxxx.apps.googleusercontent.com"
            className="w-full min-h-[54px] px-4 rounded-xl bg-[#0A0E14] border-2 border-slate-700 focus:border-amber-400 text-sm font-mono text-white outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={oauthConnecting}
            onClick={handleGoogleDriveOAuth}
            className="min-h-[56px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-[#0A0E14] font-black text-sm tracking-wide transition-all"
          >
            {oauthConnecting ? 'A LIGAR...' : 'LIGAR GOOGLE DRIVE'}
          </button>

          <button
            type="button"
            onClick={() =>
              onChange({
                googleDriveSync: {
                  ...app.googleDriveSync,
                  wifiOnlyUpload: !app.googleDriveSync.wifiOnlyUpload,
                },
              })
            }
            className={`min-h-[56px] px-4 rounded-xl border-2 font-extrabold text-sm transition-all ${
              app.googleDriveSync.wifiOnlyUpload
                ? 'bg-emerald-500/15 border-emerald-400 text-emerald-200'
                : 'bg-[#0A0E14] border-slate-700 text-slate-300'
            }`}
          >
            Apenas Wi-Fi: {app.googleDriveSync.wifiOnlyUpload ? 'SIM' : 'NÃO'}
          </button>
        </div>
      </section>
    </div>
  );
};

export default AppBlackboxTab;
