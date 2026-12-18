export type PrioridadeVoz = 'critica' | 'alta' | 'normal' | 'baixa';

export interface MensagemVoz {
  id: string;
  texto: string;
  prioridade: PrioridadeVoz;
  chaveDeduplicacao?: string;
  criadoEmMs: number;
}

const PESO_PRIORIDADE: Record<PrioridadeVoz, number> = {
  critica: 4,
  alta: 3,
  normal: 2,
  baixa: 1,
};

class VoiceCopilotService {
  private fila: MensagemVoz[] = [];
  private aFalar = false;
  private prioridadeAtual: PrioridadeVoz | null = null;
  private vozAtiva = true;
  private velocidadeFala = 1.05;
  private desbloqueadoIOS = false;
  private ultimaViaAnunciada = '';
  private historicoChaves = new Map<string, number>();
  private watchdogTimer: number | null = null;
  private vozSelecionada: SpeechSynthesisVoice | null = null;

  constructor() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.carregarVozPortuguesa();
      window.speechSynthesis.onvoiceschanged = () => {
        this.carregarVozPortuguesa();
      };
    }
  }

  private carregarVozPortuguesa(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const vozes = window.speechSynthesis.getVoices();
    if (!vozes || vozes.length === 0) return;

    const ptPT =
      vozes.find((v) => v.lang.toLowerCase() === 'pt-pt' && v.localService) ||
      vozes.find((v) => v.lang.toLowerCase() === 'pt-pt') ||
      vozes.find((v) => v.lang.toLowerCase().startsWith('pt'));

    if (ptPT) {
      this.vozSelecionada = ptPT;
    }
  }

  public configurar(opcoes: { vozAtiva?: boolean; velocidadeFala?: number }): void {
    if (typeof opcoes.vozAtiva === 'boolean') {
      this.vozAtiva = opcoes.vozAtiva;
      if (!this.vozAtiva) {
        this.silenciarTudo();
      }
    }
    if (typeof opcoes.velocidadeFala === 'number' && Number.isFinite(opcoes.velocidadeFala)) {
      this.velocidadeFala = Math.min(1.4, Math.max(0.8, opcoes.velocidadeFala));
    }
  }

  public desbloquearAudioNoToque(): void {
    if (this.desbloqueadoIOS) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const utter = new SpeechSynthesisUtterance('');
      utter.volume = 0;
      utter.lang = 'pt-PT';
      window.speechSynthesis.speak(utter);
      this.desbloqueadoIOS = true;
      this.carregarVozPortuguesa();
    } catch {
      // ignora
    }
  }

  public resetarContextoRota(): void {
    this.ultimaViaAnunciada = '';
    this.historicoChaves.clear();
  }

  public silenciarTudo(): void {
    this.fila = [];
    this.aFalar = false;
    this.prioridadeAtual = null;
    if (this.watchdogTimer !== null) {
      window.clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignora
      }
    }
  }

  public falar(
    texto: string,
    prioridade: PrioridadeVoz = 'normal',
    opcoes?: {
      chaveDeduplicacao?: string;
      cooldownMs?: number;
    }
  ): void {
    if (!this.vozAtiva) return;
    const textoLimpo = texto.trim();
    if (!textoLimpo) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const agora = Date.now();
    const cooldown = opcoes?.cooldownMs ?? 25_000;

    if (opcoes?.chaveDeduplicacao) {
      const ultimoTs = this.historicoChaves.get(opcoes.chaveDeduplicacao);
      if (ultimoTs && agora - ultimoTs < cooldown) {
        return;
      }
      this.historicoChaves.set(opcoes.chaveDeduplicacao, agora);
    }

    if (
      this.aFalar &&
      this.prioridadeAtual &&
      PESO_PRIORIDADE[prioridade] >= PESO_PRIORIDADE['alta'] &&
      PESO_PRIORIDADE[prioridade] > PESO_PRIORIDADE[this.prioridadeAtual]
    ) {
      this.fila = this.fila.filter(
        (m) => PESO_PRIORIDADE[m.prioridade] >= PESO_PRIORIDADE['alta']
      );
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignora
      }
      this.aFalar = false;
      this.prioridadeAtual = null;
    }

    if (this.fila.length >= 3) {
      this.fila.sort((a, b) => PESO_PRIORIDADE[b.prioridade] - PESO_PRIORIDADE[a.prioridade]);
      this.fila.pop();
    }

    this.fila.push({
      id: `${agora}_${Math.random().toString(36).slice(2, 6)}`,
      texto: textoLimpo,
      prioridade,
      chaveDeduplicacao: opcoes?.chaveDeduplicacao,
      criadoEmMs: agora,
    });

    this.fila.sort((a, b) => PESO_PRIORIDADE[b.prioridade] - PESO_PRIORIDADE[a.prioridade]);
    this.processarFila();
  }

  private processarFila(): void {
    if (this.aFalar || this.fila.length === 0) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const proxima = this.fila.shift();
    if (!proxima) return;

    if (
      PESO_PRIORIDADE[proxima.prioridade] <= PESO_PRIORIDADE['normal'] &&
      Date.now() - proxima.criadoEmMs > 12_000
    ) {
      this.processarFila();
      return;
    }

    this.aFalar = true;
    this.prioridadeAtual = proxima.prioridade;

    const utter = new SpeechSynthesisUtterance(proxima.texto);
    utter.lang = 'pt-PT';
    if (this.vozSelecionada) {
      utter.voice = this.vozSelecionada;
    }
    utter.rate = this.velocidadeFala;
    utter.pitch = 1.0;
    utter.volume = 1.0;

    const concluirFala = () => {
      if (this.watchdogTimer !== null) {
        window.clearTimeout(this.watchdogTimer);
        this.watchdogTimer = null;
      }
      this.aFalar = false;
      this.prioridadeAtual = null;
      window.setTimeout(() => this.processarFila(), 180);
    };

    utter.onend = concluirFala;
    utter.onerror = concluirFala;

    const duracaoMaxMs = Math.max(4500, proxima.texto.length * 95);
    this.watchdogTimer = window.setTimeout(() => {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignora
      }
      concluirFala();
    }, duracaoMaxMs);

    try {
      window.speechSynthesis.speak(utter);
    } catch {
      concluirFala();
    }
  }

  public anunciarManobra(params: {
    indicePasso: number;
    faixaDistancia: 'longe' | 'aproximacao' | 'imediata';
    distanciaMetros: number;
    instrucao: string;
    rua: string;
    saidaRotunda?: number;
  }): void {
    const { indicePasso, faixaDistancia, distanciaMetros, instrucao, rua, saidaRotunda } = params;
    const chave = `manobra_${indicePasso}_${faixaDistancia}`;

    const ruaLimpa =
      rua && rua !== 'Via sem nome' && rua.trim().length > 1 ? rua.trim() : '';
    const isNovaVia =
      Boolean(ruaLimpa) &&
      ruaLimpa.toLowerCase() !== this.ultimaViaAnunciada.toLowerCase();

    if (isNovaVia && ruaLimpa) {
      this.ultimaViaAnunciada = ruaLimpa;
    }

    const prefixoDistancia =
      faixaDistancia === 'imediata'
        ? 'Agora, '
        : distanciaMetros >= 1000
        ? `A ${(distanciaMetros / 1000).toFixed(1).replace('.', ',')} quilómetros, `
        : `A ${Math.round(distanciaMetros / 10) * 10} metros, `;

    const acaoBase =
      typeof saidaRotunda === 'number' && saidaRotunda > 0
        ? `na rotunda, saia na ${saidaRotunda}.ª saída`
        : instrucao.charAt(0).toLowerCase() + instrucao.slice(1);

    const sufixoVia =
      isNovaVia && ruaLimpa && faixaDistancia !== 'imediata'
        ? ` para ${ruaLimpa}`
        : '';

    const frase = `${prefixoDistancia}${acaoBase}${sufixoVia}.`;

    this.falar(frase, faixaDistancia === 'imediata' ? 'alta' : 'normal', {
      chaveDeduplicacao: chave,
      cooldownMs: 45_000,
    });
  }

  public anunciarRadar(params: {
    radarId: string;
    tipo: 'fixo' | 'velocidade_media' | 'osm_dinamico' | 'pessoal';
    limiteKmh: number;
    distanciaMetros: number;
    velocidadeAtualKmh: number;
  }): void {
    const { radarId, tipo, limiteKmh, distanciaMetros, velocidadeAtualKmh } = params;
    const acimaLimite = velocidadeAtualKmh > limiteKmh + 3;
    const tipoTexto =
      tipo === 'velocidade_media'
        ? 'Radar de velocidade média'
        : tipo === 'pessoal'
        ? 'Radar pessoal'
        : 'Radar';

    const distTexto =
      distanciaMetros > 120
        ? `a ${Math.round(distanciaMetros / 10) * 10} metros`
        : 'já a seguir';

    const alertaVelocidade = acimaLimite
      ? ` Reduza para ${limiteKmh}.`
      : ` Limite ${limiteKmh}.`;

    this.falar(
      `${tipoTexto} ${distTexto}.${alertaVelocidade}`,
      acimaLimite ? 'critica' : 'alta',
      {
        chaveDeduplicacao: `radar_${radarId}`,
        cooldownMs: 90_000,
      }
    );
  }

  public anunciarPontoNegro(params: {
    pontoNegroId: string;
    riscoMotociclistas: string;
    distanciaMetros: number;
  }): void {
    const { pontoNegroId, riscoMotociclistas, distanciaMetros } = params;
    const distTexto =
      distanciaMetros > 150
        ? `a ${Math.round(distanciaMetros / 50) * 50} metros`
        : 'à frente';

    this.falar(
      `Zona crítica ${distTexto}. ${riscoMotociclistas}.`,
      'alta',
      {
        chaveDeduplicacao: `pn_${pontoNegroId}`,
        cooldownMs: 120_000,
      }
    );
  }

  public anunciarIncidenteTransito(params: {
    incidenteId: string;
    titulo: string;
    distanciaMetros: number;
  }): void {
    const distTexto =
      params.distanciaMetros >= 1000
        ? `a ${(params.distanciaMetros / 1000).toFixed(1).replace('.', ',')} quilómetros`
        : `a ${Math.round(params.distanciaMetros / 50) * 50} metros`;

    this.falar(`Atenção: ${params.titulo} ${distTexto}.`, 'alta', {
      chaveDeduplicacao: `inc_${params.incidenteId}`,
      cooldownMs: 120_000,
    });
  }

  public anunciarExcessoVelocidade(velocidadeAtualKmh: number, limiteKmh: number): void {
    this.falar(
      `Velocidade ${Math.round(velocidadeAtualKmh)}. Limite da via ${limiteKmh}.`,
      'critica',
      {
        chaveDeduplicacao: `excesso_${limiteKmh}`,
        cooldownMs: 35_000,
      }
    );
  }
}

export const voiceCopilot = new VoiceCopilotService();
