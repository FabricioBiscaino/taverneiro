/**
 * Construção das definições de comandos do Discord.
 * Novos comandos devem usar o mesmo padrão de servidor, descrição e permissões.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { SlashCommandBuilder, ChannelType } from 'discord.js';

export const textChannels = [ChannelType.GuildText, ChannelType.GuildAnnouncement];
export const command = (name, description) =>
  new SlashCommandBuilder().setName(name).setDescription(description).setDMPermission(false);
export const reason = (option) =>
  option.setName('motivo').setDescription('Motivo da ação').setRequired(true).setMaxLength(300);
export const user = (option) =>
  option.setName('membro').setDescription('Membro da comunidade').setRequired(true);

export const cmd = command;
export const sub = (builder, name, description, configure = (s) => s) =>
  builder.addSubcommand((s) => configure(s.setName(name).setDescription(description)));
export const str = (s, name, description, required = true, max = 200) =>
  s.addStringOption((o) =>
    o.setName(name).setDescription(description).setRequired(required).setMaxLength(max),
  );
export const num = (s, name, description, min, max, required = true) =>
  s.addIntegerOption((o) =>
    o
      .setName(name)
      .setDescription(description)
      .setMinValue(min)
      .setMaxValue(max)
      .setRequired(required),
  );
export const bool = (s, name, description) =>
  s.addBooleanOption((o) => o.setName(name).setDescription(description));
export const member = (s, name = 'membro', required = true) =>
  s.addUserOption((o) => o.setName(name).setDescription('Pessoa da Taverna').setRequired(required));
export const code = (s) => str(s, 'codigo', 'Código exibido pelo Taverneiro', true, 16);
export const when = (s) => str(s, 'horario', 'Brasília: AAAA-MM-DD HH:MM', true, 16);
