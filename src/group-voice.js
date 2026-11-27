/** Salas reservadas a grupos. IDs e categoria persistidos impedem agir sobre salas alheias. */
import { ChannelType, PermissionFlagsBits as P } from 'discord.js';
import { ensure } from './activities-core.js';
export class GroupVoice {
  constructor(up) {
    this.up = up;
    this.s = up.s;
  }
  async crew(guild) {
    const ids = [];
    for (const id of this.s.cfg.cargosEquipe ?? []) {
      const role = await guild.roles.fetch(id);
      if (
        role &&
        id !== guild.id &&
        role.permissions.any([P.Administrator, P.ManageGuild, P.ManageMessages, P.ModerateMembers])
      )
        ids.push(id);
    }
    return ids;
  }
  async ensureRoom(r) {
    ensure(this.up.enabled('grupo'), 'Grupos pausados no painel.');
    if (!this.up.cfg.grupos.salas) return null;
    const s = this.s,
      guild = s.client.guilds.cache.get(s.config.guildId);
    ensure(guild, 'A comunidade está indisponível.');
    const me = guild.members.me ?? (await guild.members.fetchMe());
    ensure(
      me.permissions.has([P.ManageChannels, P.ManageRoles, P.MoveMembers]),
      'Para salas de grupos, permita ao Taverneiro Gerenciar canais, Gerenciar permissões e Mover membros.',
    );
    if (r.sala) {
      const ch = await s.client.channels.fetch(r.sala).catch((e) => {
        if (e.code === 10003) return null;
        throw e;
      });
      if (ch) {
        ensure(
          this.owned(ch, r),
          'A sala do grupo mudou de categoria ou servidor. Peça à equipe para revisar.',
        );
        return ch;
      }
      r.sala = null;
    }
    const categoryId = await s.lock('categoria-grupos', async () => {
      if (this.up.cfg.grupos.categoriaId) return this.up.cfg.grupos.categoriaId;
      ensure(this.up.enabled('grupo'), 'Grupos pausados no painel.');
      const cat = await guild.channels.create({
        name: '⚔️ GRUPOS DA TAVERNA',
        type: ChannelType.GuildCategory,
        reason: 'Categoria de salas dos grupos do Taverneiro',
      });
      this.up.cfg.grupos.categoriaId = cat.id;
      s.configStore.save();
      return cat.id;
    });
    const category = await s.client.channels.fetch(categoryId);
    ensure(
      category?.guildId === s.config.guildId && category.type === ChannelType.GuildCategory,
      'Escolha uma categoria válida para os grupos no painel.',
    );
    const allowed = new Set([r.criador, ...r.inscritos, s.client.user.id]);
    const crew = await this.crew(guild);
    const overwrites = [
      { id: s.config.guildId, deny: [P.ViewChannel, P.Connect] },
      ...Array.from(allowed, (id) => ({
        id,
        allow: [
          P.ViewChannel,
          P.Connect,
          P.Speak,
          ...(id === s.client.user.id ? [P.ManageChannels, P.ManageRoles, P.MoveMembers] : []),
        ],
      })),
      ...crew
        .filter((id) => !allowed.has(id))
        .map((id) => ({ id, allow: [P.ViewChannel, P.Connect, P.Speak] })),
    ];
    ensure(this.up.enabled('grupo'), 'Grupos pausados no painel.');
    const ch = await guild.channels.create({
      name: `🎮 ${r.jogo}`.slice(0, 90),
      type: ChannelType.GuildVoice,
      parent: categoryId,
      userLimit: r.capacidade,
      permissionOverwrites: overwrites,
      reason: 'Sala reservada aos participantes confirmados do grupo',
    });
    r.sala = ch.id;
    r.salaCategoria = categoryId;
    r.salaCriada = true;
    s.save();
    return ch;
  }
  owned(ch, r) {
    return (
      r.salaCriada &&
      ch.id === r.sala &&
      ch.guildId === this.s.config.guildId &&
      ch.type === ChannelType.GuildVoice &&
      ch.parentId === r.salaCategoria
    );
  }
  async sync(r) {
    if (!this.up.enabled('grupo') || !r.sala) return;
    const ch = await this.s.client.channels.fetch(r.sala).catch((e) => {
      if (e.code === 10003) return null;
      throw e;
    });
    if (!ch) return;
    ensure(this.owned(ch, r), 'A sala não corresponde ao grupo salvo.');
    const allowed = new Set([r.criador, ...r.inscritos]);
    const crew = new Set(await this.crew(ch.guild));
    for (const ow of ch.permissionOverwrites.cache.values())
      if (
        ow.id !== this.s.config.guildId &&
        ow.id !== this.s.client.user.id &&
        (ow.type === 1 ? !allowed.has(ow.id) : !crew.has(ow.id))
      ) {
        if (!this.up.enabled('grupo')) return;
        await ch.permissionOverwrites.delete(ow.id, 'Participante sem vaga confirmada neste grupo');
      }
    if (!this.up.enabled('grupo')) return;
    await ch.permissionOverwrites.edit(this.s.config.guildId, {
      ViewChannel: false,
      Connect: false,
    });
    for (const id of crew)
      await ch.permissionOverwrites.edit(id, { ViewChannel: true, Connect: true, Speak: true });
    for (const id of allowed)
      await ch.permissionOverwrites.edit(id, { ViewChannel: true, Connect: true, Speak: true });
    for (const member of ch.members.values())
      if (
        !member.user.bot &&
        !allowed.has(member.id) &&
        !member.permissions.has(P.Administrator) &&
        ![...crew].some((id) => member.roles.cache.has(id))
      )
        await member.voice.disconnect('Vaga não confirmada neste grupo');
    if (!this.up.enabled('grupo')) return;
    await ch.setUserLimit(r.capacidade);
    return ch;
  }
  async move(r, id) {
    const ch = await this.ensureRoom(r);
    if (!ch) return 'Sala de voz desativada no painel.';
    await this.sync(r);
    const guild = ch.guild,
      member = await guild.members.fetch(id);
    ensure(
      this.up.enabled('grupo') &&
        r.inscritos.includes(id) &&
        ['aberto', 'em_jogo'].includes(r.status),
      'A vaga ou a função mudou antes da movimentação.',
    );
    if (!member.voice.channelId)
      return `Sua vaga está confirmada. Entre em <#${ch.id}> ou na sala de espera para ser movido.`;
    ensure(
      ch.permissionsFor(member)?.has([P.ViewChannel, P.Connect]),
      'A vaga está confirmada, mas falta acesso à sala. Avise a equipe.',
    );
    await member.voice.setChannel(ch, 'Participante aceitou a vaga no grupo');
    return `Vaga confirmada. Você foi movido para <#${ch.id}>.`;
  }
  async cleanup(r) {
    if (!this.up.enabled('grupo') || !r.sala || !['concluido', 'cancelado'].includes(r.status))
      return;
    const ch = await this.s.client.channels.fetch(r.sala).catch((e) => {
      if (e.code === 10003) return null;
      throw e;
    });
    if (!ch) {
      r.sala = null;
      this.s.save();
      return;
    }
    if (!this.owned(ch, r) || ch.members.some((m) => !m.user.bot)) return;
    if (!this.up.enabled('grupo')) return;
    await ch.delete('Grupo encerrado e sala sem participantes humanos');
    r.sala = null;
    r.sujo = true;
    this.s.save();
  }
}
