/**
 * Comando /ajuda: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { command } from '../command-builders.js';
import { embed } from '../utils.js';
import { isCommandVisible } from '../command-visibility.js';

export const data = command('ajuda', 'Conheça os comandos e os recursos da Taverna.');

export const activity = false;

export function helpEmbed(config) {
  const location = config?.canais?.comandos
    ? `**Central de comandos:** <#${config.canais.comandos}>\nExecute os comandos nesse canal.\n\n`
    : '';
  const section = (title, entries, note = '') => {
    const visible = entries.filter((entry) =>
      isCommandVisible(config, /^\/([a-z_]+)/.exec(entry)?.[1]),
    );
    return visible.length
      ? `**${title}**\n${visible.map((entry) => '• ' + entry).join('\n')}${note ? '\n\n' + note : ''}`
      : '';
  };
  return embed(
    '🤖 Central de ajuda do Taverneiro',
    location +
      [
        section('Promoções e música', [
          '/promocoes ver — Steam e Epic Games',
          '/steam jogo',
          '/seguidos',
          '/alerta',
          '/musica tocar • fila • pausar • continuar • pular • parar',
          '/playlist — listas salvas.',
        ]),
        section(
          'Partidas e participação',
          [
            '/grupo',
            '/agenda',
            '/campeonato',
            '/equipes',
            '/dados',
            '/votacao',
            '/aventura indicar • lista • retirar • resultado — Aventuras Esquecidas',
            '/quiz ranking • perfil — pontos e estatísticas pessoais',
            '/destaque',
            '/mesa criar • ver • nome • vagas • trancar • liberar',
          ],
          'Participe pelos botões dos cartões publicados. O código identifica a atividade nos comandos de consulta e gestão.',
        ),
        section('Sua jornada', [
          '/nivel [membro] • meta:30 — progresso e meta pessoal',
          '/ranking tipo:geral ou mensal',
          '/perfil',
          '/conquista ver',
          '/mentor',
          '/aniversario',
          '/lembrar',
          '/atendimento abrir — conversa privada com a equipe.',
        ]),
        section('Comunidade', [
          '/ajuda',
          '/status',
          '/servidor — informações da comunidade',
          '/streamer cadastrar • meus • listar • avisos',
        ]),
        section('Equipe', [
          '/taverna equipe • preparar • canal • configurar',
          '/diagnostico',
          '/configurar',
          '/painel',
          '/anunciar',
          '/boas_vindas',
          '/despedidas',
          '/auditoria',
          '/moderar',
          '/seguir',
          '/deixar_de_seguir',
          '/protecao',
          '/cargo_botao',
          '/xp configurar • cargos • painel',
          '/promocoes configurar • verificar',
          '/mesa preparar • configurar segundos:120',
        ]),
        '**Como usar**\nSelecione um comando no Discord para preencher as opções. Botões de participação funcionam nos cartões registrados da comunidade; os controles de música ficam na central. Ações administrativas exigem as permissões correspondentes. O painel de configuração é exclusivo para administradores do servidor.',
      ]
        .filter(Boolean)
        .join('\n\n'),
  );
}

export async function execute(i, context) {
  const { configStore } = context;
  const cfg = () => configStore.data;
  return i.editReply({ embeds: [helpEmbed(cfg())] });
}
