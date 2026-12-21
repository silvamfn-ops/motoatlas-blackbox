/**
 * voiceNavigator.js
 * Disparo dinâmico baseado em Time-to-Maneuver (TTM) e gestor anti-lag para iOS Safari TTS.
 */

const IOS_TTS_LATENCY_SEC = 1.8; // Tempo médio entre speak() e o início efetivo do áudio no iOS 15.8.8

export class VoiceNavigator {
  constructor() {
    this.synth = window.speechSynthesis;
    this.voice = null;
    this.spokenFlags = new Map(); // stepIndex -> { prep: boolean, exec: boolean }
    this.lastRecalcAlertTime = 0;

    this._initVoice();
    if (this.synth && this.synth.onvoiceschanged !== undefined) {
      this.synth.onvoiceschanged = () => this._initVoice();
    }
  }

  _initVoice() {
    if (!this.synth) return;
    const voices = this.synth.getVoices();
    // Prioriza voz pt-PT (ex: Joana no iOS) ou fallback para qualquer português
    this.voice =
      voices.find(v => v.lang === 'pt-PT') ||
      voices.find(v => v.lang.startsWith('pt')) ||
      null;
  }

  reset() {
    this.spokenFlags.clear();
    if (this.synth) {
      this.synth.cancel();
    }
  }

  /**
   * Calcula os limiares dinâmicos de distância (em metros) com base na velocidade atual.
   */
  getDynamicThresholds(speedMs) {
    // Velocidade mínima de referência de 4 m/s (~14.4 km/h) para evitar divisão por zero em arranque
    const effectiveSpeed = Math.max(4, speedMs);

    // Aviso de preparação: 12s de antecedência + latência TTS, limitado entre 80m e 250m
    const prepDist = Math.min(
      250,
      Math.max(80, effectiveSpeed * (12 + IOS_TTS_LATENCY_SEC))
    );

    // Aviso de execução ("Vire agora"): 3.5s de antecedência + latência TTS, limitado entre 25m e 65m
    const execDist = Math.min(
      65,
      Math.max(25, effectiveSpeed * (3.5 + IOS_TTS_LATENCY_SEC))
    );

    return { prepDist, execDist };
  }

  /**
   * Avalia o estado de navegação e decide se deve emitir aviso de preparação ou execução.
   */
  evaluate(navState, getLiveStateCallback) {
    if (!this.synth) return;

    // 1. Tratamento de saída de rota (apenas em movimento >= 5 km/h)
    if (navState.isOffRoute) {
      const now = Date.now();
      if (now - this.lastRecalcAlertTime > 8000) {
        this.lastRecalcAlertTime = now;
        this.speakUrgent('A recalcular percurso.');
      }
      return;
    }

    const { currentStepIndex, activeStep, distanceToManeuver, speedMs } = navState;
    if (!activeStep) return;

    if (!this.spokenFlags.has(currentStepIndex)) {
      this.spokenFlags.set(currentStepIndex, { prep: false, exec: false });
    }

    const flags = this.spokenFlags.get(currentStepIndex);
    const { prepDist, execDist } = this.getDynamicThresholds(speedMs);

    // 2. Gatilho de Execução (Prioridade Máxima)
    if (!flags.exec && distanceToManeuver <= execDist && distanceToManeuver > 5) {
      flags.exec = true;
      flags.prep = true; // Se saltou direto para execução, anula preparação tardia

      const text = `${activeStep.instruction}`;
      this.enqueueManeuverSpeech(text, currentStepIndex, getLiveStateCallback, true);
      return;
    }

    // 3. Gatilho de Preparação
    if (!flags.prep && distanceToManeuver <= prepDist && distanceToManeuver > execDist + 15) {
      flags.prep = true;

      const roundedDist = Math.round(distanceToManeuver / 10) * 10;
      const text = `A ${roundedDist} metros, ${activeStep.instruction.toLowerCase()}`;
      this.enqueueManeuverSpeech(text, currentStepIndex, getLiveStateCallback, false);
    }
  }

  /**
   * Emite a instrução apenas se a manobra ainda não tiver sido ultrapassada no momento da fala.
   */
  enqueueManeuverSpeech(text, targetStepIndex, getLiveStateCallback, isUrgent) {
    // Validação síncrona imediata antes de enviar para a fila
    const liveState = getLiveStateCallback();
    if (
      liveState.currentStepIndex > targetStepIndex ||
      liveState.distanceToManeuver < 5
    ) {
      return; // Descarta silenciosamente instrução já expirada
    }

    if (isUrgent && this.synth.speaking) {
      // Interrompe avisos longos anteriores para não atrasar a ordem de viragem imediata
      this.synth.cancel();
    }

    const utterance = new SpeechSynthesisUtterance(text);
    if (this.voice) utterance.voice = this.voice;
    utterance.lang = 'pt-PT';
    utterance.rate = 1.08; // Ligeiramente mais ágil para condução urbana

    // Dupla verificação no evento onstart (caso o iOS tenha demorado a acordar o sintetizador)
    utterance.onstart = () => {
      const stateAtStart = getLiveStateCallback();
      if (
        stateAtStart.currentStepIndex > targetStepIndex ||
        stateAtStart.distanceToManeuver < 5
      ) {
        this.synth.cancel();
      }
    };

    this.synth.speak(utterance);
  }

  speakUrgent(text) {
    if (!this.synth) return;
    this.synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    if (this.voice) utterance.voice = this.voice;
    utterance.lang = 'pt-PT';
    utterance.rate = 1.05;
    this.synth.speak(utterance);
  }
}
