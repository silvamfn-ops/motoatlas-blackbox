# MotoAtlas 3 — Remoção do Alerta de Orientação & Importação de Rotas GPX

## 1. Remoção do Alerta de Orientação Horizontal/Vertical
No ficheiro principal da vista de mapa/cockpit (ex.: `src/App.tsx` ou `src/components/navigation/CockpitMapView.tsx`), remove o bloco de estado e banner correspondente ao aviso:
> *"Última sessão em Horizontal — roda o iPhone ou desbloqueia a rotação."* (`USAR VERTICAL`)

Como o `WazeDestinationBottomSheet.tsx` já adapta automaticamente o layout entre modo retrato (`portrait`) e paisagem (`landscape:`) via CSS nativo, a app não precisa de bloquear nem alertar o utilizador sobre a última orientação usada.

## 2. Botão "Importar GPX" entre "Favoritos" e "Combustível"
- **`src/components/navigation/WazeDestinationBottomSheet.tsx`**
  - Atualizada a grelha de ações rápidas para 5 colunas: **Favoritos** | **Importar GPX** | **Combustível** | **Parques** | **Oficinas**.
  - Compatível com Safari iOS 15.8.8 (abre diretamente o seletor de ficheiros do iPhone — iCloud Drive / Ficheiros — filtrando `.gpx`).
  - Abre imediatamente a pré-visualização da rota GPX no mapa e permite clicar em **INICIAR NAVEGAÇÃO →**.

- **`src/services/gpxImportService.ts`**
  - Faz o *parse* XML de ficheiros `.gpx` exportados do **Google My Maps**, **Kurviger**, **Calimoto**, **BaseCamp** ou **Wikiloc** (`<trkpt>`, `<rtept>` e `<wpt>`).
  - Simplifica polilinhas densas mantendo a precisão das curvas e sintetiza automaticamente os passos de manobra *turn-by-turn* para o HUD e voz PT-PT, mesmo 100% offline.
