/** Conteúdo de mensagens para auditoria privada; nunca atribui autoria da exclusão por aproximação. */
import { escapeMarkdown, PermissionFlagsBits as P } from 'discord.js';
import { auditCard, auditText, userInfo, when } from './audit-format.js';

const escapedBody = (text) => escapeMarkdown(String(text).replace(/@/g, '@\u200b'));
const body = (text) => escapedBody(text).slice(0, 2500);
export function privateAuditDestination(channel, config = {}) {
  const everyone = channel?.guild?.roles?.everyone;
  if (!everyone || channel.permissionsFor?.(everyone)?.has(P.ViewChannel) !== false) return false;
  const staff = [
    P.Administrator,
    P.ManageGuild,
    P.ViewAuditLog,
    P.ModerateMembers,
    P.ManageMessages,
  ];
  for (const role of channel.guild.roles.cache?.values() ?? []) {
    if (role.id === everyone.id || role.id === channel.guild.members?.me?.roles?.botRole?.id)
      continue;
    if (
      channel.permissionsFor(role)?.has(P.ViewChannel) &&
      !role.permissions?.any(staff) &&
      !config.atividades?.cargosEquipe?.includes(role.id)
    ) {
      // Cargos gerenciados do próprio Taverneiro não concedem acesso a membros comuns.
      if (!role.tags?.botId || role.tags.botId !== channel.guild.members?.me?.id) return false;
    }
  }
  for (const overwrite of channel.permissionOverwrites?.cache?.values() ?? []) {
    if (
      overwrite.type !== 1 ||
      !overwrite.allow.has(P.ViewChannel) ||
      [channel.guild.ownerId, channel.guild.members?.me?.id].includes(overwrite.id)
    )
      continue;
    const member = channel.guild.members?.cache?.get(overwrite.id);
    if (
      !member?.permissions?.any(staff) &&
      !config.atividades?.cargosEquipe?.some((id) => member?.roles?.cache?.has(id))
    )
      return false;
  }
  return true;
}
export function messageEvidence(
  snapshot,
  { before = null, files = [], bulk = false, deleted = true, contentEnabled = true } = {},
) {
  const s = snapshot;
  const fields = [
    { name: '✍️ Autor da mensagem', value: userInfo(s.author), inline: true },
    {
      name: '📍 Canal de origem',
      value: `<#${s.channelId}>\nID: \`${s.channelId}\``,
      inline: true,
    },
    { name: '🕒 Mensagem enviada em', value: when(s.created), inline: true },
    {
      name: deleted ? '🗑️ Exclusão observada em' : '✏️ Edição observada em',
      value: when(s.deletedAt ?? s.observed ?? Date.now()),
      inline: true,
    },
    {
      name: 'Referência da mensagem',
      value: `ID: \`${s.id}\`${deleted ? '' : `\n[Abrir mensagem](https://discord.com/channels/${s.guildId}/${s.channelId}/${s.id})`}`,
    },
  ];
  const available = s.contentKnown
    ? s.content
      ? body(s.content)
      : 'A mensagem não tinha texto.'
    : 'Texto indisponível: não foi recebido/preservado pelo Taverneiro antes desta ação.';
  const title = deleted
    ? bulk
      ? 'Mensagem excluída em lote'
      : 'Mensagem excluída'
    : 'Mensagem editada';
  const description = deleted
    ? 'Registro para análise da equipe. O conteúdo abaixo corresponde à cópia recebida pelo Taverneiro; a mensagem original foi excluída.'
    : 'Compare o conteúdo recebido antes e depois da edição. Anexos removidos aparecem entre os arquivos preservados, quando disponíveis.';
  const card = auditCard(title, description, fields);
  if (before)
    card.addFields({
      name: '📝 Texto anterior',
      value: before.contentKnown
        ? before.content
          ? body(before.content).slice(0, 1024)
          : 'Sem texto.'
        : 'Versão anterior indisponível.',
    });
  // Até três campos permitem ler mensagens longas sem exceder 1024 caracteres por campo.
  for (let i = 0; i < available.length; i += 1000)
    card.addFields({
      name: i
        ? '📝 Conteúdo — continuação'
        : deleted
          ? '📝 Conteúdo excluído'
          : '📝 Conteúdo após a edição',
      value: available.slice(i, i + 1000),
    });
  if (s.attachments.length)
    card.addFields({
      name: `📎 Anexos (${s.attachments.length})`,
      value: s.attachments
        .map(
          (a) =>
            `• ${auditText(a.name).slice(0, 120)} • ${(a.size / 1024 / 1024).toFixed(2)} MiB • ${auditText(a.type || 'tipo não informado')}\n${a.status === 'preservado' ? 'Cópia preservada para análise.' : `Cópia indisponível: ${auditText(a.status)}.`}`,
        )
        .join('\n')
        .slice(0, 1000),
    });
  if (s.stickers?.length)
    card.addFields({
      name: 'Figurinhas',
      value: s.stickers
        .map((a) => auditText(a))
        .join(', ')
        .slice(0, 1000),
    });
  if (!s.content && s.embeds?.length)
    card.addFields({
      name: 'Prévia recebida na mensagem',
      value:
        s.embeds
          .map((e) => body([e.title, e.description].filter(Boolean).join(' — ')))
          .join('\n')
          .slice(0, 600) || 'Prévia sem texto recuperável.',
    });
  card.addFields({
    name: 'Quem excluiu',
    value: deleted
      ? 'O evento de exclusão não identifica o responsável. Ações confirmadas da moderação aparecem no registro administrativo do Discord.'
      : 'A edição da mensagem não identifica quem removeu cada anexo separadamente.',
  });
  if (!contentEnabled)
    card.addFields({
      name: '⚠️ Conteúdo limitado pelo Discord',
      value:
        'Habilite Message Content Intent em Developer Portal → Bot e confirme essa habilitação no painel → Auditoria. Reinicie o Taverneiro.',
    });
  // O texto integral acompanha o registro se não couber na leitura resumida do card.
  const attachments = files.map((f) => ({ attachment: f.attachment, name: f.name }));
  if (
    escapedBody(s.content ?? '').length > 2500 ||
    escapedBody(before?.content ?? '').length > 1024
  )
    attachments.push({
      attachment: Buffer.from(
        before ? `ANTES\n${before.content ?? ''}\n\nDEPOIS\n${s.content}` : s.content,
        'utf8',
      ),
      name: `mensagem-${s.id}.txt`,
    });
  const chunks = [[]];
  let size = 0;
  for (const f of attachments) {
    if (chunks.at(-1).length >= 10 || size + f.attachment.length > 20 * 1024 * 1024) {
      chunks.push([]);
      size = 0;
    }
    chunks.at(-1).push(f);
    size += f.attachment.length;
  }
  // Limite agregado do Discord: conteúdo muito extenso continua integral no TXT anexo.
  let budget = 5100 - (card.data.title?.length ?? 0) - (card.data.description?.length ?? 0);
  card.setFields(
    (card.data.fields ?? []).flatMap((field) => {
      if (budget < field.name.length + 20) return [];
      const value = field.value.slice(0, Math.min(1024, budget - field.name.length));
      budget -= field.name.length + value.length;
      return [{ ...field, value }];
    }),
  );
  return chunks.map((batch, index) => {
    const current =
      index === 0
        ? card
        : auditCard(
            `${title} — anexos ${index + 1}`,
            `Mensagem: \`${s.id}\` • origem: <#${s.channelId}>\nContinuação dos arquivos preservados.`,
          );
    const image = files.find(
      (f) => f.type.startsWith('image/') && batch.some((a) => a.name === f.name),
    );
    if (image) current.setImage(`attachment://${image.name}`);
    return { card: current, files: batch };
  });
}
