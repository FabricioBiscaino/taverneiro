import { nextPublicCode, publicCode } from '../activity-codes.js';
/**
 * Comando /mentor: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { cmd, sub, str, member, code } from '../command-builders.js';
import { ensure, short, keyFor, nextId } from '../activities-core.js';
import { plain, mention } from '../activities-cards.js';
import { statusLabel } from '../card-text.js';
import { mentorDetails } from '../mentor-card.js';

export const data = cmd('mentor', 'Ofereça ajuda em jogos ou encontre um mentor voluntário.');
sub(data, 'oferecer', 'Cadastre sua disponibilidade para ensinar.', (s) =>
  str(
    str(
      str(str(s, 'jogo', 'Jogo em que pode ajudar', true, 100), 'horarios', 'Horários disponíveis'),
      'descricao',
      'Assuntos que pode ensinar',
      true,
      500,
    ),
    'data',
    'Data ou dias disponíveis; deixe vazio para combinar',
    false,
    100,
  ),
);
sub(data, 'buscar', 'Encontre mentores de um jogo.', (s) =>
  str(s, 'jogo', 'Nome do jogo', true, 100),
);
sub(data, 'pedir', 'Envie um pedido privado ao mentor escolhido.', (s) =>
  str(
    str(member(s), 'jogo', 'Jogo para a mentoria', true, 100),
    'mensagem',
    'O que você gostaria de aprender?',
    true,
    500,
  ),
);
sub(data, 'pedidos', 'Consulte seus pedidos enviados e recebidos.');
sub(data, 'aceitar', 'Mentor: aceite um pedido de ajuda.', code);
sub(data, 'recusar', 'Mentor: recuse um pedido de ajuda.', code);
sub(data, 'concluir', 'Aprendiz: confirme que a mentoria aconteceu.', code);
sub(data, 'remover', 'Retire sua oferta de mentoria neste jogo.', (s) =>
  str(s, 'jogo', 'Nome do jogo', true, 100),
);

sub(data, 'agendar', 'Mentor: proponha uma sessão para pedido aceito.', (s) =>
  s
    .addStringOption((o) =>
      o.setName('codigo').setDescription('Código do pedido').setRequired(true),
    )
    .addStringOption((o) =>
      o.setName('horario').setDescription('Brasília: AAAA-MM-DD HH:MM').setRequired(true),
    )
    .addIntegerOption((o) =>
      o
        .setName('minutos')
        .setDescription('Duração da sessão em minutos')
        .setRequired(true)
        .setMinValue(15)
        .setMaxValue(480),
    ),
);
for (const action of ['sessao', 'confirmar_sessao', 'outro_horario'])
  sub(data, action, 'Consulte ou responda ao horário de mentoria.', code);
export const activity = true;

export async function execute(i, s) {
  const o = i.options;
  const sub = i.options.getSubcommand(false);
  const extension = await s.upgrades?.features.command(i);
  if (extension !== undefined) return extension;
  if (sub === 'oferecer') {
    const game = short(o.getString('jogo', true), 1, 100),
      key = i.user.id + ':' + keyFor(game);
    if (!s.data.mentores[key]) s.quota(s.data.mentores, i.user.id, 10);
    s.data.mentores[key] = {
      criador: i.user.id,
      jogo: game,
      horarios: o.getString('horarios', true),
      descricao: o.getString('descricao', true),
      dataDisponivel: o.getString('data') ?? s.data.mentores[key]?.dataDisponivel ?? '',
    };
    s.save();
    return s.reply(
      '🤝 Oferta salva. Você aparecerá na busca de mentores desse jogo e poderá aceitar ou recusar cada pedido.',
    );
  }
  if (sub === 'remover') {
    const game = keyFor(o.getString('jogo', true));
    delete s.data.mentores[i.user.id + ':' + game];
    const boards = Object.values(s.data.registros).filter(
      (r) =>
        r.tipo === 'mentores' &&
        r.ofertas?.some((offer) => offer.criador === i.user.id && keyFor(offer.jogo) === game),
    );
    for (const board of boards) {
      board.ofertas = board.ofertas.filter(
        (offer) => offer.criador !== i.user.id || keyFor(offer.jogo) !== game,
      );
      board.hash = '';
      board.sujo = true;
    }
    s.save();
    let pending = false;
    for (const board of boards)
      try {
        await s.publish(board);
      } catch (error) {
        pending = true;
        s.recordFailure('retirada_mentoria', error);
      }
    return s.reply(
      '✅ Sua oferta para esse jogo foi retirada.' +
        (pending
          ? ' A atualização de um quadro no Discord ficou pendente; peça à equipe para conferir a mensagem.'
          : ''),
    );
  }
  if (sub === 'buscar') {
    const term = keyFor(o.getString('jogo', true)),
      rows = [];
    for (const offer of Object.values(s.data.mentores))
      if (keyFor(offer.jogo).includes(term)) {
        const member = await i.guild.members.fetch(offer.criador).catch((error) => {
          if (error.code === 10007) return null;
          throw error;
        });
        if (member && !member.pending) rows.push(mentorDetails(offer));
        if (rows.length >= 10) break;
      }
    return s.view(
      '🤝 Mentores voluntários',
      rows.join('\n\n') ||
        'Nenhum mentor foi encontrado para este jogo. Tente outro nome ou use `/mentor oferecer` para disponibilizar sua ajuda.',
    );
  }
  if (sub === 'pedir') {
    const user = o.getUser('membro', true),
      game = o.getString('jogo', true);
    ensure(user.id !== i.user.id && !user.bot, 'Escolha outro membro humano como mentor.');
    await i.guild.members.fetch(user.id);
    ensure(
      s.data.mentores[user.id + ':' + keyFor(game)],
      'Esse membro não cadastrou uma oferta para esse jogo.',
    );
    ensure(
      !Object.values(s.data.pedidosMentoria).some(
        (r) =>
          r.criador === i.user.id &&
          r.mentor === user.id &&
          keyFor(r.jogo) === keyFor(game) &&
          ['pendente', 'aceito'].includes(r.status),
      ),
      'Você já tem um pedido aberto com esse mentor nesse jogo.',
    );
    s.quota(s.data.pedidosMentoria, i.user.id, 5, (r) => ['pendente', 'aceito'].includes(r.status));
    const id = nextId(s.data),
      r = {
        id,
        codigo: nextPublicCode(s.data, 'mentor'),
        criador: i.user.id,
        mentor: user.id,
        jogo: game,
        status: 'pendente',
        criado: s.now(),
        mensagem: o.getString('mensagem', true),
      };
    s.data.pedidosMentoria[id] = r;
    s.save();
    const result = await s.deliver(
      'mentoria-pedido:' + id,
      user.id,
      s.view(
        '🤝 Pedido de mentoria #' + publicCode(r),
        `**Solicitante:** ${mention(i.user.id)}\n**Jogo:** ${plain(game)}\n**Código do pedido:** ${publicCode(r)}\n\n**O que deseja aprender**\n${plain(r.mensagem)}\n\n**Responder ao pedido**\nNa central de comandos, use \`/mentor aceitar codigo:${publicCode(r)}\` ou \`/mentor recusar codigo:${publicCode(r)}\`.`,
      ),
    );
    return s.reply(
      `🤝 Pedido #${publicCode(r)} salvo.${result === 'enviado' ? ' O mentor recebeu a notificação.' : ' A mensagem direta não foi entregue agora; o mentor também pode consultar /mentor pedidos.'}`,
    );
  }
  if (sub === 'pedidos')
    return s.view(
      '🤝 Seus pedidos de mentoria',
      Object.values(s.data.pedidosMentoria)
        .filter((r) => r.criador === i.user.id || r.mentor === i.user.id)
        .slice(-15)
        .map(
          (r) =>
            `**${plain(r.jogo)}**\n**Código do pedido:** ${publicCode(r)} • **Situação:** ${statusLabel(r.status)}\n**Solicitante:** ${mention(r.criador)}\n**Mentor:** ${mention(r.mentor)}\n**Mensagem:** ${plain(r.mensagem)}`,
        )
        .join('\n\n') || 'Você ainda não enviou nem recebeu pedidos de mentoria.',
    );
  const id = o.getString('codigo', true);
  ensure(/^[1-9]\d{0,8}$/.test(id), 'Confira o código do pedido.');
  const r = s.data.pedidosMentoria[id];
  ensure(r, 'Pedido não encontrado.');
  if (sub === 'concluir') {
    ensure(
      r.criador === i.user.id && r.status === 'aceito',
      'Somente o aprendiz pode confirmar uma mentoria aceita.',
    );
    ensure(
      !r.sessao || (r.sessao.status === 'confirmada' && s.now() >= r.sessao.inicio),
      'A sessão precisa estar confirmada e ter começado.',
    );
    r.status = 'concluido';
    r.concluido = s.now();
    s.achievement(r.mentor, 'mentor');
  } else {
    ensure(
      r.mentor === i.user.id && r.status === 'pendente',
      'Somente o mentor escolhido pode aceitar ou recusar um pedido pendente.',
    );
    r.status = sub === 'aceitar' ? 'aceito' : 'recusado';
  }
  r.atualizado = s.now();
  s.save();
  await s.deliver(
    'mentoria-status:' + id + ':' + r.status,
    sub === 'concluir' ? r.mentor : r.criador,
    s.view(
      '🤝 Atualização do pedido de mentoria',
      `**Jogo:** ${plain(r.jogo)}\n**Código do pedido:** ${publicCode(r)}\n**Situação:** ${statusLabel(r.status)}`,
    ),
  );
  return s.reply(`🤝 Pedido #${publicCode(r)} atualizado. Situação: ${statusLabel(r.status)}.`);
}
