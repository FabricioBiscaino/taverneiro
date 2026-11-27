import { quizProfileText } from '../quiz-learning.js';
/**
 * Comando /quiz: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { QUIZ_CATEGORIES } from '../upgrade-settings.js';
import { selectQuizQuestion, questionDifficulty } from '../quiz-settings.js';
import { seasonLabel } from '../card-text.js';
import { cmd, sub, num, bool } from '../command-builders.js';
import { ensure, shuffled } from '../activities-core.js';
import { mention } from '../activities-cards.js';
import { xpMonth } from '../xp.js';

export const data = cmd('quiz', 'Participe do Desafio do Bardo e consulte sua temporada.');
sub(data, 'iniciar', 'Equipe: publique uma pergunta temática agora.', (s) =>
  s.addStringOption((o) =>
    o
      .setName('categoria')
      .setDescription('Categoria desta rodada; vazio usa painel')
      .addChoices(...Object.entries(QUIZ_CATEGORIES).map(([value, name]) => ({ name, value }))),
  ),
);
sub(data, 'perfil', 'Consulte seus acertos, aproveitamento e categorias.');
sub(data, 'ranking', 'Consulte os pontos do quiz na temporada mensal.');
sub(data, 'configurar', 'Equipe: ajuste os desafios periódicos.', (s) =>
  num(
    num(
      bool(s, 'ativo', 'Publicar perguntas automaticamente'),
      'intervalo',
      'Minutos entre desafios',
      10,
      10080,
      false,
    ),
    'duracao',
    'Segundos para responder',
    30,
    600,
    false,
  ),
);

export const activity = true;

export async function createQuiz(s, creator = s.client.user.id, category = null) {
  return s.lock('novo-quiz', async () => {
    ensure(
      !Object.values(s.data.registros).some((r) => r.tipo === 'quiz' && r.status === 'aberto'),
      'Já existe uma pergunta aberta. Aguarde seu encerramento.',
    );
    const channel = await s.channel('quiz');
    const history = (s.data.historicoQuiz ??= []);
    const index = selectQuizQuestion(
      s.questions,
      history,
      s.cfg.quiz.dificuldade,
      undefined,
      category ? [category] : (s.config.melhorias?.quiz.categorias ?? []),
    );
    const original = s.questions[index],
      options = shuffled(
        original.alternativas.map((texto, i) => ({ texto, certa: i === original.correta })),
      );
    const r = s.record('quiz', {
      criador: creator,
      canal: channel.id,
      pergunta: {
        texto: original.texto,
        categoria: original.categoria ?? 'geral',
        dificuldade: questionDifficulty(original),
        alternativas: options.map((o) => o.texto),
        correta: options.findIndex((o) => o.certa),
        explicacao:
          s.config.melhorias?.quiz.explicacoes === false ? null : (original.explicacao ?? null),
      },
      mes: xpMonth(s.now()),
      respostas: {},
      encerra: s.now() + s.cfg.quiz.duracaoSegundos * 1000,
    });
    history.push(index);
    if (history.length > 20) history.splice(0, history.length - 20);
    s.data.ultimaRodadaQuiz = s.now();
    s.save();
    return s.publish(r);
  });
}

export async function execute(i, s) {
  const o = i.options;
  const sub = i.options.getSubcommand(false);
  if (sub === 'perfil') {
    ensure(
      s.config.melhorias?.quiz.estatisticas !== false,
      'As estatísticas do quiz estão desativadas no painel.',
    );
    return s.view(
      '🧩 Seu perfil no Desafio do Bardo',
      quizProfileText(s.data, i.user.id, xpMonth(s.now())),
    );
  }
  if (sub === 'ranking') {
    const rows = Object.entries(s.data.quizPontos[xpMonth(s.now())] ?? {}).sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    );
    return s.view(
      '🧩 Ranking do Desafio do Bardo • ' + seasonLabel(xpMonth(s.now())),
      rows
        .slice(0, 20)
        .map(([id, pts], idx) => `**${idx + 1}.** ${mention(id)} • ${pts} pontos`)
        .join('\n') ||
        'Nenhum acerto foi registrado nesta temporada. Participe das próximas perguntas no canal do Desafio do Bardo.',
    );
  }
  s.staff(i);
  if (sub === 'iniciar')
    return s.reply(
      `🧩 Desafio publicado: ${await createQuiz(s, i.user.id, o.getString('categoria'))}`,
    );
  if (o.getBoolean('ativo') != null) s.cfg.quiz.ativo = o.getBoolean('ativo');
  if (o.getInteger('intervalo') != null) s.cfg.quiz.intervaloMinutos = o.getInteger('intervalo');
  if (o.getInteger('duracao') != null) s.cfg.quiz.duracaoSegundos = o.getInteger('duracao');
  s.configStore.save();
  return s.reply('✅ Desafio do Bardo configurado.');
}
