# Como entender e ajustar o Taverneiro

Este guia acompanha a versão **3.5.0**. Os arquivos JavaScript foram formatados com indentação de dois espaços, blocos separados e comentários em português. Cada módulo começa explicando sua responsabilidade e os cuidados necessários ao editar.

## Escolha primeiro o lugar certo para o ajuste

| O que deseja mudar | Onde ajustar |
| --- | --- |
| Canais, categorias, cargos, ativação de funções, horários e intervalos | Painel do Taverneiro |
| Pontos, limites de XP e canais que pontuam | Painel → XP e Ranking |
| Dificuldade e frequência do quiz | Painel → Desafio do Bardo |
| Lojas, gratuitos, desconto mínimo e quantidade de promoções | Painel → Promoções Steam e Epic |
| Tempo em segundos para apagar mesas vazias | Painel → Mesas temporárias ou `/mesa configurar` |
| Plataformas, cargos e revisão de streamers | Painel → Streamers; decisões também nos botões autorizados do Discord |
| Quais origens entram na auditoria | Exclusivamente no painel → Auditoria |
| Token do bot, segredo OAuth e chaves das plataformas | Campos privados do painel/configurador; nunca no código |
| Texto e opções de um comando | `src/comando/nome-do-comando.js` |
| Mensagens e botões dos cartões de participação | `src/activities-cards.js` |
| Aparência do ranking de XP ou do Bardo | `src/xp-images.js` ou `src/quiz-images.js` |
| Estilo e navegação do painel | `src/panel-ui.js` |
| Rótulos e limites dos campos editáveis | `src/panel-settings.js` |
| Prazos técnicos de backup, encerramento e controle de pedidos | `src/configuracao/operacao.js` |

As opções do painel são gravadas no **SQLite**. `config.json`, `XP_DEFAULTS`, `STREAM_DEFAULTS` e os demais padrões servem à primeira instalação ou a campos novos. Alterá-los não redefine preferências já salvas. Não apague `data` para fazer um padrão valer.

## Caminho de um comando

1. O Discord entrega a interação ao ponto de entrada `src/index.js`.
2. `src/handlers.js` confere servidor, central, ativação e intervalo entre pedidos. Botões fora da central precisam pertencer a um cartão reconhecido.
3. `src/command-registry.js` encontra o módulo em `src/comando`.
4. O arquivo do comando lê as opções e chama o serviço responsável. A descrição exibida no Discord **não substitui** a validação durante a execução.
5. O serviço confere permissões, aplica as regras e grava os dados. Os erros recebem uma resposta privada por `src/command-errors.js`.

Cada comando principal permanece em um arquivo próprio. Subcomandos da mesma função ficam juntos. O registro exige `data`, `execute` e `activity`, com nome igual ao arquivo. Para acrescentar um comando, siga um módulo semelhante, confira o tratamento de ativação e valide os poderes necessários. Não coloque tokens ou consultas diretas ao banco em comandos novos.

## Mapa dos módulos

```text
src/
  index.js                   Inicialização, serviços, conexão e encerramento
  comando/                   Um comando principal por arquivo
  configuracao/
    operacao.js              Parâmetros técnicos com unidades explicadas
    migracoes.js             Inclusão de padrões sem apagar preferências
  seguranca/
    logs.js                  Ocultação de credenciais e URLs nos logs
  handlers.js                Entrada e restrições das interações
  card-text.js               Rótulos de status, temporada e revisão dos textos
  command-*.js               Registro, ativação, sincronização e erros
  panel-*.js                 Interface, autenticação e validação do painel
  runtime.js                 Local dos dados e abertura da instalação
  database.js / vault.js     Persistência e cofre criptografado
  activities-*.js            Participação, cartões e agendamentos
  xp*.js / quiz-*.js         Pontos, perguntas e imagens dos rankings
  steam.js / epic.js         Ofertas, normalização e publicação
  streamer-*.js              Plataformas, solicitações, cartões e cargos
  temp-voice*.js             Mesas temporárias e seus limites
  music.js / community.js    Música, recepção, despedidas e proteção
  playlist-publications.js  Exclusão da playlist e dos cartões vinculados
  audit-*.js                 Seleção e apresentação da auditoria
scripts/                     Instalação, painel, diagnóstico e segundo plano
atalhos/                     Entradas organizadas para uso no Windows
assets/                      Imagens, fontes e banco de perguntas
data/                        Dados privados da instalação: preservar
```

Os caminhos antigos dos módulos e dos atalhos foram mantidos. A organização adicional usa as pastas `configuracao` e `seguranca`, sem mover os comandos ou quebrar os scripts de instalação.

A exclusão de playlists fica em `playlist-publications.js`, chamada pelo comando correspondente. As marcas `exclusaoPendente` e `publicacaoExcluida` são persistidas para impedir que uma tarefa atrasada recrie uma publicação removida. Não limpe essas marcas ou altere manualmente os IDs para resolver uma falha: confira o erro e repita o comando autorizado. A exclusão usa a mesma fila do publicador e valida a identidade completa da mensagem antes de apagá-la.

Os textos compartilhados de apresentação ficam em `card-text.js`. `statusLabel` traduz apenas o rótulo exibido: não altere as chaves persistidas para corrigir acentos ou nomes. `CARD_TEXT_VERSION` entra no controle dos quadros automáticos; incremente-a ao revisar os textos para atualizar a mensagem existente no ciclo normal. A partir da 2.7.0, o marcador final de suporte foi removido. `publication-bindings.js` valida a tabela activity_publications (servidor, registro, playlist, criador, canal, mensagem e bot autor). Não enfraqueça esse vínculo nem use apenas o título. O marcador legado completo só é aceito para migrar uma publicação sem vínculo interno; nunca substitui um vínculo conflitante. Códigos funcionais dos comandos continuam visíveis quando necessários.

## Exemplos de ajustes no código

**Mudar uma mensagem:** encontre o texto no arquivo da função e altere somente a mensagem. Preserve expressões `${...}`, nomes das opções e IDs de botões. Não acrescente menções automáticas sem considerar quem poderá acioná-las.

**Mudar títulos de XP:** edite nome, cor e nível em `XP_ROLES`, no arquivo `src/xp.js`, mantendo os níveis em ordem crescente. Reinicie e use o fluxo `/xp cargos` para conferir os cargos no Discord. Alterar a fórmula `levelFor` muda o nível calculado de quem já possui pontos; não é apenas uma troca de título.

**Adicionar perguntas:** edite `assets/quiz-perguntas.json`, seguindo os campos dos exemplos existentes, com alternativas, resposta correta e dificuldade válida. As dificuldades disponíveis são definidas em `src/quiz-settings.js`. Confirme a resposta antes de publicar.

**Mudar cores do painel:** edite as variáveis CSS no início de `PANEL_STYLE`, em `src/panel-ui.js`. O CSS e os scripts de navegação/formulário estão distribuídos em linhas legíveis. Os templates HTML ficam em `panel-page.js` e `streamer-panel-page.js`; preserve o escape de texto e os identificadores usados pelos formulários.

**Acrescentar uma opção ao painel:** defina um campo em `src/panel-settings.js`, com tipo, padrão e limites. Mantenha a validação no servidor, a revisão de gravação e a persistência no SQLite. Se for uma opção nova para uma função, atualize sua migração sem sobrescrever valores existentes. Não aceite chaves arbitrárias enviadas pelo navegador.

## Proteções que precisam ser preservadas

- `panel-auth.js`: identidade OAuth, `state`, PKCE, validade da sessão e consulta da permissão **Administrador** no servidor configurado. O nome de um cargo e os dados enviados pelo navegador não autorizam acesso.
- `panel-server.js`: endereço local, Host e Origin esperados, proteção CSRF, limites de requisições, fila de alterações e nova conferência de acesso antes de gravar. Publicar esse painel na internet exige um projeto próprio de acesso seguro; trocar `127.0.0.1` por `0.0.0.0` não é uma configuração suportada.
- `vault.js`: criptografia DPAPI do usuário Windows, sem tokens em código ou em respostas do painel. Em outra máquina/usuário, cadastre novamente as credenciais conforme o LEIA-ME.
- `database.js`: consultas parametrizadas, transações, controle de revisão e verificação dos backups. Não edite o SQLite manualmente para alterar preferências. Com o banco aberto, copiar apenas o arquivo principal pode ignorar dados do WAL; use o backup do bot.
- `handlers.js`, `utils.js` e os serviços: servidor correto, origem dos cartões, poderes de quem pede a ação, hierarquia dos cargos e privacidade dos atendimentos/aprovações. Um bot com Administrador pode esconder problemas de configuração; não conceda esse poder para dispensar as verificações.
- `seguranca/logs.js`: ocultação dos segredos conhecidos, autorizações, cookies e URLs. O filtro reduz exposição, mas não torna seguro registrar objetos completos, corpos de requisição, dados privados ou valores de credenciais. Registre apenas o necessário ao diagnóstico.

## Rotina para manter e atualizar

1. Crie um backup verificado. Para substituir código, pare o bot e feche o painel.
2. Faça uma alteração por vez e mantenha uma cópia da versão anterior fora da pasta de execução.
3. Confira sintaxe, permissões e comportamento usando dados fictícios. Nos testes desta manutenção, as fontes externas e as contas foram simuladas; nenhum bot real foi iniciado.
4. Use a mesma formatação. Os parâmetros estão em `.prettierrc.json`; as ferramentas de desenvolvimento não são dependências necessárias à execução.
5. Atualize a versão em `package.json` e na entrada principal de `package-lock.json`, e registre a mudança no início do LEIA-ME.
6. Ao migrar, preserve `data`, `runtime.json` e `config.json`. Não misture bancos de instalações diferentes nem inclua credenciais, dependências ou dados no ZIP público.

Consulte **LEIA-ME.md** para instalar, atualizar e configurar as integrações. O arquivo **GUIA-DE-FUNCOES.md** explica os recursos para uso da comunidade.

## Anexos dos destaques — 2.6.6

`src/comando/destaque.js` define o campo nativo anexo, alternativa ao link, e a revisão pela equipe. `src/highlight-media.js` concentra download restrito à CDN do Discord, limites (8 MiB por arquivo e 512 MiB no total), assinatura de formato, integridade SHA-256, armazenamento BLOB separado na tabela highlight_media e publicação após aprovação. Não remova os limites nem aceite hosts/redirecionamentos arbitrários. Não use nome/caminho enviado pelo membro para gravar arquivos locais. A cópia entra no backup SQLite, sem serializar bytes no JSON de atividades. Não imprima URLs assinadas em logs. Anexos recusados são removidos do banco atual; backups anteriores mantêm sua retenção.

A mensagem pública do arquivo aprovado é separada do cartão de votação para evitar o limite agregado de 25 MiB por requisição. A referência persistida inclui canal/mensagem; antes de reutilizar, verifica origem e autoria do Taverneiro. A votação aponta para essa mensagem. Não publique pendentes, nem libere a consulta de arquivos da equipe a membros comuns. Anexos aprovados são mantidos no banco para recuperação; preserve data nas migrações.

## Conteúdo da auditoria — 2.6.7

`src/audit-message-cache.js` recebe somente eventos do servidor autorizado, aplicando a seleção de auditoria e as exclusões de voz/palco/atendimentos/tópicos/bots/destino. Mantém snapshots e BLOBs nas tabelas audit_message_cache e audit_message_media do SQLite. Limites técnicos ficam em AUDIT_CACHE_LIMITS (2500 mensagens, 256 MiB, duas cópias simultâneas, fila de 100); o download validado reutiliza o auxiliar de mídia Discord, até 8 MiB, sem redirects. Retenção de 1–168 horas vem exclusivamente do painel, padrão 24 horas. Nunca baixe URLs arbitrárias nem busque histórico. Ao desligar auditoria/conteúdo, o cache atual é limpo durante a operação/reinício; backups anteriores não são reescritos.

`src/audit-message-cards.js` apresenta conteúdo, metadados, estados de arquivo, antes/depois e TXT integral quando necessário. Divide os anexos em requisições de até 20 MiB para respeitar o limite de 25 MiB do Discord e protege o limite agregado do embed. Não atribua o responsável por uma exclusão por horário/proximidade de registros. O destino de conteúdo deve negar leitura a everyone/cargos comuns; permissões explícitas de membros desconhecidos não são presumidas como da equipe.

`community.js` liga captura, exclusões individuais/em lote, edições e entrega em fila. Anexos preservados são reenviados ao destino privado; após sucesso o cache da exclusão é removido, e o registro publicado permanece no Discord. Falha/falta de Anexar arquivos conserva pendência no SQLite; novas tentativas ocorrem a cada minuto, respeitando backoff de 1–15 minutos e expiração original. As tentativas verificam novamente seleção, pausa e privacidade, com nonce por mensagem/página/destino. Uma falha após o Discord aceitar a mensagem e antes de persistir o resultado ainda pode produzir uma repetição em retomadas tardias, pois a deduplicação por nonce do Discord é limitada no tempo. Não afirme entrega exatamente uma vez.

`index.js` solicita GatewayIntentBits.MessageContent somente quando auditoria.solicitarConteudo é true (confirmação do administrador no painel após ativação no Portal). Não force essa intenção em instalações existentes: o Portal precisa autorizar antes. Conteúdo/cópias ficam habilitados por padrão no catálogo, mas sem essa intenção texto/anexos comuns podem vir vazios; o card explica a limitação. Nenhuma credencial entra nessas tabelas por configuração. Conteúdo de mensagens autorizado pelo usuário para análise é diferente de tokens do cofre e de relatos privados de atendimento, que permanecem excluídos.

## Expurgo e atualização da apresentação — 2.7.0

`data-retention.js` concentra a política de históricos de dez dias. retentionPlan trabalha sobre uma cópia; runDataRetention valida revisões de stores e aplica JSON/BLOBs/vínculos em uma transação, antes de sincronizar em memória os objetos mantidos. Não apague configurações, runtime, cofre, XP, conquistas, cadastros, salas de voz ou referências ativas. Novos tipos de registro devem ficar preservados até existir uma regra específica. Uma estrutura sem data confiável recebe retencaoEncerradoEm uma única vez; não renove essa carência em cada ciclo. Atividades encerradas que ainda precisam publicar ou concluir exclusão são mantidas.

A inicialização em index cria uma cópia de segurança antes da primeira limpeza e prepara auto_vacuum=INCREMENTAL com VACUUM somente antes do login/áudio. O timer tenta expurgo horário quando os serviços estão ociosos, com verificação a cada minuto e adiamento em caso de backup, tarefas ou revisões concorrentes. Durante execução usa incremental_vacuum(256) e checkpoint PASSIVE. Falha na compactação não autoriza apagar/substituir o banco. O SQLite reutiliza páginas livres mesmo antes de reduzir todo o tamanho físico. Não faça VACUUM completo em um callback de música ou comando.

Os backups gerados por database.js têm dez dias de idade e limite de 14 arquivos. A seleção preserva explicitamente o backup recém-retornado, valida o padrão/data dos nomes e só remove arquivos regulares diretamente na pasta escolhida. Não segue links ou remove pastas/arquivos desconhecidos. Isso não expurga linha a linha backups preexistentes: uma cópia anterior pode manter históricos até sua própria expiração. Nunca apague backups externos sem instrução do usuário.

`mentor-card.js` apresenta Game/Mentor/Data/Horário e disponibilidade A combinar para ofertas antigas sem data. A nova opção data em /mentor oferecer é texto opcional de disponibilidade. Não use a data de criação do cadastro como data de uma sessão. O quadro automático reutiliza sua mensagem e limita o texto de cada oferta para manter cinco ofertas legíveis.

A revisão CARD_TEXT_VERSION=2.7.0 renova os quadros automáticos e cards elegíveis em pequenos lotes. O modo existingOnly do publicador evita recriar mensagens removidas apenas para renovar texto. Botões, permissões e códigos realmente usados nos comandos continuam preservados. Respostas de erro não exibem o código técnico de suporte, mas o logger seguro continua registrando a referência técnica para diagnóstico; não registre erro bruto/URL/credencial.


## Ampliação 3.0.0

Consulte a seção 3.0.0 do LEIA-ME para os novos comandos e a configuração de cada uma das 14 melhorias.

- `upgrade-settings.js`: padrões aditivos e validação de modelos; `upgrade-panel.js`: campos e editor do painel.
- `community-upgrades.js` e `upgrade-ui.js`: convites privados, formulários, destinatário e vínculos de mensagens. Ações e prazos são persistidos, sem depender do objeto em memória.
- `group-service.js` e `group-voice.js`: reservas, reagendamento único, confirmação, divulgação e salas de grupos. Permissões são exclusivas dos confirmados/equipe; mesas comuns continuam no serviço anterior.
- `feature-extensions.js`: novos subcomandos e agendamentos de participação; `agenda-recurring.js`: integração das edições com eventos nativos.
- `xp-event-bonus.js`: bônus com recibo e pontos na mesma gravação. Não conceder pontos diretamente sem recibo.
- `promotion-notifications.js`: cargos voluntários e limites de menção. `audit-policy.js` combina tipos com as restrições de origem e voz.

Preserve os bloqueios de comando/função, CSRF/Admin, cofre, validação de canais e mensagem original, filas por registro, gerações e revisão do SQLite. Não teste com credenciais reais. O pacote de atualização não inclui dados ou configuração privada.


## Correção do painel — 3.0.1

A rota de salvamento em `panel-server.js` aceita os tipos de listas do catálogo (`options` e `rows`), valida e sanitiza os modelos com `validateRows`, e inclui todos os campos editáveis em `panelRevision`. Preserve essa equivalência com `panel-settings.js` ao adicionar campos. O formulário completo tem limite de 128 KiB em bytes, lido como UTF-8 somente após reunir os blocos. Erros de preenchimento usam `PanelSettingsError`, sem revelar segredos. Veja o LEIA-ME para instalar preservando dados e configurações.

## Publicações e limpeza — 3.0.3

`src/publication-maintenance.js` mantém a mensagem de música e a limpeza de promoções/auditoria, com vínculos e cursores no store SQLite `publicacoes`. Não remova esse store durante migrações. `src/music.js` encaminha os avisos ao serviço; `src/steam.js` registra as ofertas publicadas. `src/index.js` conecta o store, inicia o ciclo de um minuto e aguarda trabalhos ao encerrar. A retenção de posts da auditoria é fixa em 48 horas; não a confunda com o cache de conteúdo do painel ou os históricos de dez dias de `data-retention.js`. Exclusões são individuais, por autor, tipo de card e destino atual, com limite de 25 por função/ciclo. Não use a ausência de uma oferta no catálogo como prova de vencimento.

## Promoções sem prazo — 3.0.4

`UNDATED_PROMOTION_RETENTION_MS` em `src/publication-maintenance.js` define 24 horas para cards sem validade. Prioridade: prazo explícito da oferta, ou criação original da mensagem mais 24 horas. Novos envios guardam publishedAt e expiresAt no store publicacoes. Posts antigos usam createdTimestamp recebido do Discord. Não conte da descoberta nem renove o prazo nas tentativas ou reinícios. Preservados autoria/destino, pausas, limites e retomada.

## Limpeza manual e fixadas — 3.0.5

`src/comando/moderar.js` busca a janela solicitada com cache:false e só envia mensagens com pinned === false ao bulkDelete, mantendo filterOld=true. Estado de fixação desconhecido também é preservado. Não chama exclusão nem cria caso se não houver candidatos. A proteção usa o estado retornado na consulta; a API do Discord não oferece exclusão condicional atômica por fixação, portanto uma fixação simultânea depois da consulta pode competir com a exclusão. Nenhuma regra automática de expiração foi alterada.

## Identidade pública — 3.0.6

`src/bot-identity.js` centraliza BOT_NAME/BOT_DESCRIPTION e sincroniza username, descrição e apelido ao iniciar. A API de ClientApplication.edit instalada aceita descrição, mas não nome administrativo da aplicação: não enviar name como se ele fosse aplicado. Erros são independentes e não bloqueiam o login do bot. `src/configuracao/migracoes.js` atualiza somente nomes padrão antigos no SQLite. Preserve GuardiaoDaTaverna:cofre:v1 e a tarefa GuardiaoDaTaverna: são identificadores de compatibilidade, não textos públicos. Mantenha nomes técnicos de arquivos existentes ao atualizar.

## Remoção do aviso de música — 3.0.7

`MusicService.clearNotice` é chamado no fim da fila e no encerramento. `PublicationMaintenance.removeMusic` persiste pendingRemoval e usa a mesma fila de edição por servidor/canal; payload nulo somente exclui, nunca envia mensagem substituta. Ausência 10008 é idempotente; falha conserva vínculo e intenção para tick de um minuto/reinício. Nova edição bem-sucedida retira a intenção antiga. Revalide sessão/fila/destino após consultas para uma remoção antiga não afetar música nova. O prazo de saída da voz só é agendado se a fila continuar vazia depois da remoção. No desligamento, uma exclusão ainda não concluída pode ser retomada ao reconectar pela intenção persistida.

## Presença — 3.0.8

Em src/index.js, setPresence envia ActivityType.Listening, name Histórias ao redor da fogueira e state Limpando as canecas. ClientPresence._parse da biblioteca instalada transmite name/type/state/url; não transmite details. Não acrescentar details como se ele fosse enviado. Não é preciso alterar banco ou comandos.

## Agenda e palco — 3.0.9

`src/agenda-channels.js` concentra validação de canal público e permissões de eventos nativos; agendaEntityType escolhe Voice/StageInstance/External. Comando agenda e edições recorrentes usam esse auxiliar. O campo voz permanece; palco booleano identifica o rótulo e acompanha a série/edições. A retomada nativa exige também entityType e channelId para não adotar evento parecido em outro destino. O convite gerado por index.js inclui MuteMembers para atender eventos de palco, sem Administrador. Não cria StageInstance ativa nem move/promove participantes. Não altera auditoria de voz/palco.

## Códigos públicos e identidade interna — 3.1.0

`src/activity-codes.js` separa codigo (numérico por função) de id (global canônico). A migração versaoCodigos=1 atribui códigos aos registros existentes e guarda sequenciasFuncoes; não remova esses campos no expurgo. `ActivitiesService.handle` valida membro antes de traduzir o código do comando e conserva a trava registro:ID usada por botões. Métodos de interação mantêm seu receptor original. `lookup` permanece interno, usado por botões e jobs; não o converta globalmente para código público. `TempVoiceService.origin` resolve o código público e guarda record.id. Playlists, mídias, nonces, tokens, séries, recibos e foreign keys continuam por ID. O renderizador usa publicCode e playlistCodigo. A migração não cria aliases ambíguos de números antigos.

Inicialização normal em index.js exige backup verificado antes da primeira migração. Templates de nomes atendimento-N são renomeados em publish após validar privacidade; tópico canônico permanece por ID. atualizarNumeroCanal persiste até sucesso, e atividades-jobs inclui esse sinal na renovação limitada. Falha de renomeação não bloqueia a atualização do card.

## Participação — 3.2.0

- `xp-goals.js`: cálculo de próximo título e meta usando a curva existente. `xp-service.js` valida propriedade/limites e salva `xp.metas[usuario]`; `xp-images.js` desenha a consulta. Não concede XP.
- `music-votes.js`: eleitores, quórum e expiração. `music.js` mantém votos/timer somente na sessão de áudio. O botão Pular inclui token aleatório por faixa e exige a mensagem registrada em `publicacoes.musicaCartoes`; a faixa é reconferida após consultas assíncronas. Publicações permanecem serializadas pelo serviço existente.
- `ticket-forms.js`: tokens aleatórios em memória, vinculados a usuário/servidor/bot/canal/mensagem, com 15 minutos e limite global de mil sessões. Trocar formulário invalida o anterior do mesmo usuário. O envio revalida origem, triagem, função e versão das perguntas; trava por usuário impede abertura duplicada. Respostas seguem ao canal privado por `privateTicket`, sem persistir conteúdo em banco ou auditoria. A categoria segura acompanha o registro. Não retomar formulários após reinício é intencional.
- `quiz-learning.js`: agregados `atividades.quizEstatisticas` por usuário, totais por categoria e sequências; `quizEstatisticasDesde` marca o início. `estatisticasRegistradas` impede repetição, além da transição idempotente de `closeQuiz`. Expurgo mantém agregados. `/quiz perfil` consulta somente o próprio usuário. Nenhuma migração de respostas antigas.
- `upgrade-settings.js`/`upgrade-panel.js`: novos padrões e campos do painel; categorias validadas por `validateRows`, perguntas com tamanho e quantidade limitados. Autenticação Administrador/Discord, CSRF, revisão concorrente, cofre e dependências permanecem.
- `assets/quiz-perguntas.json`: acrescentadas explicações de até 600 caracteres; perguntas, alternativas, índices corretos e dificuldades mantidos. Exemplos de referências oficiais de apoio: [Terraria](https://terraria.wiki.gg/wiki/Guide:Obtaining_a_Terraprisma), [Factorio](https://wiki.factorio.com/Basic_oil_processing), [Stardew Valley](https://stardewvalleywiki.com/Quests). O texto é próprio; não houve alteração da seleção aleatória.

Definições: 41 comandos principais. Mudanças autorizadas somente na opção `meta` de `/nivel`, novo subcomando `perfil` de `/quiz` e obrigatoriedade dos campos antigos de `/atendimento abrir`. Demais opções/permissões preservadas. Revisão textual 3.2.0; imagens de rankings mantêm suas revisões. Testes isolados usam Discord simulado, áudio falso, SQLite temporário e imagens sem buscar avatar externo. Nunca inicie o bot real para validar.

## Painel, apresentação e operação — 3.3.0

- `panel-experience.js`: menus, editor, revisão/descartar, busca, mobile, histórico e restauração. Insere dados com textContent/elementos; nunca HTML do administrador. `panel-page.js` conserva o formulário e o polling com espera de 429/503; novos recursos entram em scripts próprios compilados nos testes.
- `message-templates.js`: catálogo fechado de publicações, validação de nomes/modelos, expansão literal de variáveis e substituições limitadas. AsyncLocalStorage isola prévias concorrentes; provider do bot lê o store independente. Campos de evidência não são reescritos. Marcadores de promoções/auditoria são preservados para retenção. O reconhecimento legado de aviso musical usa os controles próprios do bot, sem exigir a frase padrão.
- `panel-avatar.js`: aceita bytes PNG/JPEG em data URI de até 256 KB, confere dimensões antes de decodificar (32–2048) e valida com canvas. Sem URLs externas, upload de caminhos, SVG ou troca de arquivos do programa. Foto fica em `apresentacao.identidade.avatar`, nome em `.nome`, modelos em `.modelos`.
- `panel-bridge.js`: provider e heartbeat independentes em `saude_painel`. A cada cinco segundos relê somente apresentação; não relê/grava config operacional nem reinicia o áudio. Perfil tem intervalo mínimo de um minuto e uma tentativa por estado de identidade, com resultado seguro. O desligamento aguarda identidade em andamento. Não inicia outro processo do bot. Não usar para validar conexão real local.
- `cardTextVersion()` combina revisão base e apresentação para invalidar quadros elegíveis sem trocar IDs. Quiz/XP/streamers usam o hash; cards respeitam pausas e mecanismos existentes de renovação. Textos antigos fora desse ciclo não são atualizados em massa. Desenhos dos rankings mantêm suas revisões de layout; rótulos e foto do crest podem acompanhar o painel.
- `panel-history.js`: store `painel_historico`, 200 eventos e sequência monotônica. Registra mudanças operacionais reconhecidas; resumo para modelos/fotos/credenciais e valores extensos. Não lê o cofre, mensagens, stack de erros ou tokens para registrar histórico. Alterações feitas fora do painel não são auditadas por este histórico.
- `panel-function-checks.js`: análise somente leitura com os mesmos validadores de canal/cargo. Opções e permissões adicionais para anexos do ranking. `/api/diagnostico` tem autorização, origem e CSRF, sem publicar testes.
- `panel-backups.js`: apenas arquivos regulares reconhecidos dentro da pasta real de backups; bloqueia links/caminhos externos e outra comunidade/aplicação. Prévia inclui hash, tipos de store e aviso; confirmação RESTAURAR e hash atual são obrigatórios. Cópia temporária própria evita perda da origem pela retenção do backup de segurança. Cópia verificada do estado atual precede a transação. Restaura stores e tabelas próprias de mídia/vínculos por schemas/colunas internos fixos, nunca executa SQL do arquivo. Preserva secrets, metadata, runtime, saúde e histórico atuais. Revisões restauradas avançam para não reutilizar revisão antiga de aparência. Falha reverte a transação. Não reverte Discord, não inicia o bot após restaurar e não substitui o arquivo do banco aberto do painel.
- Rotas novas passam pela sessão Administrador, verificação de origem/CSRF e fila/revalidação estrita existente. GET autenticados para aparência/histórico/lista; foto de perfil é pública assim como a logo anterior. Limite HTTP original de 128 KiB mantido; só gravação de apresentação admite 512 KiB, com limites internos adicionais. CSP permite data: apenas para imagens de prévia/perfil, sem scripts externos.

Mantidas dependências, configuração sanitizada, 41 comandos e toda a lógica de reprodução/movimentação de voz. A solicitação de movimentação automática foi cancelada e não foi aplicada. Prévias/QA usam SQLite e Discord fictícios; nenhum token, banco, canal, imagem ou identidade real foi alterado na manutenção.


## Atualizador GitHub — 3.4.0

- `src/update-github.js`: API oficial somente leitura, versões estáveis, redirecionamentos permitidos e digest do anexo. Token privado vem do cofre; não encaminhá-lo aos hosts de download.
- `src/update-manager.js`: configuração própria `atualizador`, consultas serializadas, preparação e plano ligado ao hash, backup e entrega ao auxiliar. Não recebe comandos ou caminhos arbitrários do navegador.
- `src/update-panel.js`: navegação, revisão, confirmação e acompanhamento da reabertura. Notas são texto, sem HTML executável.
- `src/update-handoff.js`: bloqueio durante cópia, lançamento do auxiliar e autorização local de retomada por nonce/instalação/processo. Não criar rota HTTP para fornecer essa autorização.
- `scripts/atualizador-pacote.cjs`: parser ZIP limitado e validação estrita do manifesto. Proíbe dados, credenciais, links, travessia, nomes especiais do Windows e arquivos fora da lista pública.
- `scripts/atualizador-worker.cjs`: independente de dependências npm, copiado para a pasta do job; aguarda o painel encerrar, confere processos, cria snapshot, instala, valida e recupera. Sua execução de teste deve usar apenas instalações e painéis fictícios.
- `scripts/recuperar-atualizacao.cjs` e atalho de manutenção: retomam a recuperação da última tentativa sem depender dos arquivos JS principais ou de node_modules.
- `atualizacao-manifesto.json`: hashes e tamanhos da distribuição. Regenere após qualquer edição de arquivo entregue; não inclua o manifesto dentro de sua própria lista nem inclua config privado.

A rota local de saúde fornece somente versão instalada e identificador aleatório da instância do painel; não revela sessão, estado do Discord ou dados do banco. Demais rotas do atualizador mantêm autenticação, Administrador, origem, CSRF e fila de mutações. Durante a instalação outras gravações ficam bloqueadas. O helper verifica o heartbeat da nova versão se precisa retomar o bot.

As cópias de recuperação ficam fora do código substituído. Não as inclua em ZIPs e não as exponha por HTTP. Recuperação restaura o banco inteiro; preserve sempre uma cópia externa. A versão não remove arquivos legados desconhecidos nem aceita instruções de migração/remoção no manifesto. Mudanças que precisem disso devem ter procedimento manual revisado. O cofre continua vinculado ao usuário Windows; não altere entropy, conta ou identificadores por causa da atualização.


## Aventuras Esquecidas — 3.5.0

- `src/comando/aventura.js`: definição do comando principal e ponte ao serviço. Comandos dos membros e de equipe compartilham o comando; autorização real é revalidada na execução.
- `src/adventure-core.js`: padrões, validações, indicações, seleções, votos e transições sem chamadas externas. IDs dos jogos são monotônicos por rodada; códigos da função usam activity-codes.
- `src/adventure-card.js`: card público único com seletores e botões reconhecidos; usa modelo atividade_aventura. Contagens e controles não criam inscrições no grupo.
- `src/adventure-service.js`: autorização com membro atual, rodadas serializadas, origem canônica dos seletores, formulários transitórios pessoais, avanço por prazo e conversão idempotente. Formulários têm limite global de mil e expiração de 15 minutos; não persistem. Ao integrar, conserve origemAventura e convertido com IDs canônicos.
- Catálogo do painel inclui destino, ativação inicialmente falsa, prazos/limite e cargos responsáveis de moderação. Novos campos mantêm validação explícita em panel-server e panel-settings. Não aceitar caminhos de configuração livres.
- Jobs e publicação respeitam pausa de função/comando; dados ficam em atividades.registros no SQLite. A retenção de dez dias vale somente após encerramento, sem reiniciar sequências.

A criação de grupo e agenda não cria evento nativo nem reserva vagas dos interessados. Falhas de publicação preservam os vínculos para repetir sem duplicar. Filhos removidos/expurgados não são recriados pela rodada. Não encerre/cancele filhos só porque a rodada foi encerrada. Nenhum trabalho de voz foi acrescentado à auditoria, e a movimentação musical cancelada continua ausente.
