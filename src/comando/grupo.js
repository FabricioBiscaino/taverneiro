/** /grupo mantém um único reagendamento; somente respostas concluídas cancelam o segundo lembrete. */
import { cmd, sub, str, num, code, when, member } from '../command-builders.js';
import { ensure } from '../activities-core.js';
import { activityCard } from '../activities-cards.js';
import { listRecords } from '../activity-records.js';
export const data = cmd('grupo', 'Forme uma partida com confirmação e fila de espera.');
sub(data, 'criar', 'Publique uma partida e reserve uma sala.', (s) =>
  str(
    num(
      when(str(s, 'jogo', 'Game da partida', true, 100)),
      'vagas',
      'Total de vagas incluindo você',
      2,
      32,
    ),
    'detalhes',
    'Modo, dificuldade e microfone',
    false,
    500,
  ),
);
sub(data, 'editar', 'Ajuste vagas e detalhes; horário usa reagendar.', (s) =>
  num(
    str(code(s), 'detalhes', 'Novos detalhes', false, 500),
    'vagas',
    'Total incluindo reservas',
    2,
    32,
    false,
  ),
);
for (const action of ['ver', 'publicar', 'confirmar', 'iniciar'])
  sub(data, action, 'Consulte ou gerencie uma partida.', code);
for (const action of ['encerrar', 'cancelar'])
  sub(data, action, 'Encerre o grupo e avise o motivo a todos.', (s) =>
    str(code(s), 'motivo', 'Motivo compartilhado com os participantes', true, 300),
  );
sub(data, 'reagendar', 'Organizador: único reagendamento permitido.', (s) =>
  str(when(code(s)), 'motivo', 'Motivo compartilhado com o grupo', true, 300),
);
sub(data, 'transferir', 'Transfira a organização a um participante.', (s) => member(code(s)));
sub(data, 'listar', 'Veja grupos recentes.');
export const activity = true;
export async function execute(i, s) {
  const o = i.options,
    action = o.getSubcommand(false);
  if (action === 'listar') return listRecords(s, i);
  const g = s.upgrades.groups;
  if (action === 'criar') return g.create(i);
  const r = g.init(s.lookup(o.getString('codigo', true), 'grupo'));
  if (action === 'ver') return activityCard(r);
  if (action === 'confirmar') return s.reply(await g.confirm(r, i.user.id));
  s.owner(i, r);
  if (action === 'reagendar')
    return s.reply(
      await g.reschedule(r, i.user.id, o.getString('horario', true), o.getString('motivo', true)),
    );
  if (['cancelar', 'encerrar'].includes(action))
    return s.reply(
      await g.finish(r, i.user.id, o.getString('motivo', true), action === 'cancelar'),
    );
  if (action === 'transferir') {
    const u = o.getUser('membro', true),
      m = await i.guild.members.fetch(u.id);
    ensure(!u.bot && !m.pending, 'Escolha um membro com acesso liberado.');
    return s.reply(await g.transfer(r, i.user.id, u.id));
  }
  if (action === 'iniciar') {
    ensure(['aberto', 'em_jogo'].includes(r.status), 'Grupo encerrado.');
    await g.start(r);
    return s.reply('Grupo em jogo. Novas vagas continuam sendo oferecidas à fila.');
  }
  if (action === 'editar') {
    ensure(['aberto', 'em_jogo'].includes(r.status), 'Grupo encerrado.');
    const n = o.getInteger('vagas');
    ensure(
      n == null || n >= r.inscritos.length + g.reserved(r),
      'Preserve as vagas confirmadas e reservadas.',
    );
    if (n != null) r.capacidade = n;
    const d = o.getString('detalhes');
    if (d != null) r.detalhes = d;
    await g.fill(r);
    r.vozSuja = true;
  }
  r.sujo = true;
  s.save();
  return s.reply(`⚔️ Grupo atualizado: ${await s.publish(r)}`);
}
