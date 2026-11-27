/**
 * Comando /musica: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { EmbedBuilder } from 'discord.js';
import { command } from '../command-builders.js';

export const data = command('musica', 'Toque e controle músicas na Mesa do Bardo.')
  .addSubcommand((s) =>
    s
      .setName('tocar')
      .setDescription('Adicione um nome, link do YouTube ou anexo de áudio.')
      .addStringOption((o) =>
        o
          .setName('busca')
          .setDescription('Nome da música ou link')
          .setRequired(true)
          .setMaxLength(500),
      ),
  )
  .addSubcommand((s) =>
    s.setName('fila').setDescription('Veja a música atual e os próximos pedidos.'),
  )
  .addSubcommand((s) => s.setName('pausar').setDescription('Pause a música.'))
  .addSubcommand((s) => s.setName('continuar').setDescription('Retome a música.'))
  .addSubcommand((s) => s.setName('pular').setDescription('Passe para a próxima música.'))
  .addSubcommand((s) => s.setName('parar').setDescription('Limpe a fila e desconecte o bot.'))
  .addSubcommand((s) =>
    s
      .setName('volume')
      .setDescription('Ajuste o volume.')
      .addIntegerOption((o) =>
        o
          .setName('nivel')
          .setDescription('Volume de 1 a 100')
          .setMinValue(1)
          .setMaxValue(100)
          .setRequired(true),
      ),
  )
  .addSubcommand((s) =>
    s
      .setName('repetir')
      .setDescription('Repita a música atual.')
      .addBooleanOption((o) =>
        o.setName('ativo').setDescription('Ativar repetição').setRequired(true),
      ),
  )
  .addSubcommand((s) => s.setName('embaralhar').setDescription('Embaralhe os próximos pedidos.'));

export const activity = false;

export async function execute(i, context) {
  const { services } = context;
  const { music } = services;
  const o = i.options;
  const sub = i.options.getSubcommand(false);
  const result =
    sub === 'tocar'
      ? await music.add(i, o.getString('busca', true))
      : await music.control(i, sub, o.getInteger('nivel') ?? o.getBoolean('ativo'));
  return i.editReply(result instanceof EmbedBuilder ? { embeds: [result] } : { content: result });
}
