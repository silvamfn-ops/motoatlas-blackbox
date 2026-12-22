# MotoAtlas — Motor de Map-Matching, Estabilização GPS e Filtragem de Radares

Módulos JavaScript puros (ES6, compatíveis com Safari iOS 12/15+ sem dependências externas) para projeção geodésica na rota ativa, filtragem anti-drift de GPS e deteção de radares sem falsos positivos.

## Módulos Incluídos

1. **`src/MotoGeoUtils.js`**
   - Cálculo de distância Haversine, azimute geodésico (`computeBearing`) e diferença angular mínima (`angularDifference`).
   - Projeção ortogonal ponto-segmento e *Route-Snapping* sobre polilinhas pré-indexadas (`snapToPolyline`).

2. **`src/MotoRadarAndMapMatcher.js`**
   - **Filtragem Estrita por Projeção (< 18m):** Projeta os radares sobre a polilinha da rota ativa, eliminando radares de vias paralelas (ex: A5 vs EN117 ou vias locais junto à IC19).
   - **Validação de Sentido (< 45°):** Compara o azimute do segmento da rota com a direção de fiscalização do radar e o `heading` do motociclo.
   - **Deduplicação e Fusão (< 80m):** Gera IDs determinísticos e funde nós próximos de velocidade média e radar fixo num único alerta prioritário, com *cooldown* mínimo de 20 segundos.
   - **Antecedência Dinâmica:** Calcula o raio de aviso com base na velocidade (`max(400m, v * 18s)`) e filtra limites de velocidade incoerentes com o tipo de via.
   - **Anti-Drift GPS:** Suavização exponencial ponderada pela `accuracy` e congelamento de coordenadas/`heading` abaixo de `7 km/h` ou com imprecisão `> 25m`.

## Integração Rápida

```html
<script src="src/MotoGeoUtils.js"></script>
<script src="src/MotoRadarAndMapMatcher.js"></script>
<script>
  const radarEngine = new MotoRadarAndMapMatcher((texto) => {
    const utter = new SpeechSynthesisUtterance(texto);
    utter.lang = 'pt-PT';
    window.speechSynthesis.speak(utter);
  });

  // Ao carregar ou recalcular uma rota:
  radarEngine.loadRouteAndRadars(routePoints, radarsList);

  // A cada atualização GPS:
  const matchedState = radarEngine.updateGpsTelemetry({
    lat: pos.coords.latitude,
    lng: pos.coords.longitude,
    speedKmh: (pos.coords.speed || 0) * 3.6,
    rawHeading: pos.coords.heading,
    accuracy: pos.coords.accuracy
  });
</script>
```
