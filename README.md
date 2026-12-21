# MotoAtlas — Motor de Map-Matching e Navegação por Voz (iOS 15.8.8 Fix)

Módulos ES6 desenhados para eliminar o atraso nas instruções de voz e a perda de contexto de via (`Via sem nome`) no MotoAtlas em ambiente Safari iOS 15.8.8.

## Estrutura de Ficheiros

- `src/navigation/routeMatcher.js` — Projeção planar contínua na polilinha, progresso estritamente monotónico, deteção de ultrapassagem de plano perpendicular da manobra e filtro de ruído em paragem (`< 5 km/h`).
- `src/navigation/voiceNavigator.js` — Cálculo dinâmico de gatilhos baseado em *Time-to-Maneuver* (TTM) com compensação de latência TTS do iOS (`1.8s`), descarte silencioso de instruções expiradas e dupla validação em `utterance.onstart`.
- `src/navigation/navigationController.js` — Integração com `navigator.geolocation.watchPosition` e gestão do ciclo de vida da rota.

## Exemplo Rápido de Utilização

```javascript
import { configureNavigationCallbacks, startNavigation } from './src/navigation/navigationController.js';

configureNavigationCallbacks({
  onUpdate: (state) => {
    console.log(state.roadName, state.distanceToManeuver, state.instruction);
  },
  onRecalculateNeeded: ({ lat, lng, heading }) => {
    // Chamar motor de routing (OSRM / Valhalla) e reiniciar startNavigation()
  }
});

// Chamar dentro do handler de clique do botão "Iniciar" para desbloquear o TTS no Safari iOS
document.getElementById('btn-start').addEventListener('click', () => {
  startNavigation(routeCoords, routeSteps);
});
```
