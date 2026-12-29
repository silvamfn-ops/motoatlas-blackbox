# MotoAtlas Blackbox v3.0.0

Navegação GPS turn-by-turn, copiloto de voz PT-PT e caixa negra telemétrica Local-First para motociclismo.

## Arquitetura do Projeto
- **`src/App.tsx` & `src/screens/`**: Fluxo principal (`SplashScreen`, `TacticalMapHUD`, `SettingsScreen`).
- **`src/components/`**: Interface modular dividida por domínio (`cockpit/`, `hud/`, `map/`, `navigation/`, `settings/`, `brands/`).
- **`src/services/`**: Motor de navegação, roteamento, radar/segurança tática, áudio intercomunicador, mapas vetoriais offline (PMTiles) e sincronização blindada com Google Drive (`soloDriveAutoSync.ts`).
- **`src/db/` & `src/types/`**: Persistência local em IndexedDB e contratos TypeScript estritos.
- **`public/`**: Manifesto PWA, Service Worker (`sw.js`), ícones e emblemas.

## Como executar localmente
```bash
npm install
npm run dev
```

## Build de produção (GitHub Pages)
```bash
npm run build
```
