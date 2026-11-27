/**
 * Comando /streamer: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { streamerCard } from '../streamer-cards.js';
import { requirePermission, UserError } from '../utils.js';
import { PermissionFlagsBits as P } from 'discord.js';
import { command } from '../command-builders.js';
import { STREAM_PLATFORMS } from '../streamer-settings.js';
import { text } from '../utils.js';
import { statusLabel } from '../card-text.js';
const platform = (o) =>
  o
    .setName('plataforma')
    .setDescription('Plataforma do seu canal')
    .setRequired(true)
    .addChoices(...Object.entries(STREAM_PLATFORMS).map(([value, name]) => ({ name, value })));
export const data = command(
  'streamer',
  'Cadastre canais, consulte criadores e escolha avisos de lives.',
)
  .addSubcommand((s) =>
    s
      .setName('cadastrar')
      .setDescription('Envie seu canal para aprovação da equipe.')
      .addStringOption(platform)
      .addStringOption((o) =>
        o
          .setName('canal')
          .setDescription('Link HTTPS do canal ou nome/@handle')
          .setRequired(true)
          .setMaxLength(200),
      ),
  )
  .addSubcommand((s) =>
    s.setName('meus').setDescription('Consulte seus canais e o andamento dos pedidos.'),
  )
  .addSubcommand((s) =>
    s
      .setName('remover')
      .setDescription('Retire seu cadastro desta plataforma.')
      .addStringOption(platform),
  )
  .addSubcommand((s) =>
    s.setName('listar').setDescription('Veja os canais aprovados da comunidade.'),
  )
  .addSubcommand((s) =>
    s
      .setName('avisos')
      .setDescription('Receba ou retire o cargo de avisos.')
      .addBooleanOption((o) =>
        o.setName('receber').setDescription('Receber o cargo de avisos de lives').setRequired(true),
      ),
  )
  .addSubcommand((s) =>
    s.setName('preparar').setDescription('Equipe: prepare canal e cargos para os streamers.'),
  );
data.addSubcommand((s) =>
  s.setName('previa').setDescription('Veja uma prévia privada do seu card, sem divulgar.'),
);
data.addSubcommand((s) =>
  s
    .setName('testar')
    .setDescription('Equipe: valide a conexão usando um canal cadastrado.')
    .addStringOption(platform),
);
export const activity = false;
export async function execute(i, { services }) {
  const s = services.streamers,
    sub = i.options.getSubcommand();
  if (sub === 'previa') {
    const member = await i.guild.members.fetch(i.user.id);
    const accounts = Object.values(s.data.contas).filter(
      (a) => a.membroId === i.user.id && !['removido', 'rejeitado'].includes(a.status),
    );
    if (!accounts.length) throw new UserError('Cadastre um canal antes de visualizar.');
    const payload = streamerCard(member, accounts, { stale: true });
    payload.embeds[0].setTitle('🔎 Prévia privada — ' + member.displayName);
    payload.embeds[0].setDescription(
      'Somente você vê esta prévia. Não aprova cadastros, altera cargos ou publica avisos. Ao vivo, o card mostra título, jogo e botões das plataformas confirmadas.',
    );
    return i.editReply({ ...payload, allowedMentions: { parse: [] } });
  }
  if (sub === 'testar') {
    requirePermission(i, P.ManageGuild);
    const platform = i.options.getString('plataforma', true);
    if (!s.providers.ready(platform))
      throw new UserError('Cadastre a conexão dessa plataforma no painel antes de testar.');
    const account = Object.values(s.data.contas).find(
      (a) => a.plataforma === platform && !['removido', 'rejeitado'].includes(a.status),
    );
    if (!account)
      throw new UserError('Cadastre um canal dessa plataforma para validar a consulta.');
    await s.providers.resolve({ ...account });
    return i.editReply({
      content:
        '✅ Conexão validada e canal reconhecido pela plataforma. Nenhum cadastro foi aprovado e nenhum aviso foi publicado.',
      allowedMentions: { parse: [] },
    });
  }
  let content;
  if (sub === 'preparar') content = await s.prepare(i);
  else if (sub === 'cadastrar')
    content = await s.register(
      i,
      i.options.getString('plataforma', true),
      i.options.getString('canal', true),
    );
  else if (sub === 'remover')
    content = await s.withdraw(i, i.options.getString('plataforma', true));
  else if (sub === 'avisos')
    content = await s.notificationRole(i, i.options.getBoolean('receber', true));
  else {
    const rows = Object.values(s.data.contas).filter((a) =>
      sub === 'meus' ? a.membroId === i.user.id : a.status === 'aprovado',
    );
    content =
      rows
        .slice(0, 30)
        .map(
          (a) =>
            `**${text(a.nomeMembro)}**\n**Plataforma:** ${STREAM_PLATFORMS[a.plataforma]}\n**Canal:** ${a.url}${sub === 'meus' ? '\n**Situação do cadastro:** ' + statusLabel(a.status) : ''}`,
        )
        .join('\n\n') ||
      'Nenhum canal disponível nesta consulta. Para enviar seu canal à análise, use `/streamer cadastrar` na central de comandos.';
  }
  return i.editReply({ content: content.slice(0, 1950), allowedMentions: { parse: [] } });
}
