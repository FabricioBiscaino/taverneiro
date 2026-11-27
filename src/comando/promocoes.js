/**
 * Comando /promocoes: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { PROMOTION_TOPICS, promotionPreferences } from '../promotion-notifications.js';
import { PermissionFlagsBits as P } from 'discord.js';
import { command } from '../command-builders.js';
import { requirePermission } from '../utils.js';
import { offers, offerEmbed } from '../steam.js';

export const data = command('promocoes', 'Consulte ou configure ofertas da Steam e Epic Games.')
  .addSubcommand((s) => s.setName('ver').setDescription('Veja até cinco ofertas atuais.'))
  .addSubcommand((s) =>
    s.setName('verificar').setDescription('Equipe: publique novas ofertas no canal configurado.'),
  )
  .addSubcommand((s) =>
    s
      .setName('configurar')
      .setDescription('Equipe: ajuste as notificações automáticas.')
      .addBooleanOption((o) => o.setName('ativo').setDescription('Ativar avisos automáticos'))
      .addIntegerOption((o) =>
        o
          .setName('desconto')
          .setDescription('Desconto mínimo em porcentagem')
          .setMinValue(1)
          .setMaxValue(100),
      )
      .addIntegerOption((o) =>
        o
          .setName('intervalo')
          .setDescription('Intervalo de consulta em minutos')
          .setMinValue(5)
          .setMaxValue(1440),
      )
      .addBooleanOption((o) =>
        o.setName('gratuitos').setDescription('Incluir resgates gratuitos da Steam e Epic Games'),
      )
      .addBooleanOption((o) => o.setName('steam').setDescription('Consultar ofertas da Steam'))
      .addBooleanOption((o) =>
        o
          .setName('epic')
          .setDescription('Consultar promoções selecionadas e jogos gratuitos da Epic Games'),
      ),
  );

data.addSubcommand((s) =>
  s
    .setName('preparar_avisos')
    .setDescription('Equipe: crie os cargos voluntários por loja e tipo.'),
);
data.addSubcommand((s) =>
  s
    .setName('avisos')
    .setDescription('Escolha os avisos que deseja receber.')
    .addStringOption((o) =>
      o
        .setName('categoria')
        .setDescription('Loja e tipo de promoção')
        .setRequired(true)
        .addChoices(...Object.entries(PROMOTION_TOPICS).map(([value, name]) => ({ name, value }))),
    )
    .addBooleanOption((o) =>
      o.setName('receber').setDescription('Receber avisos desta categoria').setRequired(true),
    ),
);
export const activity = false;

export async function postOffers(i, config) {
  let partial = false;
  const items = (
    await offers(config.promocoes, () => {
      partial = true;
    })
  ).slice(0, 5);
  const warning = partial ? '⚠️ Uma das fontes está indisponível; a consulta está parcial. ' : '';
  return i.editReply(
    items.length
      ? { content: warning || null, embeds: items.map(offerEmbed) }
      : {
          content:
            warning +
            'Não encontrei ofertas com os filtros atuais. Confira as lojas ativadas e tente novamente mais tarde.',
        },
  );
}

export async function execute(i, context) {
  const { configStore, services } = context;
  const { promotions } = services;
  const cfg = () => configStore.data;
  const o = i.options;
  const sub = i.options.getSubcommand(false);
  if (['avisos', 'preparar_avisos'].includes(sub)) return promotionPreferences(i, configStore);
  if (sub === 'ver') return postOffers(i, cfg());
  requirePermission(i, P.ManageGuild);
  if (sub === 'verificar') {
    const result = await promotions.poll(true);
    return i.editReply(
      result.ocupado
        ? 'Já existe uma consulta em andamento.'
        : `🏷️ Consulta concluída: ${result.enviados} aviso(s) novo(s) enviado(s). Ofertas já anunciadas não foram repetidas.${result.fontesIndisponiveis ? ' ⚠️ Uma das fontes está indisponível; a consulta está parcial.' : ''}`,
    );
  }
  const fields = {
    ativo: 'ativo',
    desconto: 'descontoMinimo',
    intervalo: 'intervaloMinutos',
    gratuitos: 'gratuitos',
    steam: 'steam',
    epic: 'epic',
  };
  for (const [option, key] of Object.entries(fields)) {
    const value = o.get(option)?.value;
    if (value !== undefined) cfg().promocoes[key] = value;
  }
  configStore.save();
  promotions.stop();
  promotions.start();
  return i.editReply('✅ Preferências de promoções salvas. O novo intervalo começa agora.');
}
