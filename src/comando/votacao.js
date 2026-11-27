import { publicCode } from '../activity-codes.js';
/**
 * Comando /votacao: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { cmd, sub, str, num, code, when } from '../command-builders.js';
import {
  parseBrasilia,
  durationMs,
  ensure,
  short,
  keyFor,
  voteResult,
} from '../activities-core.js';
import { activityCard } from '../activities-cards.js';
import { activityFunctionEnabled } from '../panel-settings.js';
import { isCommandEnabled } from '../command-visibility.js';
import { listRecords } from '../activity-records.js';

export const data = cmd('votacao', 'Escolha a próxima partida com a comunidade.');
sub(data, 'criar', 'Abra uma votação com prazo.', (s) =>
  str(
    str(
      str(s, 'pergunta', 'Pergunta da votação', true, 200),
      'opcoes',
      'De 2 a 10 opções, separadas por ponto e vírgula',
      true,
      600,
    ),
    'duracao',
    'Exemplos: 30m, 2h ou 1d',
    true,
    10,
  ),
);
for (const action of ['ver', 'publicar', 'encerrar'])
  sub(data, action, `${action === 'ver' ? 'Consulte' : 'Organizador: ' + action} a votação.`, code);
sub(data, 'listar', 'Consulte as votações recentes.');
sub(data, 'grupo', 'Organizador: transforme o vencedor em um grupo.', (s) =>
  num(when(code(s)), 'vagas', 'Vagas da partida, incluindo você', 2, 32),
);
sub(data, 'evento', 'Equipe: transforme o vencedor em uma atividade.', (s) =>
  num(when(code(s)), 'horas', 'Duração do evento em horas', 1, 24, false),
);

export const activity = true;

export async function closePoll(s, r, { runoff = true } = {}) {
  if (r.status !== 'aberto') return;
  const result = voteResult(r);
  if (runoff && result.vencedores.length > 1 && !r.segundaRodada) {
    r.opcoes = result.vencedores.map(({ id, titulo, url, autor, botao }) => ({
      id,
      titulo,
      botao,
      ...(url ? { url } : {}),
      ...(autor ? { autor } : {}),
    }));
    r.votos = {};
    r.segundaRodada = true;
    r.encerra = s.now() + Math.min(r.duracao ?? 3600000, 86400000);
    r.sujo = true;
    s.save();
    await s.publish(r);
    return;
  }
  r.status = 'concluido';
  r.encerradoEm = s.now();
  r.sujo = true;
  if (r.tipo === 'destaques' && result.vencedores.length === 1 && result.vencedores[0].autor)
    s.achievement(result.vencedores[0].autor, 'destaque');
  s.save();
  await s.publish(r);
}

export async function execute(i, s) {
  const o = i.options;
  const sub = i.options.getSubcommand(false);
  if (sub === 'listar') return listRecords(s, i);
  if (sub === 'criar') {
    s.quota(s.data.registros, i.user.id, 3, (r) => r.tipo === 'votacao' && r.status === 'aberto');
    await s.channel('votacoes', i.guild);
    const options = o
      .getString('opcoes', true)
      .split(';')
      .map((v) => short(v, 1, 60));
    ensure(
      options.length >= 2 &&
        options.length <= 10 &&
        new Set(options.map(keyFor)).size === options.length,
      'Escolha de 2 a 10 opções diferentes, separadas por ponto e vírgula.',
    );
    const duration = durationMs(o.getString('duracao', true));
    const r = s.record('votacao', {
      criador: i.user.id,
      pergunta: o.getString('pergunta', true),
      opcoes: options.map((titulo, idx) => ({ id: String(idx), titulo, botao: idx })),
      votos: {},
      duracao: duration,
      encerra: s.now() + duration,
    });
    return s.reply(`🗳️ Votação #${publicCode(r)}: ${await s.publish(r)}`);
  }
  const r = s.lookup(o.getString('codigo', true), 'votacao');
  if (sub === 'ver') return activityCard(r);
  s.owner(i, r);
  if (['grupo', 'evento'].includes(sub)) {
    const result = voteResult(r);
    ensure(
      r.status === 'concluido' && result.vencedores.length === 1,
      'Encerre uma votação com vencedor único para criar a partida.',
    );
    const type = sub === 'grupo' ? 'grupo' : 'agenda';
    if (type === 'agenda') s.staff(i);
    ensure(
      isCommandEnabled(s.config, type),
      'A função de destino está desativada no painel do Taverneiro.',
    );
    if (r.convertido?.[type])
      return s.reply(`Esse resultado já gerou o registro #${r.convertido[type]}.`);
    const start = parseBrasilia(o.getString('horario', true), s.now()),
      winner = result.vencedores[0].titulo;
    await s.channel(type === 'grupo' ? 'grupos' : 'agenda', i.guild);
    s.quota(
      s.data.registros,
      i.user.id,
      type === 'grupo' ? 3 : 10,
      (item) => item.tipo === type && item.status === 'aberto',
    );
    const converted = s.record(
      type,
      type === 'grupo'
        ? {
            criador: i.user.id,
            jogo: winner,
            inicio: start,
            capacidade: o.getInteger('vagas', true),
            inscritos: [i.user.id],
            espera: [],
            detalhes: `Escolhido pela comunidade na votação #${publicCode(r)}.`,
          }
        : {
            criador: i.user.id,
            titulo: 'Partida: ' + winner,
            inicio: start,
            fim: start + (o.getInteger('horas') ?? 2) * 3600000,
            descricao: `Escolhido pela comunidade na votação #${publicCode(r)}: ${r.pergunta}`,
            presencas: {},
            voz: '',
          },
    );
    r.convertido ??= {};
    r.convertido[type] = converted.id;
    s.save();
    return s.reply(`✅ Resultado convertido: ${await s.publish(converted)}`);
  }
  if (sub === 'encerrar')
    await closePoll(s, r, { runoff: activityFunctionEnabled(s.config, 'votacao') });
  return s.reply(`🗳️ Votação: ${await s.publish(r)}`);
}
