import React, { useState } from 'react';

export const BikeProfileTab: React.FC = () => {
  const [bikeModel, setBikeModel] = useState(
    () => localStorage.getItem('motoatlas_bike_model') || 'Honda NC750X (2024)'
  );
  const [calibrated, setCalibrated] = useState(false);

  const handleSaveModel = (val: string) => {
    setBikeModel(val);
    localStorage.setItem('motoatlas_bike_model', val);
  };

  return (
    <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
      <div>
        <h2 className="text-base font-bold text-white">Perfil da Mota & IMU</h2>
        <p className="text-xs text-slate-400 mt-1">
          Define o modelo da mota e calibra o ponto zero do giroscópio no suporte de guiador.
        </p>
      </div>

      <div>
        <label className="block text-xs font-bold text-slate-400 uppercase mb-1.5">
          Modelo da Motocicleta
        </label>
        <input
          type="text"
          value={bikeModel}
          onChange={(e) => handleSaveModel(e.target.value)}
          className="w-full h-12 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm"
        />
      </div>

      <button
        type="button"
        onClick={() => setCalibrated(true)}
        className="w-full h-14 rounded-xl bg-cyan-500 active:bg-cyan-400 text-slate-950 font-black text-sm"
      >
        {calibrated ? 'HORIZONTE IMU CALIBRADO (0°)' : 'CALIBRAR HORIZONTE DA MOTA (0°)'}
      </button>
    </div>
  );
};
