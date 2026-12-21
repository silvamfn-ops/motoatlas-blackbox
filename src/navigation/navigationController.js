/**
 * navigationController.js
 * Controlador principal do ciclo GPS (watchPosition) e integração entre RouteMatcher e VoiceNavigator.
 */

import { RouteMatcher } from './routeMatcher.js';
import { VoiceNavigator } from './voiceNavigator.js';

let routeMatcher = null;
const voiceNavigator = new VoiceNavigator();
let latestNavState = null;
let watchId = null;

// Callbacks opcionais configuráveis pela UI do MotoAtlas
let uiCallbacks = {
  onUpdate: () => {},
  onRecalculateNeeded: () => {},
  onError: (err) => console.warn('[MotoAtlas GPS]', err.code, err.message)
};

export function configureNavigationCallbacks(callbacks) {
  uiCallbacks = { ...uiCallbacks, ...callbacks };
}

/**
 * Inicializa uma nova rota calculada (ex: OSRM / Valhalla).
 * Deve ser chamada dentro de um evento de clique do utilizador para desbloquear o áudio no iOS Safari.
 */
export function startNavigation(routeCoordinates, routeSteps) {
  routeMatcher = new RouteMatcher(routeCoordinates, routeSteps);
  voiceNavigator.reset();

  // Desbloqueia o áudio no iOS Safari na interação do utilizador ("Iniciar Rota")
  voiceNavigator.speakUrgent('Navegação iniciada.');

  if (watchId !== null) {
    navigator.geolocation.clearWatch(watchId);
  }

  watchId = navigator.geolocation.watchPosition(
    onGpsUpdate,
    (err) => uiCallbacks.onError(err),
    {
      enableHighAccuracy: true,
      maximumAge: 0,      // Impede leitura de posições em cache com atraso
      timeout: 5000
    }
  );
}

/**
 * Para a navegação ativa e liberta o GPS e a fila de voz.
 */
export function stopNavigation() {
  if (watchId !== null) {
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
  }
  voiceNavigator.reset();
  routeMatcher = null;
  latestNavState = null;
}

/**
 * Callback principal de telemetria GPS.
 */
function onGpsUpdate(position) {
  if (!routeMatcher) return;

  const { latitude, longitude, speed, heading, accuracy } = position.coords;

  // Ignora leituras com precisão degradada (> 30m) que causem saltos de rua
  if (accuracy && accuracy > 30) return;

  // 1. Atualiza Map-Matching, progresso monotónico e passo ativo
  latestNavState = routeMatcher.update(latitude, longitude, speed, heading);

  // 2. Avalia gatilhos dinâmicos de voz passando callback do estado vivo
  voiceNavigator.evaluate(latestNavState, () => latestNavState);

  // 3. Notifica a UI e o BlackBox com os dados corrigidos
  uiCallbacks.onUpdate({
    roadName: latestNavState.roadName,
    distanceToManeuver: latestNavState.distanceToManeuver,
    instruction: latestNavState.activeStep.instruction,
    currentStepIndex: latestNavState.currentStepIndex,
    speedKmh: latestNavState.speedKmh,
    heading: latestNavState.heading,
    crossTrackError: latestNavState.crossTrackError
  });

  // 4. Dispara pedido de recálculo de rota apenas se sair efetivamente do corredor em movimento
  if (latestNavState.isOffRoute) {
    uiCallbacks.onRecalculateNeeded({
      lat: latitude,
      lng: longitude,
      heading: latestNavState.heading
    });
  }
}
