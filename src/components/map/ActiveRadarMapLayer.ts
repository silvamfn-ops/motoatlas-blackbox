import maplibregl from 'maplibre-gl';
import { ActiveRadarAlert } from '../navigation/RouteRadarMatcher';

interface TrackedRadarMarker {
  marker: maplibregl.Marker;
  element: HTMLDivElement;
  lastSpeedingState: boolean;
}

export class ActiveRadarMapLayer {
  private map: maplibregl.Map | null = null;
  private activeMarkers: Map<string, TrackedRadarMarker> = new Map();

  /**
   * Associa a instância do mapa MapLibre GL
   */
  public attachMap(map: maplibregl.Map): void {
    if (this.map !== map) {
      this.clearAll();
      this.map = map;
    }
  }

  /**
   * Sincroniza os pontos pulsantes no mapa com o output de routeRadarMatcher.evaluate()
   */
  public syncAlerts(alerts: ActiveRadarAlert[]): void {
    if (!this.map) return;

    const currentAlertIds = new Set<string>();

    for (const alert of alerts) {
      const camId = alert.camera.id;
      currentAlertIds.add(camId);

      const existing = this.activeMarkers.get(camId);

      if (existing) {
        // Atualiza apenas o estado visual de excesso de velocidade sem recriar o DOM
        if (existing.lastSpeedingState !== alert.isSpeeding) {
          existing.element.classList.toggle('is-speeding', alert.isSpeeding);
          existing.lastSpeedingState = alert.isSpeeding;
        }
      } else {
        // Cria novo marcador pulsante nas coordenadas exatas do radar
        const el = this.createMarkerElement(alert.isSpeeding);
        const marker = new maplibregl.Marker({
          element: el,
          anchor: 'center',
        })
          .setLngLat([alert.camera.lng, alert.camera.lat])
          .addTo(this.map);

        this.activeMarkers.set(camId, {
          marker,
          element: el,
          lastSpeedingState: alert.isSpeeding,
        });
      }
    }

    // Remove automaticamente radares já ultrapassados ou fora da janela de alerta
    for (const [camId, tracked] of this.activeMarkers.entries()) {
      if (!currentAlertIds.has(camId)) {
        tracked.marker.remove();
        this.activeMarkers.delete(camId);
      }
    }
  }

  /**
   * Constrói o elemento DOM leve com núcleo laranja + aura pulsante
   */
  private createMarkerElement(isSpeeding: boolean): HTMLDivElement {
    const container = document.createElement('div');
    container.className = `motoatlas-radar-marker${isSpeeding ? ' is-speeding' : ''}`;

    const pulseRing = document.createElement('span');
    pulseRing.className = 'motoatlas-radar-pulse';

    const coreDot = document.createElement('span');
    coreDot.className = 'motoatlas-radar-core';

    container.appendChild(pulseRing);
    container.appendChild(coreDot);

    return container;
  }

  /**
   * Limpa todos os marcadores ativos (ex.: ao terminar ou cancelar rota)
   */
  public clearAll(): void {
    for (const tracked of this.activeMarkers.values()) {
      tracked.marker.remove();
    }
    this.activeMarkers.clear();
  }
}

export const activeRadarMapLayer = new ActiveRadarMapLayer();
export default ActiveRadarMapLayer;
