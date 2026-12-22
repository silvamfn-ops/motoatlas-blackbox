/**
 * MotoAtlas - Motor de Geração e Disparo de Indicações Verbais (TTS)
 * Focado em baixa carga cognitiva para motociclos, anti-loop e fonética PT-PT.
 */

class MotoTTSNavigationEngine {
  constructor(ttsSpeakCallback) {
    // Função externa que invoca window.speechSynthesis ou TTS nativo
    this.speak = ttsSpeakCallback || ((text) => console.log('[TTS]:', text));

    // Ordem hierárquica dos patamares (do mais distante para o mais próximo)
    this.TIERS = {
      FAR: { id: 'FAR', rank: 1, maxDist: 550, minDist: 380 },
      MID: { id: 'MID', rank: 2, maxDist: 230, minDist: 140 },
      NEAR: { id: 'NEAR', rank: 3, maxDist: 65, minDist: 20 },
      NOW: { id: 'NOW', rank: 4, maxDist: 19, minDist: 0 }
    };

    // Prefixos para concordância gramatical em PT-PT
    this.MASCULINE_PREFIXES = [
      'largo', 'viaduto', 'túnel', 'tunel', 'campo', 'rossio', 
      'cais', 'bairro', 'parque', 'eixo', 'passeio', 'beco'
    ];
    this.FEMININE_PREFIXES = [
      'rua', 'avenida', 'av.', 'alameda', 'estrada', 'travessa', 
      'calçada', 'calcada', 'praça', 'praca', 'praceta', 'rotunda', 
      'ponte', 'autoestrada', 'ic', 'en', 'a'
    ];

    this.resetRouteState();
  }

  /**
   * Reinicia o estado sempre que uma nova rota é calculada ou iniciada.
   */
  resetRouteState() {
    this.routeStartTime = Date.now();
    // Mapa: maneuverIndex -> highestRankAnnounced (0 = nenhum, 1 = FAR, 2 = MID, 3 = NEAR, 4 = NOW)
    this.announcedManeuvers = new Map();
    this.arrivalAnnounced = false;
    this.lastHeading = null;
    this.headingStableCount = 0;
  }

  /**
   * Ponto de entrada principal: chamar a cada tick de telemetria GPS.
   * @param {Object} state - Estado atual da navegação
   */
  onTelemetryTick(state) {
    const {
      speedKmh,
      heading,
      gpsAccuracy,
      distanceToManeuver,
      distanceToDestination,
      currentManeuver,     // { index, type, modifier, exit, streetName, ref, isAmbiguousJunction, distanceToNextManeuver }
      isOffRoute,
      onTriggerReroute     // Callback para disparar recálculo
    } = state;

    // 1. Verificar se o recálculo de rota é válido (Supressão no arranque/parado)
    if (isOffRoute) {
      if (this._canTriggerReroute(speedKmh, heading, gpsAccuracy)) {
        if (typeof onTriggerReroute === 'function') {
          onTriggerReroute();
        }
      }
      return; // Se está fora de rota, não anuncia manobras antigas
    }

    // 2. Verificar chegada ao destino (disparo único)
    if (this._checkArrival(distanceToDestination, speedKmh)) {
      return;
    }

    if (!currentManeuver) return;

    // 3. Filtrar "Segue em frente" redundante
    if (this._shouldSuppressStraightManeuver(currentManeuver)) {
      return;
    }

    // 4. Determinar patamar de distância atual
    const currentTier = this._resolveDistanceTier(distanceToManeuver, speedKmh);
    if (!currentTier) return;

    // 5. Histerese e Anti-Loop por índice de manobra
    const maneuverId = currentManeuver.index;
    const highestRankAlreadySpoken = this.announcedManeuvers.get(maneuverId) || 0;

    // Bloqueia se este patamar ou um mais próximo já foi anunciado para esta manobra
    if (currentTier.rank <= highestRankAlreadySpoken) {
      return;
    }

    // Regista imediatamente o novo patamar antes de falar (evita race conditions)
    this.announcedManeuvers.set(maneuverId, currentTier.rank);

    // 6. Construir frase otimizada em PT-PT e falar
    const hadPriorWarning = highestRankAlreadySpoken > 0;
    const phrase = this._buildConcisePhrase(currentManeuver, currentTier, hadPriorWarning);

    if (phrase) {
      this.speak(phrase);
    }
  }

  /**
   * REGRA 4: Supressão de recálculo falso nos primeiros 15s ou a baixa velocidade.
   */
  _canTriggerReroute(speedKmh, heading, gpsAccuracy) {
    const elapsedSeconds = (Date.now() - this.routeStartTime) / 1000;

    // Ignorar nos primeiros 15 segundos de arranque
    if (elapsedSeconds < 15) {
      return false;
    }

    // Ignorar se estiver quase parado ou com GPS impreciso
    if (speedKmh < 15 || (gpsAccuracy && gpsAccuracy > 25)) {
      return false;
    }

    // Validar estabilidade do heading (evita saltos bruscos de bússola)
    if (this.lastHeading !== null && heading !== null) {
      const delta = Math.abs(((heading - this.lastHeading + 540) % 360) - 180);
      if (delta > 35) {
        this.headingStableCount = 0;
        this.lastHeading = heading;
        return false;
      }
      this.headingStableCount++;
    }
    this.lastHeading = heading;

    // Exige pelo menos 2 leituras consecutivas coerentes em movimento
    return this.headingStableCount >= 2;
  }

  /**
   * REGRA 1 (Chegada): Disparo único ao atingir o destino.
   */
  _checkArrival(distanceToDestination, speedKmh) {
    if (this.arrivalAnnounced) return true;
    if (distanceToDestination === null || distanceToDestination === undefined) return false;

    const isCloseAndSlow = distanceToDestination < 25 && speedKmh < 15;
    const isExactPoint = distanceToDestination < 15;

    if (isCloseAndSlow || isExactPoint) {
      this.arrivalAnnounced = true;
      this.speak('Chegaste ao teu destino.');
      return true;
    }
    return false;
  }

  /**
   * REGRA 2: Supressão de "Segue em frente" redundante.
   */
  _shouldSuppressStraightManeuver(maneuver) {
    const type = (maneuver.type || '').toLowerCase();
    const modifier = (maneuver.modifier || '').toLowerCase();

    const isStraight = 
      type === 'continue' || 
      type === 'new name' || 
      (type === 'turn' && modifier === 'straight');

    if (!isStraight) return false;

    // Exceção A: Existe bifurcação ambígua ou saída crítica
    if (maneuver.isAmbiguousJunction) {
      return false;
    }

    // Exceção B: Confirmação inicial de troço longo (> 2000m até próxima manobra real)
    if (maneuver.distanceToNextManeuver && maneuver.distanceToNextManeuver > 2000) {
      return false;
    }

    // Caso contrário, silencia completamente (mesmo que mude o nome da rua)
    return true;
  }

  /**
   * Determina o patamar de distância adequado.
   * Ajusta ligeiramente o FAR em vias rápidas (> 80 km/h) para dar margem de travagem.
   */
  _resolveDistanceTier(distance, speedKmh) {
    if (distance === null || distance === undefined) return null;

    const farMax = speedKmh > 80 ? 650 : this.TIERS.FAR.maxDist;

    if (distance <= this.TIERS.NOW.maxDist) return this.TIERS.NOW;
    if (distance <= this.TIERS.NEAR.maxDist && distance >= this.TIERS.NEAR.minDist) return this.TIERS.NEAR;
    if (distance <= this.TIERS.MID.maxDist && distance >= this.TIERS.MID.minDist) return this.TIERS.MID;
    if (distance <= farMax && distance >= this.TIERS.FAR.minDist) return this.TIERS.FAR;

    return null;
  }

  /**
   * REGRA 3: Limpeza de tags OSM, preposições PT-PT e frases curtas para moto.
   */
  _buildConcisePhrase(maneuver, tier, hadPriorWarning) {
    const actionText = this._formatAction(maneuver, tier, hadPriorWarning);
    if (!actionText) return null;

    // No patamar NEAR/NOW (a 40m ou em cima), omite o nome da rua se já houve aviso prévio
    // para manter a frase ultracurta durante a abordagem à curva/rotunda.
    if ((tier.id === 'NEAR' || tier.id === 'NOW') && hadPriorWarning) {
      return actionText;
    }

    const destinationRoad = this._formatRoadTarget(maneuver.ref, maneuver.streetName);
    const distancePrefix = this._formatDistancePrefix(tier);

    if (destinationRoad) {
      return `${distancePrefix}${actionText} ${destinationRoad}.`.replace(/^\w/, c => c.toUpperCase());
    }

    return `${distancePrefix}${actionText}.`.replace(/^\w/, c => c.toUpperCase());
  }

  _formatDistancePrefix(tier) {
    switch (tier.id) {
      case 'FAR': return 'A 500 metros, ';
      case 'MID': return 'A 200 metros, ';
      case 'NEAR': return 'A 40 metros, ';
      case 'NOW': return '';
      default: return '';
    }
  }

  _formatAction(maneuver, tier, hadPriorWarning) {
    const type = (maneuver.type || '').toLowerCase();
    const mod = (maneuver.modifier || '').toLowerCase();

    // Rotundas
    if (type === 'roundabout' || type === 'rotary') {
      const exitOrdinal = this._getOrdinalPT(maneuver.exit);
      if ((tier.id === 'NEAR' || tier.id === 'NOW') && hadPriorWarning) {
        return `Na rotunda, ${exitOrdinal} saída.`;
      }
      return `na rotunda, sai na ${exitOrdinal} saída`;
    }

    // Saídas de autoestrada / vias rápidas
    if (type === 'off ramp' || type === 'exit') {
      if (mod.includes('left')) return 'sai à esquerda';
      return 'sai à direita';
    }

    // Bifurcações
    if (type === 'fork') {
      if (mod.includes('left')) return 'mantém-te à esquerda';
      return 'mantém-te à direita';
    }

    // Curvas e mudanças de direção
    if (mod.includes('sharp left')) return 'vira acentuadamente à esquerda';
    if (mod.includes('sharp right')) return 'vira acentuadamente à direita';
    if (mod.includes('slight left')) return 'vira ligeiramente à esquerda';
    if (mod.includes('slight right')) return 'vira ligeiramente à direita';
    if (mod.includes('left')) return 'vira à esquerda';
    if (mod.includes('right')) return 'vira à direita';
    if (mod.includes('uturn')) return 'inverte a marcha';

    return 'segue em frente';
  }

  /**
   * Normaliza o nome/código da via e aplica "para o" / "para a" corretamente.
   */
  _formatRoadTarget(rawRef, rawStreetName) {
    let cleanTarget = '';

    // 1. Priorizar referência de estrada (ex: "IC 19; A 37" -> "IC 19")
    if (rawRef && typeof rawRef === 'string' && rawRef.trim() !== '') {
      cleanTarget = rawRef.split(';')[0].trim();
    } else if (rawStreetName && typeof rawStreetName === 'string') {
      cleanTarget = rawStreetName.trim();
    }

    if (!cleanTarget || cleanTarget.toLowerCase() === 'via sem nome') {
      return '';
    }

    // 2. Detetar género gramatical pelo primeiro termo
    const firstWord = cleanTarget.split(/[\s\-0-9]+/)[0].toLowerCase();

    if (this.MASCULINE_PREFIXES.includes(firstWord)) {
      return `para o ${cleanTarget}`;
    }

    if (this.FEMININE_PREFIXES.includes(firstWord)) {
      return `para a ${cleanTarget}`;
    }

    // Fallback neutro caso seja um nome próprio sem tipo de via (ex: "Chiado", "Belém")
    return `em direção a ${cleanTarget}`;
  }

  _getOrdinalPT(exitNumber) {
    const map = {
      1: 'primeira',
      2: 'segunda',
      3: 'terceira',
      4: 'quarta',
      5: 'quinta',
      6: 'sexta'
    };
    return map[exitNumber] || `${exitNumber}ª`;
  }
}

// Compatibilidade tanto para <script> direto (browser / iOS 15) como para ES Modules / CommonJS
if (typeof window !== 'undefined') {
  window.MotoTTSNavigationEngine = MotoTTSNavigationEngine;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = MotoTTSNavigationEngine;
}
