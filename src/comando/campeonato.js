import { publicCode } from '../activity-codes.js';
/**
 * Comando /campeonato: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { cmd, sub, str, num, member, code, when } from '../command-builders.js';
import { parseBrasilia, ensure, beginTournament, reportMatch } from '../activities-core.js';
import { activityCard, plain, mention, stamp } from '../activities-cards.js';
import { listRecords } from '../activity-records.js';

export const data = cmd('campeonato', 'Inscreva-se e acompanhe os confrontos da Taverna.');
sub(data, 'criar', 'Equipe: abra inscrições para um campeonato.', (s) =>
  num(
    str(
      when(str(str(s, 'titulo', 'Nome do campeonato'), 'jogo', 'Nome do jogo')),
      'regras',
      'Regras e formato do torneio',
      true,
      1000,
    ),
    'vagas',
    'Quantidade máxima de participantes',
    2,
    32,
  ),
);
sub(data, 'iniciar', 'Organizador: sorteie a chave e inicie o campeonato.', code);
sub(data, 'resultado', 'Relate ou confirme o vencedor de um confronto.', (s) =>
  str(
    member(str(code(s), 'confronto', 'Exemplo: R1M1', true, 12), 'vencedor'),
    'placar',
    'Placar ou observação; a equipe pode confirmar diretamente',
    false,
    100,
  ),
);
for (const action of ['ver', 'publicar', 'cancelar'])
  sub(
    data,
    action,
    `${action === 'ver' ? 'Consulte' : 'Organizador: ' + action} o campeonato.`,
    code,
  );
sub(data, 'chave', 'Consulte os confrontos de todas as rodadas.', code);
sub(data, 'listar', 'Consulte campeonatos e seus códigos.');

sub(data, 'prazo', 'Organizador: ajuste o prazo de um confronto.', (s) =>
  num(
    str(code(s), 'confronto', 'Exemplo R1M1', true, 12),
    'horas',
    'Horas a partir de agora',
    1,
    720,
  ),
);
sub(data, 'bonus', 'Equipe: revise presença e bônus de XP.', (s) =>
  num(
    str(code(s), 'participantes', 'Mencione quem realmente participou', true, 700),
    'pontos',
    'Bônus por pessoa sujeito ao painel',
    1,
    10000,
    false,
  ),
);
export const activity = true;

export async function execute(i, s) {
  const o = i.options;
  const sub = i.options.getSubcommand(false);
  const extension = await s.upgrades?.features.command(i);
  if (extension !== undefined) return extension;
  if (sub === 'listar') return listRecords(s, i);
  if (sub === 'criar') {
    s.staff(i);
    s.quota(
      s.data.registros,
      i.user.id,
      3,
      (r) => r.tipo === 'campeonato' && ['aberto', 'andamento'].includes(r.status),
    );
    await s.channel('campeonatos', i.guild);
    const r = s.record('campeonato', {
      criador: i.user.id,
      titulo: o.getString('titulo', true),
      jogo: o.getString('jogo', true),
      inicio: parseBrasilia(o.getString('horario', true), s.now()),
      regras: o.getString('regras', true),
      capacidade: o.getInteger('vagas', true),
      inscritos: [],
      espera: [],
      rodadas: [],
    });
    return s.reply(`🏆 Campeonato #${publicCode(r)}: ${await s.publish(r)}`);
  }
  const r = s.lookup(o.getString('codigo', true), 'campeonato');
  if (sub === 'ver') return activityCard(r);
  if (sub === 'chave')
    return s.view(
      '🏆 Chave de ' + plain(r.titulo),
      r.rodadas.length
        ? r.rodadas
            .map(
              (round, idx) =>
                `**Rodada ${idx + 1}**\n` +
                round
                  .map(
                    (m) =>
                      `${m.id}: ${m.jogadores.map(mention).join(' × ')}${m.vencedor ? ' → ' + mention(m.vencedor) : m.disputa ? ' • EM DISPUTA — aguarda equipe' : ' • aguardando resultado'}${m.prazo ? ' • prazo ' + stamp(m.prazo) : ''}${m.disputa ? '\nRelatos: ' + (m.relatos ?? []).map((x) => mention(x.ator) + ' indica ' + mention(x.vencedor)).join('; ') : ''}`,
                  )
                  .join('\n'),
            )
            .join('\n\n')
        : 'A chave será sorteada quando o organizador iniciar o campeonato.',
    );
  if (sub === 'resultado') {
    const winner = o.getUser('vencedor', true);
    const done = reportMatch(
      r,
      o.getString('confronto', true),
      winner.id,
      i.user.id,
      s.isStaff(i) || r.criador === i.user.id,
      o.getString('placar') ?? '',
    );
    const disputed = r.rodadas.flat().find((m) => m.disputa);
    if (disputed)
      await s.upgrades.notifyStaff(
        'campeonato',
        `Resultado divergente no confronto ${disputed.id} do campeonato ${plain(r.titulo)}. Consulte /campeonato chave e confirme o resultado como equipe.`,
        r.id,
      );
    if (r.vencedor) {
      r.encerradoEm = s.now();
      s.achievement(r.vencedor, 'campeao');
    }
    r.sujo = true;
    s.save();
    await s.publish(r);
    return s.reply(
      done
        ? '🏆 Resultado confirmado; a chave foi atualizada.'
        : '📋 Resultado relatado. O adversário deve informar o mesmo vencedor para confirmar; a equipe pode resolver divergências.',
    );
  }
  s.owner(i, r);
  if (sub === 'iniciar') beginTournament(r);
  if (sub === 'cancelar') {
    ensure(['aberto', 'andamento'].includes(r.status), 'Este campeonato já foi encerrado.');
    r.status = 'cancelado';
    r.encerradoEm = s.now();
  }
  r.sujo = true;
  s.save();
  return s.reply(`🏆 Chave atualizada: ${await s.publish(r)}`);
}
