# MotoAtlas — Smart Route Preview Camera (`routePreviewCamera.js`)

Controlo de câmara para pré-visualização de rotas em ambiente iOS e Android (MapLibre / Mapbox GL):

- **Rotas curtas/médias (<= 35 km):** Enquadra origem e destino via `fitBounds` com *padding* assimétrico (respeitando o painel lateral em modo paisagem) e `minZoom: 11.2`.
- **Rotas longas (> 35 km):** Evita *zoom-out* excessivo e sobrecarga de mosaicos `.pmtiles`, percorrendo suavemente a rota até ao destino a zoom legível e regressando à origem pronta para iniciar.
- **Cancelamento instantâneo:** Interrompe a animação assim que o utilizador toca no mapa ou inicia a navegação.

## Utilização

```javascript
import { previewRouteSmart, cancelRoutePreview } from './src/map/routePreviewCamera.js';

// Ao calcular uma nova rota:
previewRouteSmart(map, routeCoords, routeBounds);

// Ao carregar no botão "Iniciar" ou cancelar a rota:
document.getElementById('btn-start').addEventListener('click', () => {
  cancelRoutePreview();
  // iniciar navegação...
});
```
