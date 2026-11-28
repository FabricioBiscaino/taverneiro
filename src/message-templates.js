/** Textos editáveis. Somente variáveis documentadas; sem código, HTML ou caminhos. */
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
const scope = new AsyncLocalStorage();
let provider = () => ({});
export const usePresentation = (fn) => {
  provider = fn;
};
export const withPresentation = (data, fn) => scope.run(data, fn);
export const presentation = () => scope.getStore() ?? provider() ?? {};
export const presentationRevision = () =>
  createHash('sha256').update(JSON.stringify(presentation())).digest('hex');
const activities = {
  grupo: 'Formar grupo',
  agenda: 'Agenda',
  campeonato: 'Campeonato',
  votacao: 'Votações',
  aventura: 'Aventuras Esquecidas',
  destaques: 'Destaques',
  quiz: 'Pergunta do quiz',
  livro: 'Conquistas',
  mentores: 'Mentores',
  instrucoes: 'Quadro de aniversários',
  painel_atendimento: 'Abrir atendimento',
  atendimento: 'Ticket privado',
  playlist: 'Playlist',
};
export const MESSAGE_TEMPLATES = [
  ...Object.entries(activities).map(([id, label]) => ({
    id: 'atividade_' + id,
    label,
    kind: 'card',
  })),
  ...Object.entries({
    boas_vindas: 'Boas-vindas',
    despedidas: 'Despedidas',
    balcao: 'Balcão da comunidade',
    aniversario: 'Homenagem de aniversário',
    promocoes: 'Promoções Steam e Epic',
    streamers: 'Transmissões dos streamers',
    aprovacoes_streamer: 'Aprovações de streamers',
    auditoria: 'Auditoria',
    musica: 'Aviso de música',
    anuncios: 'Anúncios',
    lembretes: 'Lembretes',
    mentoria: 'Convites de mentoria',
    alertas: 'Alertas de preço',
    outros: 'Outras respostas e notificações',
  }).map(([id, label]) => ({ id, label, kind: id === 'musica' ? 'text' : 'card' })),
  { id: 'ranking_xp_texto', label: 'Texto do quadro de XP', kind: 'text' },
  { id: 'ranking_quiz_texto', label: 'Texto do ranking do quiz', kind: 'text' },
  { id: 'aprovacoes_resumo', label: 'Resumo das solicitações de streamer', kind: 'text' },
  { id: 'imagem_xp', label: 'Imagens de XP e nível', kind: 'image' },
  { id: 'imagem_quiz', label: 'Imagem de ranking do quiz', kind: 'image' },
];
export const TEMPLATE_VARIABLES = [
  'titulo',
  'conteudo',
  'rodape',
  'bot',
  'servidor',
  'usuario',
  'username',
  'jogo',
  'horario',
  'codigo',
];
export const templateDefault = () => ({
  titulo: '{titulo}',
  texto: '{conteudo}',
  rodape: '{rodape}',
  campos: [],
});
const fail = (message) => {
  throw new Error(message);
};
export function validatePresentation(value) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some((k) => !['identidade', 'modelos'].includes(k))
  )
    fail('Confira os campos de apresentação.');
  const identidade = value.identidade ?? {};
  if (
    Object.keys(identidade).some((k) => !['nome', 'avatar'].includes(k)) ||
    typeof identidade.nome !== 'string' ||
    identidade.nome.trim().length < 2 ||
    identidade.nome.length > 32 ||
    /[\p{C}@#:`]/u.test(identidade.nome)
  )
    fail('Confira o nome do bot: de 2 a 32 caracteres, sem menções ou caracteres de controle.');
  const models = value.modelos ?? {};
  if (!models || typeof models !== 'object' || Array.isArray(models))
    fail('Confira os modelos de mensagem.');
  const result = {
    identidade: { nome: identidade.nome.trim(), avatar: identidade.avatar ?? '' },
    modelos: {},
  };
  for (const [id, m] of Object.entries(models)) {
    if (
      !MESSAGE_TEMPLATES.some((t) => t.id === id) ||
      !m ||
      typeof m !== 'object' ||
      Object.keys(m).some((k) => !['titulo', 'texto', 'rodape', 'campos'].includes(k))
    )
      fail('Confira o modelo de mensagem selecionado.');
    const out = {};
    for (const [key, max] of [
      ['titulo', 200],
      ['texto', 3000],
      ['rodape', 500],
    ]) {
      if (typeof m[key] !== 'string' || !m[key].trim() || m[key].length > max)
        fail(`Confira ${key}: preencha até ${max} caracteres.`);
      for (const [, variable] of m[key].matchAll(/\{([^{}]+)\}/g))
        if (!TEMPLATE_VARIABLES.includes(variable))
          fail('Confira as variáveis do texto: use somente as opções documentadas.');
      out[key] = m[key];
    }
    if (!Array.isArray(m.campos) || m.campos.length > 30)
      fail('Confira os rótulos: até 30 substituições por modelo.');
    const seen = new Set();
    out.campos = m.campos.map((row) => {
      if (
        !row ||
        typeof row.de !== 'string' ||
        typeof row.para !== 'string' ||
        !row.de.trim() ||
        !row.para.trim() ||
        row.de.length > 200 ||
        row.para.length > 200 ||
        seen.has(row.de)
      )
        fail('Confira os rótulos: textos únicos de até 200 caracteres.');
      seen.add(row.de);
      return { de: row.de, para: row.para };
    });
    result.modelos[id] = out;
  }
  if (Buffer.byteLength(JSON.stringify(result.modelos)) > 100 * 1024)
    fail('Confira os textos: limite total de 100 KB.');
  return result;
}
export function expandTemplate(source, variables) {
  // Menções literais novas são neutralizadas. Menções geradas pelo bot mantêm a política original.
  return String(source)
    .replace(/@/g, '@\u200b')
    .replace(/\{([a-z_]+)\}/g, (_, key) => String(variables[key] ?? 'Não informado'));
}
export function substituteText(id, value) {
  let result = String(value ?? '');
  for (const row of presentation().modelos?.[id]?.campos ?? [])
    result = result.split(row.de).join(row.para.replace(/@/g, '@\u200b')).slice(0, 8000);
  return result;
}
export function presentationLabel(id, value) {
  return substituteText(id, value);
}
export function messageText(id, original, extra = {}) {
  const m = presentation().modelos?.[id];
  if (!m) return original;
  return substituteText(
    id,
    expandTemplate(m.texto, {
      titulo: '',
      conteudo: original,
      rodape: '',
      bot: presentation().identidade?.nome ?? 'Taverneiro',
      servidor: 'Taverna do Norte',
      ...extra,
    }),
  ).slice(0, 2000);
}
export function decorateEmbed(card, id = 'outros', extra = {}) {
  if (!id) return card;
  if (id === 'outros') {
    const title = card.data?.title ?? card.title ?? '';
    id = /celebração|aniversário/i.test(title)
      ? 'aniversario'
      : /Alerta de preço/.test(title)
        ? 'alertas'
        : /Lembrete|Recado/.test(title)
          ? 'lembretes'
          : /mentoria/i.test(title)
            ? 'mentoria'
            : id;
  }
  const data = card.toJSON ? card.toJSON() : structuredClone(card),
    model = presentation().modelos?.[id];
  const vars = {
    titulo: data.title ?? '',
    conteudo: data.description ?? '',
    rodape: data.footer?.text ?? '',
    bot: presentation().identidade?.nome ?? 'Taverneiro',
    servidor: 'Taverna do Norte',
    ...extra,
  };
  if (model) {
    data.title = expandTemplate(model.titulo, vars).slice(0, 256);
    data.description = expandTemplate(model.texto, vars).slice(0, 4000);
    data.footer = { ...data.footer, text: expandTemplate(model.rodape, vars).slice(0, 1500) };
    data.title = substituteText(id, data.title);
    data.description = substituteText(id, data.description);
    data.footer.text = substituteText(id, data.footer.text);
    if (data.fields)
      data.fields = data.fields.map((f) => ({
        ...f,
        name: String(presentationLabel(id, f.name)).slice(0, 256),
      }));
    if (id === 'auditoria') {
      if (!data.title.startsWith('🧾 ')) data.title = '🧾 ' + data.title.slice(0, 250);
      if (!data.footer.text.endsWith(' • auditoria da equipe'))
        data.footer.text += ' • auditoria da equipe';
    }
    if (id === 'promocoes') {
      if (!data.title.startsWith('🏷️ ')) data.title = '🏷️ ' + data.title.slice(0, 250);
      const expiry = vars.conteudo.split('**Validade da oferta:** ')[1]?.split('\n')[0];
      if (expiry && !data.description.includes('**Validade da oferta:** ' + expiry))
        data.description =
          data.description.slice(0, 3800) + '\n\n**Validade da oferta:** ' + expiry;
      if (
        vars.rodape.startsWith('Fonte: GamerPower.com') &&
        !data.footer.text.startsWith('Fonte: GamerPower.com')
      )
        data.footer.text = 'Fonte: GamerPower.com • ' + data.footer.text;
    }
  }
  // A identificação visual acompanha o nome escolhido, sem alterar identificadores internos.
  if (presentation().identidade?.nome && presentation().identidade.nome !== 'Taverneiro') {
    if (data.author?.name === 'Taverneiro') data.author.name = presentation().identidade.nome;
    for (const key of ['title', 'description'])
      if (data[key]) data[key] = data[key].replaceAll('Taverneiro', presentation().identidade.nome);
  }
  if (model) {
    const fieldsSize = (data.fields ?? []).reduce((n, f) => n + f.name.length + f.value.length, 0);
    data.footer.text =
      id === 'auditoria'
        ? data.footer.text.replace(/ • auditoria da equipe$/, '').slice(0, 450) +
          ' • auditoria da equipe'
        : data.footer.text.slice(0, 500);
    data.title = data.title.slice(0, 220);
    data.description = data.description.slice(
      0,
      Math.max(1, Math.min(4000, 5800 - fieldsSize - data.title.length - data.footer.text.length)),
    );
  }
  if (card.setTitle) {
    if (data.title) card.setTitle(data.title);
    if (data.description) card.setDescription(data.description);
    if (data.footer) card.setFooter(data.footer);
    if (data.fields) card.setFields(data.fields);
    return card;
  }
  return data;
}
