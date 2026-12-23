import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { FilteredTelemetry } from '../navigation/GPSKalmanFilter';

export type MapCameraViewMode = 'BIRD_VIEW' | '2D_HEADING_UP' | 'NORTH_UP' | 'OVERVIEW';

export interface CameraLayoutInsets {
  /** Altura de barras de telemetria inferiores (px) para não tapar a seta da mota */
  bottomBarHeightPx?: number;
  /** Altura de barras superiores (px), caso existam */
  topBarHeightPx?: number;
}

export interface CameraControllerOptions {
  birdViewPitch?: number;       // Padrão: 54° (entre 50° e 58°)
  birdViewZoom?: number;        // Padrão: 16.5
  topDownZoom?: number;         // Padrão: 15.5
  bottomAnchorRatio?: number;   // Posição alvo a contar da base (0.25 = 25% da base)
  onFreePanChange?: (isFreePan: boolean) => void;
}

export class NavigationCameraController {
  private map: maplibregl.Map | null = null;
  private viewMode: MapCameraViewMode = 'BIRD_VIEW';
  private isFreePan: boolean = false;
  private lastTelemetry: FilteredTelemetry | null = null;
  private insets: Required<CameraLayoutInsets> = {
    bottomBarHeightPx: 0,
    topBarHeightPx: 0,
  };

  private readonly birdViewPitch: number;
  private readonly birdViewZoom: number;
  private readonly topDownZoom: number;
  private readonly bottomAnchorRatio: number;
  private readonly onFreePanChange?: (isFreePan: boolean) => void;

  // Referências vinculadas para limpeza limpa de event listeners
  private readonly handleResizeBound: () => void;
  private readonly handleUserInteractionStartBound: (e: maplibregl.MapLibreEvent) => void;

  constructor(options: CameraControllerOptions = {}) {
    this.birdViewPitch = options.birdViewPitch ?? 54;
    this.birdViewZoom = options.birdViewZoom ?? 16.5;
    this.topDownZoom = options.topDownZoom ?? 15.5;
    this.bottomAnchorRatio = options.bottomAnchorRatio ?? 0.25;
    this.onFreePanChange = options.onFreePanChange;

    this.handleResizeBound = this.onViewportResize.bind(this);
    this.handleUserInteractionStartBound = this.onUserInteractionStart.bind(this);
  }

  /**
   * Associa o controlador à instância do mapa MapLibre GL e ativa os listeners
   */
  public attachMap(map: maplibregl.Map, initialInsets?: CameraLayoutInsets): void {
    this.detachMap();
    this.map = map;

    if (initialInsets) {
      this.setLayoutInsets(initialInsets, false);
    }

    // Deteta apenas gestos manuais do utilizador (ignora movimentos programáticos)
    this.map.on('dragstart', this.handleUserInteractionStartBound);
    this.map.on('pitchstart', this.handleUserInteractionStartBound);
    this.map.on('rotatestart', this.handleUserInteractionStartBound);

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.handleResizeBound);
      window.addEventListener('orientationchange', this.handleResizeBound);
    }

    // Aplica o enquadramento inicial imediato
    this.applyViewModeTransition(true);
  }

  /**
   * Remove listeners e liberta referências
   */
  public detachMap(): void {
    if (this.map) {
      this.map.off('dragstart', this.handleUserInteractionStartBound);
      this.map.off('pitchstart', this.handleUserInteractionStartBound);
      this.map.off('rotatestart', this.handleUserInteractionStartBound);
      this.map = null;
    }

    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.handleResizeBound);
      window.removeEventListener('orientationchange', this.handleResizeBound);
    }
  }

  /**
   * Atualiza as margens ocupadas por barras de UI (ex.: painel de velocidade inferior)
   */
  public setLayoutInsets(insets: CameraLayoutInsets, animate: boolean = true): void {
    this.insets = {
      bottomBarHeightPx: insets.bottomBarHeightPx ?? this.insets.bottomBarHeightPx,
      topBarHeightPx: insets.topBarHeightPx ?? this.insets.topBarHeightPx,
    };

    if (!this.isFreePan && this.map) {
      this.applyViewModeTransition(!animate);
    }
  }

  /**
   * Alterna entre modos de vista (BIRD_VIEW, 2D_HEADING_UP, NORTH_UP, OVERVIEW)
   */
  public setViewMode(mode: MapCameraViewMode): void {
    this.viewMode = mode;
    // Ao mudar explicitamente o modo de vista, retoma o seguimento da mota
    this.setFreePanState(false);
    this.applyViewModeTransition(false);
  }

  public getViewMode(): MapCameraViewMode {
    return this.viewMode;
  }

  public isUserPanning(): boolean {
    return this.isFreePan;
  }

  /**
   * Chamado pelo botão "Recentrar" quando o utilizador explorou o mapa manualmente
   */
  public recenter(): void {
    this.setFreePanState(false);
    this.applyViewModeTransition(false);
  }

  /**
   * Atualiza a posição e rumo da câmara a cada tick de telemetria GPS (1Hz)
   */
  public updateTelemetry(telemetry: FilteredTelemetry): void {
    this.lastTelemetry = telemetry;

    if (!this.map || this.isFreePan || this.viewMode === 'OVERVIEW') {
      return;
    }

    const padding = this.computeCameraPadding();
    const targetBearing =
      this.viewMode === 'NORTH_UP' ? 0 : telemetry.heading;
    const targetPitch =
      this.viewMode === 'BIRD_VIEW' ? this.birdViewPitch : 0;

    // Transição linear curta (250ms) evita efeito elástico (rubber-banding) a 1Hz
    this.map.easeTo({
      center: [telemetry.position.lng, telemetry.position.lat],
      bearing: targetBearing,
      pitch: targetPitch,
      padding,
      duration: 250,
      easing: (t) => t,
      essential: true,
    });
  }

  /**
   * Calcula o padding nativo do MapLibre para posicionar o ponto focal
   * no terço inferior (~25% da base) em Bird View ou ao centro em 2D/North-Up.
   */
  public computeCameraPadding(): maplibregl.PaddingOptions {
    if (!this.map) {
      return { top: 0, bottom: 0, left: 0, right: 0 };
    }

    const container = this.map.getContainer();
    const viewportHeight = container.clientHeight || window.innerHeight;

    if (this.viewMode === 'BIRD_VIEW') {
      // Área útil livre entre eventual barra superior e barra inferior
      const usableHeight = Math.max(
        200,
        viewportHeight - this.insets.topBarHeightPx - this.insets.bottomBarHeightPx
      );

      // Para que o centro visual fique a ~25% da base útil (75% do topo):
      // O centro do retângulo [top, viewportHeight - bottom] fica em:
      // center_y = top + (viewportHeight - top - bottom) / 2
      // Resolvendo para center_y = viewportHeight - bottomBar - (usableHeight * 0.25):
      const targetBottomOffset = this.insets.bottomBarHeightPx + usableHeight * this.bottomAnchorRatio;
      const computedTopPadding = Math.round(
        Math.max(
          viewportHeight * 0.45,
          viewportHeight - 2 * targetBottomOffset + this.insets.bottomBarHeightPx
        )
      );

      // Limite de segurança para nunca exceder 62% da altura em ecrãs pequenos (iPhone 5s)
      const safeTopPadding = Math.min(computedTopPadding, Math.round(viewportHeight * 0.62));

      return {
        top: safeTopPadding,
        bottom: Math.round(this.insets.bottomBarHeightPx),
        left: 0,
        right: 0,
      };
    }

    // Em 2D_HEADING_UP, NORTH_UP ou OVERVIEW: centro geométrico simétrico
    return {
      top: Math.round(this.insets.topBarHeightPx),
      bottom: Math.round(this.insets.bottomBarHeightPx),
      left: 0,
      right: 0,
    };
  }

  /**
   * Executa a transição suave (500ms) ao alternar modos de vista ou recentrar
   */
  private applyViewModeTransition(immediate: boolean): void {
    if (!this.map) return;

    const padding = this.computeCameraPadding();
    const isBirdView = this.viewMode === 'BIRD_VIEW';
    const targetPitch = isBirdView ? this.birdViewPitch : 0;
    const targetZoom = isBirdView ? this.birdViewZoom : this.topDownZoom;

    const targetCenter: [number, number] = this.lastTelemetry
      ? [this.lastTelemetry.position.lng, this.lastTelemetry.position.lat]
      : [this.map.getCenter().lng, this.map.getCenter().lat];

    const targetBearing =
      this.viewMode === 'NORTH_UP' || this.viewMode === 'OVERVIEW'
        ? 0
        : (this.lastTelemetry?.heading ?? this.map.getBearing());

    if (immediate) {
      this.map.jumpTo({
        center: targetCenter,
        bearing: targetBearing,
        pitch: targetPitch,
        zoom: targetZoom,
        padding,
      });
      return;
    }

    this.map.easeTo({
      center: targetCenter,
      bearing: targetBearing,
      pitch: targetPitch,
      zoom: targetZoom,
      padding,
      duration: 500,
      essential: true,
    });
  }

  private onViewportResize(): void {
    if (!this.map || this.isFreePan) return;
    // Recalcula o padding imediatamente quando o iPhone roda ou altera a barra do Safari
    const padding = this.computeCameraPadding();
    this.map.setPadding(padding);
  }

  private onUserInteractionStart(e: maplibregl.MapLibreEvent): void {
    // originalEvent existe apenas quando a ação partiu de toque/rato do utilizador
    if ('originalEvent' in e && e.originalEvent) {
      this.setFreePanState(true);
    }
  }

  private setFreePanState(value: boolean): void {
    if (this.isFreePan !== value) {
      this.isFreePan = value;
      this.onFreePanChange?.(value);
    }
  }
}

/**
 * Hook React pronto a integrar nos componentes do MotoAtlas Solo
 */
export function useNavigationCamera(
  map: maplibregl.Map | null,
  options?: CameraControllerOptions
) {
  const [viewMode, setViewModeState] = useState<MapCameraViewMode>('BIRD_VIEW');
  const [isFreePan, setIsFreePan] = useState<boolean>(false);

  const controllerRef = useRef<NavigationCameraController | null>(null);

  if (!controllerRef.current) {
    controllerRef.current = new NavigationCameraController({
      ...options,
      onFreePanChange: (freePan) => {
        setIsFreePan(freePan);
        options?.onFreePanChange?.(freePan);
      },
    });
  }

  useEffect(() => {
    const ctrl = controllerRef.current!;
    if (map) {
      ctrl.attachMap(map);
    }
    return () => {
      ctrl.detachMap();
    };
  }, [map]);

  const setViewMode = (mode: MapCameraViewMode) => {
    setViewModeState(mode);
    controllerRef.current?.setViewMode(mode);
  };

  const toggleBirdView = () => {
    const nextMode: MapCameraViewMode = viewMode === 'BIRD_VIEW' ? 'NORTH_UP' : 'BIRD_VIEW';
    setViewMode(nextMode);
  };

  const recenter = () => {
    controllerRef.current?.recenter();
  };

  const updateTelemetry = (telemetry: FilteredTelemetry) => {
    controllerRef.current?.updateTelemetry(telemetry);
  };

  const setLayoutInsets = (insets: CameraLayoutInsets) => {
    controllerRef.current?.setLayoutInsets(insets);
  };

  return {
    viewMode,
    isFreePan,
    setViewMode,
    toggleBirdView,
    recenter,
    updateTelemetry,
    setLayoutInsets,
    controller: controllerRef.current,
  };
}

export default NavigationCameraController;
