import { publicCode } from '../activity-codes.js';
/**
 * Comando /agenda: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import {
  ChannelType,
  GuildScheduledEventPrivacyLevel as V,
  GuildScheduledEventStatus as S,
} from 'discord.js';
import { cmd, sub, str, num, bool, code, when } from '../command-builders.js';
import { parseBrasilia, ensure } from '../activities-core.js';
import {
  agendaEntityType,
  validateAgendaChannel,
  validateAgendaNativePermissions,
} from '../agenda-channels.js';
import { activityCard } from '../activities-cards.js';
import { listRecords } from '../activity-records.js';

export const data = cmd('agenda', 'Acompanhe a programação e confirme presença nos eventos.');
sub(data, 'criar', 'Equipe: programe uma atividade da Taverna.', (s) =>
  bool(
    num(
      str(
        when(str(s, 'titulo', 'Nome da atividade')),
        'descricao',
        'Jogo, regras e informações',
        true,
        800,
      ),
      'horas',
      'Duração do evento em horas',
      1,
      24,
      false,
    ).addChannelOption((o) =>
      o
        .setName('voz')
        .setDescription('Canal público de voz ou palco do evento, se houver')
        .addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice),
    ),
    'discord',
    'Criar também um evento nativo do Discord',
  ),
);
for (const action of ['ver', 'publicar', 'cancelar', 'encerrar'])
  sub(
    data,
    action,
    `${action === 'ver' ? 'Consulte' : 'Organizador: ' + action} a atividade.`,
    code,
  );
sub(data, 'listar', 'Consulte a programação e seus códigos.');

sub(data, 'recorrencia', 'Organizador: repita com confirmações próprias.', (s) =>
  code(s).addStringOption((o) =>
    o
      .setName('intervalo')
      .setDescription('Frequência da série')
      .setRequired(true)
      .addChoices(
        { name: 'Semanal', value: 'semanal' },
        { name: 'Quinzenal', value: 'quinzenal' },
        { name: 'Mensal', value: 'mensal' },
      ),
  ),
);
sub(data, 'parar_recorrencia', 'Pare a série; edições publicadas permanecem.', code);
sub(data, 'bonus', 'Equipe: revise a presença real e o bônus de XP.', (s) =>
  num(
    str(code(s), 'participantes', 'Mencione quem realmente participou', true, 700),
    'pontos',
    'Bônus por pessoa, sujeito ao limite do painel',
    1,
    10000,
    false,
  ),
);
export const activity = true;

async function nativeStatus(i, r, canceled) {
  if (!r.eventoDiscord) return;
  const event = await i.guild.scheduledEvents.fetch(r.eventoDiscord);
  if ([S.Completed, S.Canceled].includes(event.status)) return;
  await event.setStatus(
    event.status === S.Active ? S.Completed : canceled ? S.Canceled : S.Canceled,
    'Alteração da atividade pelo organizador',
  );
}

export async function execute(i, s) {
  const o = i.options;
  const sub = i.options.getSubcommand(false);
  const extension = await s.upgrades?.features.command(i);
  if (extension !== undefined) return extension;
  if (sub === 'listar') return listRecords(s, i);
  if (sub === 'criar') {
    s.staff(i);
    s.quota(s.data.registros, i.user.id, 10, (r) => r.tipo === 'agenda' && r.status === 'aberto');
    await s.channel('agenda', i.guild);
    const start = parseBrasilia(o.getString('horario', true), s.now()),
      voice = o.getChannel('voz'),
      useDiscord = o.getBoolean('discord') ?? false,
      me = i.guild.members.me ?? (await i.guild.members.fetchMe());
    if (voice) validateAgendaChannel(voice, i.guild, i.member);
    if (useDiscord) validateAgendaNativePermissions(voice, me);
    const r = s.record('agenda', {
      criador: i.user.id,
      titulo: o.getString('titulo', true),
      descricao: o.getString('descricao', true),
      inicio: start,
      fim: start + (o.getInteger('horas') ?? 2) * 3600000,
      voz: voice?.id ?? '',
      palco: voice?.type === ChannelType.GuildStageVoice,
      presencas: {},
      ...(useDiscord ? { status: 'rascunho' } : {}),
    });
    if (useDiscord) {
      const event = await i.guild.scheduledEvents.create({
        name: r.titulo,
        description: r.descricao,
        scheduledStartTime: r.inicio,
        scheduledEndTime: r.fim,
        privacyLevel: V.GuildOnly,
        entityType: agendaEntityType(voice),
        ...(voice
          ? { channel: voice.id }
          : { entityMetadata: { location: 'Taverna do Norte • consulte o canal da agenda' } }),
        reason: 'Evento criado pela equipe na Agenda da Taverna',
      });
      r.eventoDiscord = event.id;
      r.status = 'aberto';
      s.save();
    }
    return s.reply(`📅 Atividade #${publicCode(r)}: ${await s.publish(r)}`);
  }
  const r = s.lookup(o.getString('codigo', true), 'agenda');
  if (sub === 'ver') return activityCard(r);
  s.owner(i, r);
  ensure(
    r.status !== 'rascunho',
    'A integração nativa não concluiu este rascunho. Crie outra atividade depois de conferir /diagnostico.',
  );
  if (['cancelar', 'encerrar'].includes(sub)) {
    ensure(r.status === 'aberto', 'Esta atividade já foi encerrada.');
    await nativeStatus(i, r, sub === 'cancelar');
    r.status = sub === 'cancelar' ? 'cancelado' : 'concluido';
    r.encerradoEm = s.now();
  }
  r.sujo = true;
  s.save();
  return s.reply(`📅 Atividade atualizada: ${await s.publish(r)}`);
}
