/**
 * Comando /mesa: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { ChannelType } from 'discord.js';
import { command } from '../command-builders.js';

const target = (builder) =>
  builder.addChannelOption((option) =>
    option
      .setName('canal')
      .setDescription('Sua mesa; por padrão, a sala onde está ou sua única mesa')
      .addChannelTypes(ChannelType.GuildVoice),
  );
const seconds = (option) =>
  option
    .setName('segundos')
    .setDescription('Tempo vazio até apagar: de 0 a 86400 segundos')
    .setMinValue(0)
    .setMaxValue(86400);
export const data = command('mesa', 'Crie e controle mesas de voz temporárias da Taverna.')
  .addSubcommand((s) =>
    s.setName('preparar').setDescription('Equipe: crie a categoria e a entrada Criar mesa.'),
  )
  .addSubcommand((s) =>
    s
      .setName('diagnostico')
      .setDescription('Equipe: confira ativação, canais e permissões reais das mesas.'),
  )
  .addSubcommand((s) =>
    s
      .setName('configurar')
      .setDescription('Equipe: configure entrada, limites e prazo de exclusão em segundos.')
      .addBooleanOption((o) =>
        o.setName('ativo').setDescription('Ativar ou pausar a criação e a limpeza'),
      )
      .addChannelOption((o) =>
        o
          .setName('categoria')
          .setDescription('Categoria pública para criar as mesas')
          .addChannelTypes(ChannelType.GuildCategory),
      )
      .addChannelOption((o) =>
        o
          .setName('entrada')
          .setDescription('Canal de voz fixo: entre nele para criar uma mesa')
          .addChannelTypes(ChannelType.GuildVoice),
      )
      .addIntegerOption(seconds)
      .addIntegerOption((o) =>
        o
          .setName('limite')
          .setDescription('Máximo de mesas simultâneas: 1 a 50')
          .setMinValue(1)
          .setMaxValue(50),
      )
      .addIntegerOption((o) =>
        o
          .setName('por_membro')
          .setDescription('Máximo por membro: 1 a 5; equipe pode organizar mais')
          .setMinValue(1)
          .setMaxValue(5),
      )
      .addIntegerOption((o) =>
        o
          .setName('vagas')
          .setDescription('Vagas iniciais: 0 a 99; 0 sem limite')
          .setMinValue(0)
          .setMaxValue(99),
      ),
  )
  .addSubcommand((s) =>
    s
      .setName('criar')
      .setDescription('Crie uma mesa; entre em voz antes de executar.')
      .addStringOption((o) =>
        o
          .setName('modelo')
          .setAutocomplete(true)
          .setDescription('Identificador do modelo cadastrado no painel')
          .setMaxLength(29),
      )
      .addStringOption((o) =>
        o.setName('nome').setDescription('Nome do jogo ou da mesa').setMaxLength(70),
      )
      .addIntegerOption((o) =>
        o.setName('vagas').setDescription('0 sem limite; até 99').setMinValue(0).setMaxValue(99),
      )
      .addStringOption((o) =>
        o
          .setName('origem')
          .setDescription('Vincular uma atividade e reservar entrada aos participantes')
          .addChoices(
            { name: 'Grupo', value: 'grupo' },
            { name: 'Agenda', value: 'agenda' },
            { name: 'Campeonato', value: 'campeonato' },
          ),
      )
      .addStringOption((o) =>
        o.setName('codigo').setDescription('Código da atividade escolhida').setMaxLength(9),
      )
      .addStringOption((o) =>
        o
          .setName('confronto')
          .setDescription('Para campeonato: confronto como R1M1')
          .setMaxLength(12),
      ),
  )
  .addSubcommand((s) => target(s.setName('ver').setDescription('Veja sua mesa e os controles.')))
  .addSubcommand((s) =>
    target(
      s
        .setName('nome')
        .setDescription('Altere o nome da sua mesa.')
        .addStringOption((o) =>
          o.setName('nome').setDescription('Novo nome').setRequired(true).setMaxLength(70),
        ),
    ),
  )
  .addSubcommand((s) =>
    target(
      s
        .setName('vagas')
        .setDescription('Altere o limite da sua mesa.')
        .addIntegerOption((o) =>
          o
            .setName('quantidade')
            .setDescription('0 sem limite; até 99')
            .setRequired(true)
            .setMinValue(0)
            .setMaxValue(99),
        ),
    ),
  )
  .addSubcommand((s) =>
    target(
      s.setName('trancar').setDescription('Bloqueie novas entradas; a sala continua visível.'),
    ),
  )
  .addSubcommand((s) =>
    target(s.setName('liberar').setDescription('Libere a entrada na sua mesa.')),
  )
  .addSubcommand((s) =>
    target(
      s
        .setName('permitir')
        .setDescription('Permita que um membro entre na sua mesa.')
        .addUserOption((o) =>
          o.setName('membro').setDescription('Pessoa autorizada a entrar').setRequired(true),
        ),
    ),
  )
  .addSubcommand((s) =>
    target(
      s
        .setName('transferir')
        .setDescription('Transfira a responsabilidade a alguém da sala.')
        .addUserOption((o) =>
          o
            .setName('membro')
            .setDescription('Novo responsável, conectado à mesa')
            .setRequired(true),
        ),
    ),
  )
  .addSubcommand((s) =>
    target(
      s
        .setName('retirar')
        .setDescription('Retire um participante da sua mesa; a equipe recebe registro.')
        .addUserOption((o) =>
          o.setName('membro').setDescription('Participante conectado à mesa').setRequired(true),
        ),
    ),
  );

export const activity = false;
export async function execute(i, { services }) {
  const service = services.mesas,
    o = i.options,
    sub = o.getSubcommand();
  if (sub === 'preparar') return i.editReply(await service.prepare(i));
  if (sub === 'diagnostico') return i.editReply(await service.diagnose(i));
  if (sub === 'configurar') {
    const patch = {};
    for (const [name, key, getter] of [
      ['ativo', 'ativo', 'getBoolean'],
      ['segundos', 'apagarAposSegundos', 'getInteger'],
      ['limite', 'limiteSalas', 'getInteger'],
      ['por_membro', 'limitePorMembro', 'getInteger'],
      ['vagas', 'vagasPadrao', 'getInteger'],
    ]) {
      const value = o[getter](name);
      if (value != null) patch[key] = value;
    }
    for (const [name, key] of [
      ['categoria', 'categoriaId'],
      ['entrada', 'entradaId'],
    ]) {
      const channel = o.getChannel(name);
      if (channel) patch[key] = channel.id;
    }
    return i.editReply(await service.configure(i, patch));
  }
  if (sub === 'criar') {
    const modelId = o.getString('modelo'),
      model = service.config.melhorias?.mesas.modelos.find((t) => t.id === modelId);
    if (modelId && !model)
      throw new (await import('../utils.js')).UserError(
        'Modelo não encontrado. Consulte a equipe.',
      );
    const member = await service.member(i),
      row = await service.create(member, {
        nome: o.getString('nome') ?? model?.nome.replaceAll('{membro}', member.displayName),
        vagas: o.getInteger('vagas') ?? model?.vagas,
        origem: o.getString('origem'),
        codigo: o.getString('codigo'),
        confronto: o.getString('confronto'),
      });
    return i.editReply(service.card(row));
  }
  return i.editReply(
    await service.control(i, sub, {
      canal: o.getChannel('canal')?.id,
      nome: o.getString('nome'),
      vagas: o.getInteger('quantidade'),
      membro: o.getUser('membro')?.id,
    }),
  );
}
