# MotoAtlas — Motor de Navegação Verbal (TTS)

Módulo JavaScript puro (ES6, compatível com Safari iOS 12/15+ sem dependências externas) para geração e disparo de indicações verbais otimizadas para condução de motociclos.

## Funcionalidades Implementadas

1. **Histerese e Bloqueio Anti-Loop (`announcedManeuvers`)**
   - Controla os patamares `FAR` (~500m), `MID` (~200m), `NEAR` (~40m) e `NOW` (~0m) por índice único de manobra.
   - Impede repetições em filas de trânsito ou rotundas quando a velocidade cai a `0 km/h`.
   - Disparo único do alerta de chegada ao destino.

2. **Supressão de "Segue em frente" Redundante**
   - Silencia avisos de continuação/mudança de toponímia sem bifurcação crítica, mantendo apenas confirmações de troços longos (> 2 km) ou bifurcações ambíguas.

3. **Normalização Fonética PT-PT**
   - Limpa tags `ref` compostas do OpenStreetMap (ex: `"IC 19; A 37"` $\rightarrow$ `"IC 19"`).
   - Ajusta concordância gramatical (`"para o "` vs `"para a "`).
   - Encurta as instruções a curta distância (`NEAR` / `NOW`) quando já existiu aviso prévio.

4. **Supressão de Recálculo Falso no Arranque**
   - Bloqueia recálculos nos primeiros 15 segundos da rota, abaixo de `15 km/h` ou enquanto o `heading` GPS estabiliza.

## Integração Rápida

```html
<script src="src/MotoTTSNavigationEngine.js"></script>
<script>
  const ttsEngine = new MotoTTSNavigationEngine((texto) => {
    const utter = new SpeechSynthesisUtterance(texto);
    utter.lang = 'pt-PT';
    window.speechSynthesis.speak(utter);
  });

  // Ao iniciar nova rota:
  ttsEngine.resetRouteState();
</script>
```
