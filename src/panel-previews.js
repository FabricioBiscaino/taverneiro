import { activityCard } from './activities-cards.js';
import { welcomeEmbed, farewellEmbed, panel } from './community.js';
import { offerEmbed } from './steam.js';
import { auditCard } from './audit-format.js';
import { streamerCard } from './streamer-cards.js';
/** Prévias locais com dados demonstrativos; nunca envia mensagens ao Discord. */
import { EmbedBuilder } from 'discord.js';
import {
  MESSAGE_TEMPLATES,
  decorateEmbed,
  messageText,
  withPresentation,
} from './message-templates.js';
import { renderRanking } from './xp-images.js';
import { renderQuizRanking } from './quiz-images.js';
export async function previewMessage(id, settings) {
  const template = MESSAGE_TEMPLATES.find((t) => t.id === id);
  if (!template) throw Error('Escolha um modelo de mensagem válido.');
  return withPresentation(settings, async () => {
    if (template.kind === 'image') {
      const rows = [
        { id: '1', nome: 'Aventureiro de exemplo', total: 25000, mensal: 1500, pontos: 30 },
      ];
      const image =
        id === 'imagem_xp'
          ? await renderRanking({ rows, fetchAvatar: async () => null })
          : await renderQuizRanking({ rows, mes: '2026-11', fetchAvatar: async () => null });
      return {
        imagem: 'data:image/png;base64,' + image.toString('base64'),
        nota: 'Prévia local com pontuação fictícia. Imagens usam as substituições de rótulos, mantendo o desenho e os números.',
      };
    }
    const member = {
      id: '111111111111111111',
      displayName: 'Aventureiro de exemplo',
      user: { username: 'aventureiro_exemplo' },
      guild: { memberCount: 42 },
      joinedTimestamp: Date.now(),
    };
    const sampleConfig = {
      guildId: '222222222222222222',
      canais: {
        regras: '333333333333333333',
        apresentacoes: '444444444444444444',
        comandos: '555555555555555555',
        musica: '666666666666666666',
      },
    };
    let real;
    if (id.startsWith('atividade_')) {
      const r = {
        id: '1',
        codigo: '1',
        tipo: id.slice(10),
        criador: member.id,
        guildId: sampleConfig.guildId,
        status: 'aberto',
        titulo: 'Noite de aventuras',
        jogo: 'Terraria',
        inicio: Date.now() + 3600000,
        fim: Date.now() + 7200000,
        encerra: Date.now() + 600000,
        capacidade: 4,
        inscritos: [member.id],
        espera: [],
        presencas: { [member.id]: 'sim' },
        regras: 'Respeite os participantes e confirme os resultados.',
        detalhes: 'Uma partida cooperativa com amigos.',
        descricao: 'Encontro de exemplo para a comunidade.',
        opcoes: [
          { id: '1', titulo: 'Terraria' },
          { id: '2', titulo: 'Valheim' },
        ],
        votos: {},
        fase:'indicacoes',jogos:[{id:'1',titulo:'Terraria',autor:member.id},{id:'2',titulo:'Valheim',autor:member.id}],tenho:{[member.id]:['1']},interessados:{[member.id]:['1']},candidatos:[],
        respostas: {},
        mes: '2026-11',
        itens: [],
        ofertas: [],
        faixas: [{ title: 'Canção da Taverna' }],
        playlistId: '1',
        playlistCodigo: '1',
        assunto: 'Atendimento privado',
        pergunta: {
          texto: 'Qual jogo vamos explorar?',
          alternativas: ['Terraria', 'Valheim', 'Stardew Valley', 'Minecraft'],
          correta: 0,
          dificuldade: 'medio',
          categoria: 'geral',
        },
      };
      if (r.tipo === 'instrucoes') {
        r.titulo = '🎂 Celebrações da Taverna';
        r.descricao =
          'Cadastre dia e mês com /aniversario cadastrar para receber uma homenagem. A participação é voluntária.';
      }
      if (['votacao', 'destaques'].includes(r.tipo)) r.pergunta = 'Qual será a próxima partida?';
      real = activityCard(r);
    } else if (id === 'boas_vindas') real = { embeds: [welcomeEmbed(member, sampleConfig)] };
    else if (id === 'despedidas') real = { embeds: [farewellEmbed(member)] };
    else if (id === 'balcao') real = panel(sampleConfig);
    else if (id === 'promocoes')
      real = {
        embeds: [
          offerEmbed({
            title: 'Jogo de exemplo',
            source: 'Epic Games',
            price: 'Grátis',
            free: true,
            end: '<t:1796500800:f>',
            url: 'https://store.epicgames.com/pt-BR/',
          }),
        ],
      };
    else if (id === 'auditoria')
      real = {
        embeds: [
          auditCard('Mensagem excluída', 'Mensagem removida do canal de exemplo.', [
            { name: 'Autor', value: 'Aventureiro de exemplo' },
            { name: 'Conteúdo', value: 'Texto fictício preservado para análise.' },
          ]),
        ],
      };
    else if (id === 'streamers')
      real = streamerCard(member, [
        {
          plataforma: 'twitch',
          url: 'https://www.twitch.tv/exemplo',
          estado: { live: true, titulo: 'Aventuras no Norte', jogo: 'Terraria' },
        },
      ]);
    if (real)
      return {
        card: real.embeds[0].toJSON(),
        botoes: (real.components ?? [])
          .flatMap((row) => (row.toJSON?.() ?? row).components ?? [])
          .map((c) => c.label ?? c.placeholder ?? 'Controle demonstrativo'),
        nota: 'Prévia gerada pela função real com dados fictícios. Os botões abaixo são demonstrativos e não executam ações.',
      };
    const variables = {
      usuario: '@Aventureiro',
      username: 'aventureiro_exemplo',
      jogo: 'Terraria',
      horario: 'Sábado, às 20h',
      codigo: '1',
    };
    const original = `**Exemplo de ${template.label}**\n\nParticipante: @Aventureiro\nJogo: Terraria\nHorário: sábado às 20h\n\nEsta é uma demonstração local. Os dados e controles reais continuam sendo gerados pela função.`;
    if (template.kind === 'text')
      return {
        texto: messageText(id, '🐉 Tocando: **Música de exemplo** • 3:20', variables),
        nota: 'A prévia não toca áudio nem publica no canal.',
      };
    return {
      card: decorateEmbed(
        new EmbedBuilder()
          .setTitle(template.label)
          .setDescription(original)
          .setFooter({ text: 'Taverna do Norte' })
          .addFields({ name: 'Participantes', value: 'Aventureiro de exemplo' }),
        id,
        variables,
      ).toJSON(),
      nota: 'Dados demonstrativos. Botões, fotos de membros, anexos e campos operacionais são preservados na publicação real.',
    };
  });
}
