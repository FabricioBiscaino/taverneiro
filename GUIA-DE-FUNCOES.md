# Funções da Taverna — versão 3.5.0

Todos os comandos são pedidos na **central do bot**. A resposta pessoal costuma ser privada; cartões para participação são publicados nos canais configurados e atualizados na mesma mensagem. Os membros usam os botões do cartão. Cada registro informa um código, por exemplo `12`, para consultar ou administrar depois.

## Preparar os destinos

Um responsável com Gerenciar servidor usa `/taverna equipe cargo:Guarda da Taverna` e `/taverna preparar`. O cargo escolhido precisa ser um cargo real de moderação: Administrador, Gerenciar servidor, Gerenciar mensagens ou Moderar membros. Esse acesso é para atendimentos e comandos de equipe; ele não substitui Administrador para entrar no painel do computador.

A preparação reaproveita os canais de texto já configurados e cria os que faltarem, sem duplicar uma preparação concluída. Se um destino antigo virou fórum, preserva o fórum e cria um canal de texto compatível para os cartões. O Taverneiro precisa de Gerenciar canais. Os novos destinos são públicos, com envio reservado ao bot e a administradores; os membros participam pelos botões. Você pode escolher outro destino no painel ou em `/taverna canal modulo:agenda canal:...`.

| Destino | O que aparece |
| --- | --- |
| ⚔️ procura-grupo | Partidas, vagas confirmadas e espera |
| 📜 aventuras-esquecidas | Indicações, interesse, votação e resultado da rodada |
| 📅 agenda-da-taverna | Programação e botões de presença |
| 🛎️ chamar-a-guarda | Instruções e botão para atendimento privado |
| 🏆 campeonatos-da-taverna | Inscrições e confrontos |
| 🧩 desafio-do-bardo | Perguntas periódicas e resultados |
| 📜 livro-de-conquistas | Quadro com conquistas recentes |
| 🤝 mentores-da-taverna | Quadro com ofertas de ajuda |
| 🎂 aniversarios | Instruções e homenagens voluntárias |
| 🌟 destaques-da-semana | Votação de clipes aprovados e resultado |
| 🗳️ votacoes-da-taverna | Escolha da próxima partida |
| Canal de música já configurado | Playlists compartilhadas; pode ser trocado por um destino exclusivo |

Dados e sorteio de equipes são publicados na central quando solicitados. Perfil, recados e alertas não criam publicações pessoais automáticas em canais públicos. A Biblioteca de Guias foi excluída conforme solicitado.

## 1. Dados do Destino

`/dados rolagem:2d20+5` mostra cada dado, modificador e soma na central. Aceita de 1 a 50 dados, de 2 a 1000 faces. Não executa expressões de programação. É uma rolagem para RPG e desempates; não há aposta ou prêmio automático.

## 2. Campeonatos da Taverna

A equipe abre `/campeonato criar` e informa título, jogo, regras, horário e de 2 a 32 vagas. O cartão recebe Entrar/Sair e uma espera de até 100 pessoas. No horário escolhido, as inscrições encerram; o organizador usa `/campeonato iniciar codigo:12` para sortear a chave de eliminação simples.

`/campeonato resultado codigo:12 confronto:R1M1 vencedor:@jogador placar:2x1` registra a proposta. Os dois adversários precisam confirmar o mesmo vencedor, ou a equipe pode confirmar diretamente. Uma declaração isolada não avança a chave. Participante sem adversário avança por bye. `/campeonato chave` mostra todas as rodadas; o campeão recebe uma conquista honorária. Há comandos ver, publicar, listar e cancelar.

## 3. Sorteador de Equipes

Entre numa sala pública de voz e use `/equipes quantidade:2 equilibrar:true jogo:Terraria`. O bot distribui os humanos elegíveis em equipes, sem mover ninguém. De 2 a 64 pessoas, com 2 a 8 equipes.

Para equilibrar, cada jogador informa `/perfil habilidade jogo:Terraria nivel:3`, de 1 iniciante a 5 experiente. Quem não informou usa 3. É habilidade declarada pela pessoa, não uma integração com rankings oficiais. Sem equilíbrio, o sorteio é aleatório.

## 4. Desafio do Bardo

O bot publica perguntas com quatro botões em desafio-do-bardo. Cada membro tem uma tentativa; a resposta certa só aparece após o encerramento. Cada acerto vale 10 pontos na temporada mensal própria do quiz, separada do XP geral.

O padrão é uma pergunta a cada 6 horas, com 120 segundos de resposta. A equipe usa `/quiz iniciar` para uma rodada manual e `/quiz configurar ativo:true intervalo:360 duracao:120` para ajustar. `/quiz ranking` mostra os 20 primeiros do mês. O banco inicial tem 20 perguntas em `assets/quiz-perguntas.json`; alternativas são embaralhadas. Para editar perguntas, pare o bot e mantenha o formato do arquivo.

## 5. Livro de Conquistas

`/conquista ver membro:@pessoa` exibe feitos e datas. Participar de um grupo, confirmar evento, acertar um quiz, ganhar campeonato, concluir mentoria e vencer destaques podem gerar conquistas automaticamente. Confirmar presença não prova comparecimento: o texto da conquista descreve a confirmação.

A equipe usa `/conquista conceder` ou `revogar`, com membro, conquista e motivo. A alteração registra o responsável. As conquistas são honorárias, aparecem no perfil e no quadro público resumido; não concedem poderes de moderação nem substituem os títulos de XP.

## 6. Mentores da Taverna

`/mentor oferecer jogo:Terraria horarios:À noite descricao:Ensino os primeiros chefes data:Sábados` cadastra uma oferta pública, até 10 jogos por pessoa. O campo data é opcional. O quadro organiza Game, Mentor, Data e Horário; sem data definida, mostra A combinar. `/mentor buscar jogo:Terraria` encontra as ofertas. O quadro público mostra ofertas recentes.

O aprendiz usa `/mentor pedir membro:@mentor jogo:Terraria mensagem:Quero aprender...`. O pedido fica acessível somente às duas partes nos comandos e o mentor recebe uma DM. `/mentor aceitar codigo:12` ou `recusar` é reservado ao mentor escolhido. Depois da ajuda, somente o aprendiz confirma `/mentor concluir codigo:12`; isso concede a conquista ao mentor. `/mentor pedidos` consulta os pedidos e `/mentor remover jogo:Terraria` retira uma oferta. Até 5 pedidos abertos por aprendiz.

## 7. Aniversários

`/aniversario cadastrar dia:15 mes:8 mencionar:false` guarda somente dia e mês. Não coleta ano nem verifica idade. A homenagem usa nome/avatar do membro no canal aniversarios a partir das 10h de Brasília, horário configurável. A menção é opcional e desligada por padrão.

`/aniversario ver` consulta o próprio cadastro e `remover` o apaga. Em ano sem 29/02, a homenagem fica para 01/03. O envio do mesmo ano tem controle de repetição. Se o programa ficar offline durante o dia inteiro, a homenagem não é retroativa para outro dia.

## 8. Recados da Taverna

`/lembrar criar tempo:2h texto:Resgatar o jogo grátis` guarda um recado e envia uma DM. Aceita de 1 minuto a 365 dias, com unidades m, h ou d e até 30 pendentes por pessoa. `/lembrar listar` mostra apenas os próprios recados e o estado da entrega; `/lembrar cancelar codigo:12` cancela um pendente.

Reiniciar não apaga os recados. Recados vencidos no período offline são retomados quando o bot volta. DMs bloqueadas aparecem como falha e não viram publicação pública. Há tentativas limitadas e controle de repetição; uma queda em momento crítico ou uma resposta incerta do Discord ainda pode causar repetição.

## 9. Destaques da Semana

O membro usa `/destaque enviar descricao:Meu melhor momento anexo:[arquivo]` para enviar um print, imagem ou vídeo diretamente. Também pode usar `url:LINK` no lugar do anexo; escolha apenas uma dessas opções. Anexos aceitos: PNG, JPG/JPEG, GIF, WEBP, MP4 e WEBM, até 8 MiB. O arquivo fica no SQLite para revisão, sem publicação antecipada. A equipe lista com `/destaque pendentes` e visualiza o arquivo em privado com `/destaque pendentes codigo:12`; depois usa `/destaque aprovar codigo:12` ou `/destaque recusar codigo:12 motivo:...`. Aprovar publica uma mensagem com o anexo no canal de destaques, e a votação aponta para ela com **ver anexo**. Recusar remove a cópia privada do banco atual. O Taverneiro precisa de Anexar arquivos no destino. Backups SQLite após o envio incluem os anexos; links antigos não são copiados retroativamente.

Com pelo menos dois aprovados, o bot abre a edição semanal na janela de sexta-feira, a partir das 18h de Brasília, até domingo, quando estiver online. A duração padrão é 48 horas. `/destaque abrir horas:24` permite abertura manual da equipe. Cada edição inclui até 10 clipes; outros aprovados aguardam próxima edição. Cada pessoa tem um voto e pode trocá-lo. Empate abre uma segunda rodada uma única vez, de até 24 horas. Novo empate termina empatado, sem campeão único. O vencedor único recebe uma conquista. `/destaque ver` consulta a edição mais recente.

## 10. Formar Grupo

`/grupo criar jogo:Terraria horario:2026-12-20 20:00 vagas:4 detalhes:Cooperativo com microfone` publica a partida. Use uma data futura, no formato **AAAA-MM-DD HH:MM**, em Brasília. As vagas incluem o criador. Até 3 grupos abertos por pessoa, com 2 a 32 vagas.

Os botões Entrar/Sair atualizam o cartão. Grupo lotado recebe espera; a primeira pessoa da espera ocupa a vaga liberada. O criador pode editar horário, detalhes e vagas, publicar novamente, encerrar ou cancelar. As inscrições encerram automaticamente no início. `/grupo listar` recupera os códigos. O bot não comprova a presença na partida nem inicia o jogo na Steam.

## 11. Agenda da Taverna

A equipe usa `/agenda criar titulo:Noite de Terraria horario:2026-12-20 21:00 descricao:Partida cooperativa horas:2`. O cartão oferece Vou participar, Talvez e Não vou. Confirmados recebem lembretes privados de uma hora e quinze minutos antes.

A opção `discord:true` também cria um evento nativo, se o bot tiver Criar eventos. Informe `voz` para vinculá-lo a uma sala pública; sem sala, o evento usa uma localização externa da Taverna. As confirmações do cartão são próprias do bot e não sincronizam a lista de interessados do evento nativo.

Há comandos ver, publicar, listar, cancelar e encerrar. A agenda organiza programação; grupo organiza vagas de uma partida. Os lembretes da agenda têm janela curta para evitar avisos antigos: se o período offline ultrapassar a janela, aquele aviso não é enviado depois.

## 12. Chamar a Guarda

`/atendimento abrir assunto:Problema com acesso descricao:Não consigo entrar na sala...` cria um canal privado com número de atendimento. Também é possível usar o botão do painel público e descrever o pedido dentro do espaço privado.

Só solicitante, cargos configurados da equipe, bot e administradores podem acessar. Um integrante usa Assumir, ou `/atendimento assumir codigo:12`. O solicitante ou a equipe encerra com motivo. Só um atendimento aberto por pessoa. O canal fica preservado no Discord e o solicitante perde o envio ao fechar; não é apagado automaticamente.

Assunto, relato, anexos e motivo privado ficam no canal do Discord; o bot não os copia para o SQLite nem para a auditoria. O banco guarda código, participantes e estado; a auditoria recebe abertura/encerramento administrativos. Se o canal perder a configuração privada, o bot bloqueia novas publicações até a equipe corrigir. Trocar a equipe nas configurações vale para atendimentos novos; revise manualmente o acesso dos antigos quando necessário.

## 13. Perfil do Aventureiro

`/perfil definir jogos:Terraria;Portal 2 horarios:À noite estilo:Cooperativo microfone:true publico:true` monta a ficha. O padrão é privado; compartilhar é opcional. Perfis públicos aparecem em `/perfil buscar jogo:Terraria` e podem ser vistos com `/perfil ver membro:@pessoa`. O próprio perfil também mostra nível, título e conquistas.

`/perfil habilidade` informa de 1 a 5 por jogo para o sorteador. Até 15 jogos favoritos e 30 habilidades declaradas por perfil. `/perfil remover` apaga perfil e habilidades, preservando XP e conquistas, que são registros separados.

## 14. Alerta de preço desejado

`/alerta criar aplicativo:105600 preco:15 recorrente:true` acompanha o app Steam informado por até R$ 15. Encontre o número com `/steam jogo`. A consulta usa a região Brasil, a cada 30 minutos. Cada aviso privado informa preço, horário e link da loja; o preço pode mudar depois.

O recorrente só rearma depois de o preço subir acima do alvo e voltar a cair. Sem recorrência, o alerta encerra após o aviso. `/alerta listar` e `remover` mostram e alteram apenas os próprios registros. Até 10 ativos por pessoa e 50 jogos distintos ativos no servidor. DMs bloqueadas encerram a tentativa desse alerta com estado de falha. A equipe pode solicitar `/alerta verificar`.

As promoções gerais continuam publicadas automaticamente no canal Steam e promoções, de acordo com os filtros configurados. Alertas pessoais são um recurso separado.

## Como ler os cartões

Os cartões organizam os dados em seções, como **Situação**, **Início**, **Participantes** e **Como participar**. Os botões continuam sendo a forma de participar de grupos, eventos, votações e outras atividades. O código identifica o registro nos comandos; nos cartões de playlist, use o **Código da playlist** para ouvir ou consultar a lista. As referências técnicas de suporte foram removidas dos cards; o vínculo de publicação fica no SQLite. Códigos usados para executar comandos continuam identificados no texto.

Status como Concluído, Pendente ou Cancelado descrevem a etapa atual sem alterar seus pontos ou permissões. Mensagens automáticas continuam sendo atualizadas pelos intervalos configurados. Consultas e novas publicações já usam os textos atuais; cartões antigos recebem a nova redação quando o bot os atualizar.

## 15. Playlists da Taverna

`/playlist criar nome:Noite de RPG` retorna um código. Adicione com `/playlist adicionar codigo:12 busca:nome ou link` e toque com `/playlist tocar codigo:12`, estando na Mesa do Bardo.

Cada pessoa tem até 15 playlists com 50 faixas. É possível listar, ver, remover faixa, reordenar, embaralhar e excluir. A lista é pessoal por padrão; `/playlist compartilhar codigo:12 publico:true` publica um cartão no destino de playlists e permite a outros consultá-la/tocá-la. Só o autor edita. Desativar o compartilhamento retira as faixas do cartão.

`/playlist excluir codigo:12` exclui a lista do autor e também apaga seu cartão publicado no canal, inclusive se o compartilhamento já tiver sido encerrado. Uma playlist pessoal sem publicação é removida normalmente. O bot confere servidor, registro, autor da mensagem e código do cartão; não apaga mensagens de membros, de outros bots ou de outras funções.

Se o Discord recusar a exclusão ou houver falha de rede, os dados e a referência da publicação ficam preservados. A playlist sai das consultas públicas e aparece ao autor como **exclusão pendente**, sem permitir edições/reprodução nem recriar o cartão. Corrija o acesso informado e repita `/playlist excluir` com o mesmo código. Uma mensagem já apagada não causa erro nem produz outra publicação. O comando precisa estar habilitado; a retirada continua permitida quando apenas os módulos de participação estiverem pausados.

As listas sobrevivem a reinícios. São salvos nomes e links; o áudio não é armazenado. Vídeos removidos ou anexos vencidos podem exigir novos links. A fila precisa ter espaço para a playlist inteira. A fila ao vivo de uma sessão de música não é restaurada depois de reiniciar.

## 16. Escolha da Próxima Partida

`/votacao criar pergunta:O que vamos jogar? opcoes:Terraria;Portal 2;Left 4 Dead 2 duracao:2h` publica até 10 opções, com um voto por membro e troca permitida. Até 3 votações abertas por pessoa. O prazo vai de 1 minuto a 365 dias. Empate gera uma segunda rodada uma única vez, de no máximo 24 horas; persistindo, o resultado fica empatado.

O organizador pode consultar, publicar e encerrar. Após vencedor único, `/votacao grupo codigo:12 horario:2026-12-20 20:00 vagas:4` cria um grupo. A equipe pode usar `/votacao evento` para criar uma atividade da agenda. Repetir a conversão devolve o registro existente, sem duplicar. Não inscreve todos os votantes automaticamente.

## 17. Saúde do Taverneiro

`/diagnostico` responde em privado para quem tem Gerenciar servidor. Mostra permissões, canais ausentes/inacessíveis, equipe de atendimento, gerador de áudio, teste de preço Steam, estado da música, quantidade de membros no XP e códigos de falhas recentes. Continua disponível mesmo com a participação pausada.

Não mostra token, recados nem relatos privados. Para falhas da instalação Windows, complemente com `atalhos/diagnostico/Diagnostico.cmd` e `atalhos/diagnostico/Diagnosticar segundo plano.cmd` na hospedagem.

## XP, títulos e conservação dos dados

O ranking geral/mensal continua no canal configurado, com `/nivel` e `/ranking` privados em imagem. São mantidos os títulos:

| Nível | Título |
| --- | --- |
| 1 | Forasteiro da Taverna |
| 15 | Aprendiz da Taverna |
| 30 | Frequentador da Taverna |
| 45 | Aventureiro Experiente |
| 60 | Veterano do Caos |
| 75 | Campeão das Mesas |
| 90 | Portador da Caneca Dourada |
| 105 | Herói da Taverna |
| 120 | Lenda da Taverna |
| 135 | Mito do Caos |
| 150 | Imortal da Taverna |

O bot atribui somente o maior título conquistado, sem poderes administrativos. As configurações padrão de XP permitem até 300 por texto e 300 por voz ao dia. O nível inicial é 1; o total de pontos é preservado. `/xp cargos` prepara os títulos se as permissões e a hierarquia permitirem.

As novas funções e o XP ficam em SQLite. Registros ativos, configurações, conquistas e playlists não desaparecem ao reiniciar. Recados concluídos são mantidos por 30 dias, estados de entregas comuns por 90 dias e temporadas de quiz por até 12 meses. O XP mensal tem seu próprio histórico. Mensagens públicas e canais privados continuam sujeitos às permissões, remoções e limites do Discord. Faça backups externos como explicado no LEIA-ME.

O agendamento é conferido aproximadamente a cada 30 segundos, com o computador online. Pausar módulos bloqueia novas participações e rodadas, preservando os registros. Remover o próprio perfil/aniversário/alerta, cancelar recados, excluir ou retirar o compartilhamento de playlists, remover ofertas de mentoria, recusar pedidos e sair de listas continuam disponíveis. Solicitantes, organizadores e equipe também podem encerrar ou cancelar os registros que já tinham autorização para administrar. Essas exceções atualizam os cartões existentes; não liberam inscrições, votos nem novos atendimentos. A retirada de uma oferta também atualiza o quadro de mentores, mesmo na pausa. Uma votação pausada encerra sem abrir desempate. Reativar os módulos retoma o processamento; confira os prazos dos cartões antigos. Nenhuma função compra jogos, inicia partidas na Steam ou verifica automaticamente a idade real dos membros.


## Mesas Temporárias da Taverna — versão 2.1.0

A função cria salas de voz por entrada em **➕・Criar mesa** ou pelo comando `/mesa criar`. O bot move o solicitante para sua mesa. Quando a última conta sair, inclusive bots, começa o prazo de exclusão. Se alguém entrar antes de terminar, a contagem é cancelada. Só são removidas salas cujo ID foi registrado por essa função e que continuam na categoria em que foram criadas.

### Preparar e configurar

1. Atualize os arquivos preservando `data` e `runtime.json` e reinicie o bot para registrar `/mesa`.
2. No cargo do Taverneiro, confira **Ver canais, Conectar, Gerenciar canais, Gerenciar cargos/permissões e Mover membros**. Na categoria das mesas e na sala de entrada, o bot também precisa desses acessos. Administrador não é exigido. Para publicar os cartões de controle dentro da voz, permita ainda Enviar mensagens e Inserir links; sem isso, os controles continuam disponíveis por `/mesa ver` na central.
3. Na central do bot, um membro da equipe com **Gerenciar servidor** usa `/mesa preparar`. A função cria uma categoria pública e a sala de entrada, salva os IDs e ativa as mesas. Repetir reutiliza os destinos configurados.
4. Para definir um minuto de espera: `/mesa configurar segundos:60`. O prazo aceita **0 a 86400 segundos**, sempre inteiro. **0 apaga imediatamente** depois de confirmar que a sala está vazia. O padrão é **120 segundos**.

No **atalhos/painel/Painel.cmd → Mesas temporárias**, escolha categoria, entrada, prazo em segundos, vagas e limites. Clique em **Salvar e reiniciar o Taverneiro**. Mantenha **Ativar /mesa** habilitado em Comandos e funções. Os destinos precisam ser públicos e permitir Ver canal, Conectar e Falar aos membros. A categoria é do tipo Categoria; a entrada é um canal de voz fixo.

O comando `/mesa configurar` aplica as alterações em execução, sem reiniciar. Exemplo completo: `/mesa configurar ativo:True segundos:90 limite:15 por_membro:2 vagas:4`. Categoria e entrada podem ser escolhidas nas opções `categoria` e `entrada`. Mudar o prazo ou reiniciar o bot reinicia a contagem das salas que já estão vazias, dando o prazo completo novamente.

### Controles dos membros

Entre em uma sala de voz e use `/mesa criar nome:Terraria vagas:4`, ou entre diretamente em Criar mesa. Entrar novamente na entrada reutiliza sua mesa pessoal existente. O limite padrão é dez mesas simultâneas e uma por membro; a equipe pode organizar mais salas respeitando o limite total.

| Comando | Ação |
| --- | --- |
| `/mesa diagnostico` | Equipe: identifica ativação, destinos, permissões faltantes e última recusa |
| `/mesa ver` | Mostra a mesa e os botões Trancar, Liberar e Atualizar |
| `/mesa nome nome:Terraria` | Altera o nome da própria mesa |
| `/mesa vagas quantidade:4` | Ajusta de 0 a 99 vagas; 0 significa sem limite |
| `/mesa trancar` / `/mesa liberar` | Controla novas entradas; a sala continua visível |
| `/mesa permitir membro:@pessoa` | Autoriza uma pessoa a entrar, mesmo com entrada trancada |
| `/mesa transferir membro:@pessoa` | Transfere a responsabilidade a alguém conectado à mesa |
| `/mesa retirar membro:@pessoa` | Desconecta um participante daquela mesa, sem punição no servidor; gera registro administrativo |

Informe a opção `canal` se tiver mais de uma mesa. Somente o responsável ou a equipe pode alterar uma mesa; ninguém recebe Gerenciar canais no servidor. Responsáveis não podem retirar o próprio responsável, a si mesmos ou integrantes da equipe. Se o responsável sair e houver outro membro elegível, a responsabilidade passa para uma pessoa que continua na sala. A moderação mantém acesso às mesas trancadas.

Os comandos ficam na central. Os botões podem ser usados também no cartão original publicado dentro da mesa de voz, sempre conferindo quem é o responsável.

### Grupos, agenda e campeonatos

Use `/mesa criar origem:grupo codigo:12` para criar uma sala vinculada a um grupo; `origem:agenda` para uma atividade da agenda; e `/mesa criar origem:campeonato codigo:15 confronto:R1M1` para um confronto pendente. Organizador, equipe ou participantes confirmados podem solicitar a sala. A entrada começa reservada aos participantes e ao organizador; a equipe continua com acesso. Pessoas novas podem ser liberadas por `/mesa permitir`.

Uma mesma origem ou confronto reutiliza a mesa já criada. Os cartões exibem o vínculo, e um campeonato pode ter uma mesa por confronto. A ligação à agenda não troca automaticamente a sala de um evento nativo do Discord já existente.

### Dados, pausa e recuperação

IDs das salas, responsáveis, vínculos e estado de limpeza ficam no armazenamento `mesas` do SQLite e acompanham os backups. Reiniciar recupera somente os IDs registrados, confere a ocupação e reinicia o prazo das vazias. Canais manuais, a categoria e a entrada não são alvos da limpeza. Uma mesa movida para outra categoria pela equipe sai do controle automático; ela não é apagada por esta função. Falhas de acesso ou rede adiam a limpeza, preservando o registro.

Desativar **Ativar /mesa** ou **Ativar mesas temporárias** interrompe criação, controles e limpeza, preservando as salas existentes. Também é possível pausar com `/mesa configurar ativo:False`. Reativar retoma a conferência e o prazo completo das salas vazias. Para usar a configuração por comandos, `/mesa` precisa continuar habilitado.



## Configurações e recursos da versão 2.2.0

**Painel:** menus separados para cada função e um menu Auditoria. A seleção das origens auditadas só pode ser alterada no painel, por administrador; o comando `/auditoria testar` não altera configurações. No modo Somente selecionados, marque canais e/ou categorias. Eventos gerais (membros, cargos e servidor) têm chave independente. Voz, palco e mesas temporárias ficam excluídos mesmo dentro de categorias marcadas. O registro nativo do Discord permanece independente.

**Ranking mensal do quiz:** no menu Desafio do Bardo, marque Publicar ranking mensal junto ao XP e escolha o intervalo (1–60 minutos). O destino é o canal do quadro de honra configurado em XP e Ranking. O quadro do quiz é uma mensagem separada em imagem, com os dez maiores. Os pontos não são XP e a temporada usa Brasília. `/quiz ranking` consulta a classificação. Desativar `/quiz`, o módulo Quiz ou os módulos de participação pausa também a atualização automática; desativar somente as perguntas automáticas não impede o quadro nem perguntas manuais.

**`/servidor`:** qualquer membro com acesso à central e a Usar comandos de aplicativos pode consultar os dados gerais do servidor. Mostra responsável, data de criação, membros incluindo bots, números de canais/cargos e impulsos. A equipe pode ativar ou desativar o comando em Comandos e funções.


## Desafio do Bardo — mensagem única e dificuldades (2.3.0)

No painel, abra Desafio do Bardo e escolha Fácil, Médio, Difícil ou Misto em Dificuldade das perguntas; salve e reinicie. O padrão é Médio. A mudança vale para as próximas rodadas, incluindo `/quiz iniciar`. O banco contém 60 perguntas, 20 por dificuldade. Cada acerto mantém 10 pontos, com uma tentativa por pessoa.

O quiz edita a mesma mensagem do Taverneiro no canal de perguntas: primeiro a pergunta, depois a resposta e o resultado; a rodada seguinte substitui o conteúdo e os botões. A referência fica salva no SQLite. Somente o primeiro uso de um canal ou a exclusão da mensagem exige publicar outra. As mensagens históricas antigas não são apagadas. O quadro de ranking mensal do quiz continua separado, no canal do XP.


## Palco dos Streamers — 2.4.0

Equipe: use `/streamer preparar` na central e configure o menu Streamers do painel. Cada membro pode solicitar Twitch, YouTube e Kick com `/streamer cadastrar plataforma:… canal:…`; consulte com `/streamer meus`, retire com `/streamer remover` e veja links aprovados com `/streamer listar`. Administradores e o dono podem aprovar ou rejeitar cada canal pelo painel ou pelos botões numerados do aviso em `📋・aprovacoes-de-streamers`. O número do botão corresponde ao número do pedido na mensagem. Um cargo com apenas Gerenciar servidor não autoriza essas decisões. O primeiro canal aprovado concede o cargo permanente; o último revogado/retirado remove esse cargo. Pausar anúncios mantém o cargo permanente.

Cada membro tem um único card, atualizado entre transmissões, com botões das plataformas ativas. Não há um anúncio novo em cada live. O cargo temporário depende de estado ao vivo confirmado. A descoberta de novas lives no YouTube depende da cota/intervalo de buscas e pode demorar mais que Twitch/Kick. `/streamer avisos receber:true` opta pelo cargo de avisos; o painel permite mencionar esse cargo na primeira criação do card, sem novas notificações por edição. Credenciais ficam somente no cofre privado do painel; veja LEIA-ME para configurar os aplicativos das plataformas.

## Auditoria de mensagens e anexos — 2.6.7

Configure exclusivamente pelo painel → Auditoria. Ative Message Content Intent em Developer Portal → Bot, confirme a habilitação no painel e salve/reinicie. O Taverneiro preserva temporariamente o conteúdo recebido nos canais selecionados para mostrar texto, autor, canal, horários e anexos após uma exclusão; edições mostram antes/depois. Fotos/vídeos suportados de até 8 MiB podem ser reenviados ao canal privado de auditoria. Para arquivos sem cópia, o card explica o motivo. Retenção padrão de 24 horas (ajustável de 1 a 168), até 2500 mensagens e 256 MiB temporários. Não recupera conteúdo excluído que nunca recebeu. Atendimentos privados e seus tópicos, voz/palco/mesas, bots e o próprio canal de auditoria permanecem fora da cópia. Os registros administrativos do Discord informam autores de ações confirmadas separadamente; o bot não tenta adivinhar quem excluiu uma mensagem.

## Históricos e limpeza automática — 3.0.1

Históricos concluídos são expurgados após dez dias, ao iniciar e aproximadamente a cada hora entre tarefas. Cadastros, configurações, credenciais, XP/conquistas acumulados, temporada atual do quiz, playlists e atividades ainda em uso são preservados. Registros antigos sem data de encerramento recebem carência única de dez dias. Arquivos órfãos e backups automáticos antigos também entram na manutenção; backups têm idade máxima de dez dias e limite de 14 cópias. A rotina não apaga posts ou punições no Discord. Comandos de histórico passam a mostrar somente os dados ainda retidos. Os caches de auditoria mantêm sua retenção menor configurada.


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

## Organização automática das mensagens — 3.0.3

- **Música:** a faixa atual reutiliza um aviso público no canal de comandos; fim da fila e encerramento apagam esse aviso. O vínculo acompanha o SQLite entre reinícios.
- **Promoções:** cards com validade informada são removidos após vencer; sem data confirmada, são removidos após 24 horas desde a publicação original.
- **Auditoria:** mantém no canal os registros do Taverneiro das últimas 48 horas. Registro nativo, casos e backups têm regras próprias.

A limpeza confere a cada minuto, em lotes de até 25 por função, apenas nos destinos atuais e enquanto os avisos automáticos da função estão ativos. Permita Ver canal e Ler histórico ao bot.

## Limpeza manual — 3.0.5

`/moderar limpar quantidade:10 canal:#canal` analisa as últimas 10 mensagens e exclui somente as não fixadas elegíveis. Fixadas e mensagens com mais de 14 dias permanecem. Não busca mensagens anteriores para completar a quantidade. A resposta e a auditoria informam o total realmente removido. Requer Gerenciar mensagens no destino; o bot também precisa de Ver canal e Ler histórico.

## Identidade — 3.0.6

O bot se chama **Taverneiro** e seu painel é **O Balcão do Taverneiro**. Nome do perfil, descrição e eventual apelido antigo são conferidos ao iniciar a versão atualizada. Recusas do Discord ficam registradas; os comandos e seus nomes continuam disponíveis como antes.

## Aviso da música — 3.0.7

Um único aviso acompanha as faixas. Fila vazia, parar ou sair apagam o aviso; pausa temporária o mantém. Uma nova fila cria outro aviso. Falhas de remoção ficam pendentes no SQLite para nova tentativa automática, sem apagar conversas dos membros.

## Atividade do Taverneiro — 3.0.8

Tipo: **Ouvindo**. Texto principal: **Histórias ao redor da fogueira**. Estado: **Limpando as canecas**. Aplicado quando o bot conecta; apresentação depende do cliente Discord.

## Agenda em palco — 3.0.9

No `/agenda criar`, selecione o palco existente na opção `voz`. Use `discord:true` para vincular também um evento nativo. O card apresenta o palco, confirmações e lembretes. Recorrências mantêm o palco com presenças separadas por edição. A equipe inicia o palco no Discord e administra oradores/ouvintes. Permita Ver canal, Criar eventos, Gerenciar canais, Silenciar membros e Mover membros ao bot no palco para eventos nativos.

## Códigos por função — 3.1.0

Cada função tem números próprios: grupo 1, agenda 1, playlist 1 e ticket 1 são registros diferentes. Consulte o código atual no card ou na listagem antes de executar comandos. Os registros existentes, inclusive tickets antigos, são renumerados por ordem de criação uma única vez. Botões válidos continuam funcionando. Números antigos digitados não são aliases. Tickets com nomes automáticos seguem atendimento-1, atendimento-2…; nomes personalizados permanecem. Contadores sobrevivem a reinícios e ao expurgo dos históricos.

## Participação — novidades da 3.2.0

| Função | Como usar | Configuração no painel |
| --- | --- | --- |
| Meta pessoal de XP | `/nivel meta:30`; remover com `meta:0`; consultar outro membro com a opção existente | XP e Ranking → Mostrar metas |
| Voto para pular | `/musica pular` ou Pular no aviso atual; um voto por ouvinte | Música → votação, percentual, mínimo e segundos |
| Atendimento por categoria | Abrir atendimento ou `/atendimento abrir` sem campos; preencher formulário privado | Chamar a Guarda → formulários, categorias e perguntas |
| Perfil do quiz | `/quiz perfil` na central; resposta privada | Desafio do Bardo → explicações e estatísticas |

Não é necessário criar canais adicionais. O quiz explica a resposta no cartão de perguntas existente; seu perfil é privado. As metas aparecem na consulta `/nivel`, sem alterar o ranking público. A votação edita o aviso musical existente e respeita sua remoção ao fim. Formulários apenas preparam o relato do ticket privado: não publicam denúncias no canal de abertura. Consulte os limites e a instalação no início do LEIA-ME.

## Painel administrativo — 3.3.0

| Menu | Uso |
| --- | --- |
| Visão geral | Versões, estado, tempo confirmado, funções, falhas seguras e último backup |
| Mensagens e aparência | Nome/foto do bot, textos por publicação, substituições de frases, prévias e restauração de padrões |
| Diagnóstico por função | Conferir permissões e rascunho sem publicar testes |
| Histórico administrativo | Operações do painel, administrador, data e alterações |
| Backups e restauração | Criar, conferir e restaurar cópias locais com confirmação |

A busca abre e destaca configurações. A revisão mostra antes/depois; descartar mantém a última configuração salva. Textos/aparência aplicam sem reiniciar após a atualização do bot; as funções continuam exigindo o reinício indicado. O acesso continua exclusivo a Administrador ou dono da comunidade. Não há novos comandos para essas operações. Os detalhes e limites estão no início do LEIA-ME.


## Aventuras Esquecidas

A equipe configura/ativa no painel e usa `/aventura abrir`. Membros indicam com `/aventura indicar jogo:...` ou **Indicar jogo**. No card, selecionam os jogos que têm e aqueles que desejam jogar; essas listas são independentes. A votação oferece um voto por membro, alterável até o prazo. Comandos `/aventura lista` e `/aventura resultado` são consultas privadas; `/aventura retirar [jogo:...]` retira somente sua indicação na etapa inicial.

A equipe usa `/aventura votar` para começar antes do prazo ou desempatar, `/aventura organizar [organizador:@membro]` para preencher o formulário e criar grupo/agenda, e `/aventura encerrar motivo:...` para encerrar a rodada. Apenas uma rodada aberta. Sem login Steam, sem reserva automática de vagas para interessados. O card do grupo é o lugar para garantir a vaga. Os prazos avançam automaticamente enquanto o bot estiver conectado e a função ativa. O LEIA-ME 3.5.0 detalha limites, formulários, pausas e integração.
