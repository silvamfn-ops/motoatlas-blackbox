# MotoAtlas 3 — Especificação Técnica e Prompt Mestre de Desenvolvimento  
  
\#\# 1. Visão Geral e Ecossistema  
O \*\*MotoAtlas 3\*\* é uma Progressive Web App (PWA) de navegação turn-by-turn, condução livre (\*Free-Ride\*) e \*\*caixa negra telemétrica\*\* dedicada ao motociclismo, concebida para operar em conjunto com a aplicação \*\*MotoAtlas Replay\*\* (visualizador e analisador forense de viagens).  
  
\#\#\# Premissas Inegociáveis (Regras de Ouro)  
1\. \*\*Compatibilidade Estrita com iOS 15.8.8 (Safari/WebKit):\*\* Todo o código, APIs Web, manipulação de áudio, sensores e armazenamento têm de funcionar de forma nativa e estável no Safari do iOS 15.8.8 (sem depender de APIs exclusivas de versões posteriores sem \*fallback\*).  
2\. \*\*Arquitetura Local-First (Sem Bases de Dados Externas):\*\* Não utilizar Supabase, Firebase ou servidores proprietários de base de dados. Toda a aprendizagem de hábitos, cache de mapas e gravação de caixa negra ocorrem localmente no dispositivo (\`IndexedDB\` / \`localStorage\`).  
3\. \*\*Sincronização Exclusiva via Google Drive:\*\* A nuvem serve unicamente como ponte de ficheiros entre o \*\*MotoAtlas 3\*\* e o \*\*MotoAtlas Replay\*\*, através de uma pasta dedicada no Google Drive do utilizador.  
4\. \*\*Modularização Estrita:\*\* Não concentrar lógica nova no \`App.tsx\`. Cada domínio funcional (navegação, áudio, caixa negra, aprendizagem, sincronização) deve residir no seu próprio serviço/hook tipado em TypeScript.  
5\. \*\*UX de Motociclismo:\*\* Alto contraste, tipografia legível em movimento rápido, alvos táteis grandes operáveis com luvas e mínima distração visual.  
  
\---  
  
\#\# 2. Correções Arquiteturais Obrigatórias (Lições da v2.8.6)  
  
\#\#\# 2.1. Motor de Navegação e Setas Dinâmicas (\`src/services/navigationEngine.ts\`)  
\* \*\*Problema resolvido:\*\* Congelamento das setas indicadoras de direção logo após o início da rota.  
\* \*\*Arquitetura obrigatória:\*\*  
 \* Calcular o progresso da rota através de \*\*projeção ortogonal contínua\*\* da posição GPS atual sobre os segmentos da polilinha ativa (map-matching leve), e não apenas por distância euclidiana ao ponto da manobra.  
 \* Utilizar um raio de captura dinâmico ajustado à velocidade atual ($R = \\max(25\\text{m}, v \\times 1.8\\text{s})$) e ao rumo (\*heading\*) para avançar automaticamente o índice do passo (\*step\*).  
 \* Desacoplar o ciclo de atualização do GPS (1 Hz) dos re-renders pesados da interface principal.  
  
\#\#\# 2.2. Copiloto de Voz Estilo Waze (\`src/services/intercomAudioService.ts\`)  
\* \*\*Problema resolvido:\*\* Sobreposição de mensagens, atrasos por arrasto da interface e frases robóticas/extensas.  
\* \*\*Arquitetura obrigatória:\*\*  
 \* \*\*Fila com Prioridade e Expiração (TTL):\*\* Cada instrução entra na fila com uma distância/tempo limite (\`validUntilDistance\`). Se a manobra já foi ultrapassada ou está demasiado próxima quando o canal de áudio liberta, a mensagem antiga é descartada imediatamente.  
 \* \*\*Níveis de Prioridade:\*\* \`CRITICAL\` (radares, pontos negros, perigo imediato) \> \`MANEUVER\` (viragens iminentes) \> \`INFO\` (recalculo, avisos gerais).  
 \* \*\*Pré-aquecimento Bluetooth (Intercomunicadores):\*\* Inserir um ligeiro \*buffer\* silencioso ou pausa inicial (\~300–500 ms) antes da síntese TTS (\`window.speechSynthesis\`) e manter um \*cooldown\* mínimo de 1.5s entre frases para evitar cortes no início das palavras nos capacetes.  
 \* \*\*Dicionário Natural (Estilo Waze + IA):\*\* Traduzir instruções brutas de routing em comandos curtos, humanos e acionáveis em Português de Portugal (ex.: \*"Em 300 metros, na rotunda, sai na segunda saída"\*, \*"Atenção, radar fixo a 400 metros"\*).  
  
\#\#\# 2.3. ETA Inteligente e Aprendizagem Local (\`src/services/habitLearningService.ts\`)  
\* \*\*Problema resolvido:\*\* Hora prevista de chegada (ETA) desajustada da realidade de uma mota e do perfil \*Urban Rider\*.  
\* \*\*Arquitetura obrigatória:\*\*  
 \* \*\*Fatores de Perfil:\*\* Aplicar multiplicadores realistas de velocidade média por tipo de via e perfil ativo (ex.: \*Urban Rider\* contempla agilidade em tráfego urbano/suburbano).  
 \* \*\*Memória de Corredores (Aprendizagem Local):\*\* Indexar viagens concluídas em \`IndexedDB\` por grelha geográfica de origem/destino (\~500m) + dia da semana (útil vs fim de semana) + faixa horária. Quando o utilizador inicia um trajeto conhecido, o sistema pondera o tempo teórico com a mediana das durações reais registadas anteriormente nesse corredor.  
  
\#\#\# 2.4. Sincronização Blindada com o Google Drive (\`src/services/soloDriveAutoSync.ts\`)  
\* \*\*Problema resolvido:\*\* Logs apagados localmente antes de confirmação real de chegada ao Google Drive.  
\* \*\*Arquitetura obrigatória (Máquina de Estados Transacional):\*\*  
 1. \`RECORDING\`: Gravação ativa em \`IndexedDB\` a cada segundo (resistente a fecho acidental do browser).  
 2. \`READY\_TO\_SYNC\`: Viagem terminada; ficheiro empacotado localmente.  
 3. \`UPLOADING\`: Validação prévia do token OAuth (com renovação silenciosa se expirado) e envio \*multipart\* para a pasta \`MotoAtlas\_Logs\` no Google Drive.  
 4. \`VERIFIED\`: O registo local \*\*só\*\* pode ser marcado como sincronizado (e elegível para limpeza após retenção de segurança de 7 dias) depois de a API do Google Drive devolver \`HTTP 200\` com um \`file.id\` válido e tamanho \> 0 bytes.  
  
\---  
  
\#\# 3. Especificação da "Caixa Negra" (Contrato de Dados com o MotoAtlas Replay)  
  
Cada viagem gera um ficheiro estruturado (\`.json\` + \`.gpx\` opcional) destinado a ser lido pelo \*\*MotoAtlas Replay\*\*.  
  
\#\#\# Schema JSON da Caixa Negra (\`MotoAtlasBlackBoxLog v3.0\`)  
  
\`\`\`json  
{  
 "schemaVersion": "3.0.0",  
 "appVersion": "3.0.0",  
 "rideId": "uuid-v4",  
 "riderProfile": "URBAN\_RIDER",  
 "routeMode": "FAST",  
 "bike": {  
 "brand": "Yamaha",  
 "model": "MT-07"  
 },  
 "summary": {  
 "startTime": "2026-12-16T13:50:00.000Z",  
 "endTime": "2026-12-16T14:20:00.000Z",  
 "durationSeconds": 1800,  
 "distanceMeters": 24500,  
 "avgSpeedKmh": 49.0,  
 "maxSpeedKmh": 108.4,  
 "maxLeanLeftDeg": 34.2,  
 "maxLeanRightDeg": 36.8,  
 "initialEtaSeconds": 1920,  
 "etaAccuracyDeltaSeconds": -120  
 },  
 "environmentSnapshots": \[  
 {  
 "timestamp": "2026-12-16T13:50:05.000Z",  
 "weather": {  
 "tempC": 16.5,  
 "windKmh": 14.0,  
 "windGustKmh": 22.0,  
 "precipitationMm": 0.0,  
 "conditionCode": "PARTLY\_CLOUDY"  
 },  
 "traffic": {  
 "congestionLevel": 1,  
 "flowSpeedKmh": 55,  
 "freeFlowSpeedKmh": 65  
 }  
 }  
 \],  
 "appAlerts": \[  
 {  
 "timestamp": "2026-12-16T14:02:18.000Z",  
 "type": "RADAR\_FIXED",  
 "severity": "CRITICAL",  
 "lat": 38.765432,  
 "lon": -9.345678,  
 "speedAtAlertKmh": 78.2,  
 "speedLimitKmh": 80,  
 "spokenText": "Atenção, radar fixo a 400 metros."  
 }  
 \],  
 "telemetryTrack": \[  
 {  
 "t": 0,  
 "lat": 38.781234,  
 "lon": -9.338912,  
 "alt": 142.5,  
 "speedKmh": 0.0,  
 "heading": 185.0,  
 "leanAngleDeg": 0.0,  
 "accelLongG": 0.0,  
 "accelLatG": 0.0,  
 "roadName": "IC19",  
 "speedLimitKmh": 80,  
 "trafficLevel": 1  
 }  
 \]  
}  
\`\`\`  
  
\#\#\# Notas Técnicas sobre a Recolha de Dados  
\* \*\*Frequência:\*\* \`telemetryTrack\` é amostrado a \*\*1 Hz\*\* (1 ponto por segundo) com índices relativos (\`t\` em segundos desde \`startTime\`) para manter o tamanho do ficheiro compacto mesmo em viagens longas.  
\* \*\*Meteorologia e Trânsito:\*\* Amostrados a cada 10–15 minutos (ou mudança significativa de zona) no array \`environmentSnapshots\` e referenciados por estado nos pontos da pista para poupar bateria e dados móveis.  
\* \*\*Registo de Avisos (\`appAlerts\`):\*\* Todos os alertas visuais ou sonoros (radares, pontos negros, excesso de velocidade, recálculos) ficam carimbados com coordenadas, velocidade no momento do aviso e texto falado, permitindo ao \*\*MotoAtlas Replay\*\* reconstruir exatamente o que o condutor viu e ouviu.  
  
\---  
  
\#\# 4. Como Usar Este Documento em Futuros Prompts  
Sempre que iniciares uma tarefa de código para o \*\*MotoAtlas 3\*\*, anexa este ficheiro e indica:  
1\. Qual o módulo/etapa a implementar (ex.: \*"Implementar o novo \`soloDriveAutoSync.ts\` seguindo a Secção 2.4 e o schema da Secção 3"\*).  
2\. Que se deve manter a compatibilidade total com \*\*iOS 15.8.8\*\* e mapas offline existentes.
