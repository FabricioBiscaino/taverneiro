/** Avisos voluntários por loja/tipo. Nenhum cargo de equipe pode ser atribuído por este fluxo. */
import { PermissionFlagsBits as P } from 'discord.js';
import { assertRoleSafe, requirePermission, UserError } from './utils.js';
import { migrateUpgrades } from './upgrade-settings.js';
import { isCommandEnabled } from './command-visibility.js';
export const PROMOTION_TOPICS = {
  steam_gratis: 'Steam — resgates gratuitos',
  steam_descontos: 'Steam — descontos',
  epic_gratis: 'Epic — resgates gratuitos',
  epic_descontos: 'Epic — descontos',
};
export function promotionTopic(item) {
  return (
    (item.source === 'Epic Games' ? 'epic' : 'steam') +
    '_' +
    (item.free === true ? 'gratis' : 'descontos')
  );
}
export async function promotionPreferences(i, configStore) {
  const sub = i.options.getSubcommand(false);
  migrateUpgrades(configStore.data);
  const cfg = configStore.data.melhorias.promocoes,
    me = i.guild.members.me ?? (await i.guild.members.fetchMe());
  if (sub === 'preparar_avisos') {
    requirePermission(i, P.ManageGuild);
    if (!me.permissions.has(P.ManageRoles))
      throw new UserError('Permita Gerenciar cargos ao Taverneiro.');
    for (const [key, label] of Object.entries(PROMOTION_TOPICS)) {
      if (cfg[key]) {
        assertRoleSafe(await i.guild.roles.fetch(cfg[key]), i.guild, me);
        continue;
      }
      const role = await i.guild.roles.create({
        name: 'Avisos ' + label,
        permissions: [],
        mentionable: false,
        reason: 'Preferência voluntária de promoções',
      });
      cfg[key] = role.id;
      configStore.save();
    }
    return i.editReply(
      '✅ Cargos de avisos preparados. Cada membro pode escolher /promocoes avisos categoria receber.',
    );
  }
  const key = i.options.getString('categoria', true);
  if (!Object.hasOwn(PROMOTION_TOPICS, key)) throw new UserError('Escolha uma categoria válida.');
  const role = cfg[key] && (await i.guild.roles.fetch(cfg[key]));
  assertRoleSafe(role, i.guild, me);
  if (!me.permissions.has(P.ManageRoles))
    throw new UserError('O Taverneiro precisa de Gerenciar cargos.');
  const member = await i.guild.members.fetch(i.user.id);
  if (member.pending || member.user.bot)
    throw new UserError('Conclua as regras para escolher avisos.');
  if (i.options.getBoolean('receber', true))
    await member.roles.add(role, 'Membro optou por avisos de promoções');
  else await member.roles.remove(role, 'Membro retirou avisos de promoções');
  return i.editReply('✅ Preferência de avisos atualizada.');
}
export async function notifyPromotionBatch(channel, items, config, state, now = Date.now()) {
  if (!items.length || !isCommandEnabled(config, 'promocoes')) return;
  const cfg = config.melhorias?.promocoes;
  if (!cfg) return;
  const due = new Set(items.map(promotionTopic)),
    roles = [];
  state.data.avisosPromocoes ??= {};
  for (const key of due) {
    const id = cfg[key];
    if (!id || now - (state.data.avisosPromocoes[key] ?? 0) < cfg.intervaloAvisosMinutos * 60000)
      continue;
    const role = await channel.guild.roles.fetch(id),
      me = channel.guild.members.me ?? (await channel.guild.members.fetchMe());
    try {
      assertRoleSafe(role, channel.guild, me);
    } catch {
      continue;
    }
    if (!role.mentionable && !channel.permissionsFor(me)?.has(P.MentionEveryone)) continue;
    roles.push({ id, key });
  }
  if (!roles.length || !isCommandEnabled(config, 'promocoes')) return;
  // Reserva o intervalo antes do envio para evitar duplicar menções após reinício inesperado.
  for (const r of roles) state.data.avisosPromocoes[r.key] = now;
  state.save();
  await channel.send({
    content:
      roles.map((r) => `<@&${r.id}>`).join(' ') +
      ' — novas ofertas das categorias escolhidas foram publicadas acima.',
    allowedMentions: { parse: [], roles: roles.map((r) => r.id) },
  });
}
