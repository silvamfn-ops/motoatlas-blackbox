# MotoAtlas BlackBox v4.0 (iPhone 7 Plus / iOS 15.8.8)

Arquitetura modular, local-first e de baixa latência para navegação de motociclos e telemetria forense (`MotoAtlasBlackBoxLog v3.0`).

## Estrutura Incluída
- `src/types/state.ts` — Contratos de telemetria e estado global.
- `src/store/telemetryBus.ts` & `src/store/rideStore.ts` — Isolamento de frequência (60fps / 4Hz / 1Hz) sem re-renders globais.
- `src/core/audio/IntercomAudioEngine.ts` — Fila única de voz estilo Waze com preempção, TTL, pré-aquecimento Bluetooth (350ms) e watchdog iOS 15.8.8.
- `src/core/navigation/NavigationEngine.ts` — Map-matching ortogonal contínuo e disparo antecipado compensado.
- `src/services/routing/routingService.ts` — Cálculo determinístico de rota (OSRM) e calibração por perfil (`URBAN_RIDER`, `STANDARD`, `TOURING`).
- `src/services/safety/copilotSafetyService.ts` — Copiloto IA de segurança (radares fixos, velocidade média, vias cortadas, trânsito, meteorologia e fadiga).
- `src/services/rideOrchestrator.ts` — Gravação da Caixa Negra a 1 Hz e sincronização com Google Drive.
- `src/services/legacyBridge.ts` — Adaptador para encaixar os módulos validados (`GPSKalmanFilter`, `RouteRadarMatcher`, `radaresPT`, `localDatabase`, `soloDriveAutoSync`, `TacticalMapView`).
- `src/screens/` — `RoutePlanningView.tsx`, `ActiveRideHUD.tsx` e `SettingsScreen.tsx`.
