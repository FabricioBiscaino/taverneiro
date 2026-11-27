/**
 * Mensagens de erro com ação, destino e referência seguros.
 * Pode melhorar as orientações; não copie corpos de requisições, tokens ou URLs privadas.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { UserError } from './utils.js';

// O contexto fica separado do erro: não modifica respostas privadas da API.
const contexts = new WeakMap();
const snowflake = (value) => typeof value === 'string' && /^\d{17,20}$/.test(value);
const safeLabel = (value) =>
  String(value ?? '')
    .replace(/[\p{C}]/gu, ' ')
    .replace(/[@`*_~|<>\\]/g, '')
    .slice(0, 110);
const readOption = (i, method, name) => {
  try {
    return i.options?.[method]?.(name);
  } catch {
    return null;
  }
};
export async function discordAction(context, action) {
  try {
    return await action();
  } catch (error) {
    if (error && typeof error === 'object' && !contexts.has(error))
      contexts.set(error, { ...context });
    throw error;
  }
}
export function commandLabel(i) {
  const root = /^[a-z_]{1,32}$/.test(i.commandName ?? '') ? i.commandName : null;
  const sub = readOption(i, 'getSubcommand', false),
    group = readOption(i, 'getSubcommandGroup', false);
  if (root && !i.isButton?.())
    return (
      '/' +
      [root, group, sub].filter((v) => typeof v === 'string' && /^[a-z_]{1,32}$/.test(v)).join(' ')
    );
  const parts = String(i.customId ?? '').split(':');
  const owner =
    parts[0] === 'cargo'
      ? 'cargo_botao'
      : parts[0] === 'musica'
        ? 'musica'
        : parts[0] === 'mesa'
          ? 'mesa'
          : parts[0] === 'taverna'
            ? 'promocoes'
            : parts[0] === 'ativ' && /^[a-z_]{1,24}$/.test(parts[1] ?? '')
              ? parts[1]
              : null;
  if (parts[0] === 'streamer-review') return 'botão de aprovação de streamer';
  return owner ? `botão de ${owner}` : 'pedido do Taverneiro';
}
export function commandErrorReference(error) {
  if (Number.isSafeInteger(error?.code)) return 'Discord ' + error.code;
  if (Number.isSafeInteger(error?.status)) return 'HTTP ' + error.status;
  const network = new Set([
    'ENOTFOUND',
    'ECONNRESET',
    'ECONNREFUSED',
    'ETIMEDOUT',
    'EAI_AGAIN',
    'UND_ERR_CONNECT_TIMEOUT',
    'UND_ERR_SOCKET',
    'ABORT_ERR',
    'EACCES',
    'EPERM',
    'SQLITE_BUSY',
    'ERR_SQLITE_ERROR',
  ]);
  return network.has(error?.code)
    ? error.code
    : ['AbortError', 'TimeoutError'].includes(error?.name)
      ? error.name
      : 'erro sem código';
}
function routeContext(error) {
  let path;
  try {
    const url = new URL(error.url);
    if (
      url.protocol !== 'https:' ||
      !['discord.com', 'discordapp.com'].includes(url.hostname) ||
      url.username ||
      url.password ||
      url.port
    )
      return {};
    path = url.pathname.replace(/^\/api(?:\/v\d+)?/, '');
  } catch {
    return {};
  }
  const method = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(error.method)
    ? error.method
    : 'GET';
  let m;
  if ((m = path.match(/^\/channels\/(\d{17,20})(?:\/(.*))?$/))) {
    const c = { channelId: m[1] },
      tail = m[2] ?? '',
      read = method === 'GET';
    if (tail.startsWith('permissions/')) {
      const id = tail.match(/^permissions\/(\d{17,20})$/)?.[1],
        type = error.requestBody?.json?.type;
      return {
        ...c,
        action: 'ajustar permissões do canal',
        ...(type === 0 ? { roleId: id } : type === 1 ? { memberId: id } : { overwriteId: id }),
        permissions: ['Ver canal', 'Gerenciar permissões (Gerenciar cargos)'],
        hint: 'Confira os bloqueios do canal e da categoria. Ao definir regras, o bot precisa possuir as permissões envolvidas ou acesso explícito de Gerenciar permissões no destino.',
      };
    }
    if (tail === 'messages/bulk-delete')
      return {
        ...c,
        action: 'limpar mensagens',
        permissions: ['Ver canal', 'Gerenciar mensagens', 'Ler histórico'],
      };
    if (tail === 'attachments')
      return {
        ...c,
        action: 'enviar uma imagem ou anexo',
        permissions: ['Ver canal', 'Enviar mensagens', 'Anexar arquivos'],
      };
    if (tail.startsWith('pins'))
      return {
        ...c,
        action: read ? 'consultar mensagens fixadas' : 'fixar ou desafixar mensagem',
        permissions: ['Ver canal', 'Ler histórico', ...(read ? [] : ['Fixar mensagens'])],
      };
    if (tail === 'messages' || /^messages\/\d{17,20}/.test(tail))
      return {
        ...c,
        action: read
          ? 'consultar uma mensagem'
          : method === 'DELETE'
            ? 'apagar uma mensagem'
            : method === 'PATCH'
              ? 'atualizar uma mensagem'
              : 'publicar uma mensagem',
        permissions: read
          ? ['Ver canal', 'Ler histórico']
          : method === 'DELETE'
            ? ['Ver canal', 'Gerenciar mensagens']
            : [
                'Ver canal',
                'Enviar mensagens',
                'Inserir links',
                'Anexar arquivos (quando houver imagem)',
              ],
      };
    if (tail === 'threads')
      return {
        ...c,
        action: 'criar um tópico',
        permissions: [
          'Ver canal',
          'Criar tópicos públicos ou privados',
          'Enviar mensagens em tópicos',
        ],
      };
    return {
      ...c,
      action: read ? 'acessar o canal' : method === 'DELETE' ? 'excluir o canal' : 'editar o canal',
      permissions: ['Ver canal', ...(read ? [] : ['Gerenciar canais'])],
    };
  }
  if ((m = path.match(/^\/guilds\/(\d{17,20})\/(.*)$/))) {
    const tail = m[2],
      read = method === 'GET';
    if (tail === 'channels')
      return {
        action: read ? 'consultar os canais do servidor' : 'criar um canal',
        permissions: [
          'Ver canais',
          ...(read ? [] : ['Gerenciar canais', 'Gerenciar cargos para definir permissões']),
        ],
      };
    if (tail === 'roles' || /^roles\/\d{17,20}$/.test(tail))
      return {
        action: read
          ? 'consultar um cargo'
          : method === 'POST'
            ? 'criar um cargo'
            : method === 'DELETE'
              ? 'excluir um cargo'
              : 'editar ou ordenar cargos',
        roleId: tail.split('/')[1],
        permissions: read ? [] : ['Gerenciar cargos'],
        hint: 'O cargo do Taverneiro deve ficar acima dos cargos que ele altera.',
      };
    const member = tail.match(/^members\/(\d{17,20})(?:\/roles\/(\d{17,20}))?$/);
    if (member)
      return {
        memberId: member[1],
        roleId: member[2],
        action: member[2]
          ? method === 'DELETE'
            ? 'retirar um cargo do membro'
            : 'atribuir um cargo ao membro'
          : read
            ? 'consultar um membro'
            : method === 'DELETE'
              ? 'expulsar um membro'
              : 'editar um membro',
        permissions: member[2]
          ? ['Gerenciar cargos']
          : method === 'DELETE'
            ? ['Expulsar membros']
            : [],
        hint: read
          ? 'Confira se o membro ainda participa do servidor.'
          : 'Confira a hierarquia: o Taverneiro precisa estar acima do cargo ou membro afetado; o dono do servidor não pode ser moderado.',
      };
    if ((m = tail.match(/^bans\/(\d{17,20})$/)))
      return {
        memberId: m[1],
        action: method === 'DELETE' ? 'retirar um banimento' : 'banir um membro',
        permissions: ['Banir membros'],
        hint: 'Confira também a hierarquia do Taverneiro e do membro.',
      };
    if (tail.startsWith('scheduled-events'))
      return {
        action: read
          ? 'consultar evento agendado'
          : method === 'POST'
            ? 'criar evento agendado'
            : 'editar evento agendado',
        permissions: read ? [] : [method === 'POST' ? 'Criar eventos' : 'Gerenciar eventos'],
      };
    if (tail === 'audit-logs')
      return {
        action: 'consultar a auditoria do Discord',
        permissions: ['Ver registro de auditoria'],
      };
  }
  if (path === '/users/@me/channels') return { action: 'abrir uma mensagem direta' };
  return {};
}
function fallbackContext(i, config) {
  const name = i.commandName,
    sub = readOption(i, 'getSubcommand', false);
  const selected = readOption(i, 'getChannel', 'canal'),
    role = readOption(i, 'getRole', 'cargo'),
    member = readOption(i, 'getUser', 'membro');
  const activity = {
    grupo: 'grupos',
    campeonato: 'campeonatos',
    agenda: 'agenda',
    quiz: 'quiz',
    destaque: 'destaques',
    mentor: 'mentores',
    conquista: 'conquistas',
    perfil: 'perfis',
    atendimento: 'atendimento',
    aniversario: 'aniversarios',
    playlist: 'playlists',
    votacao: 'votacoes',
  };
  let channelId = selected?.id ?? config.atividades?.canais?.[activity[name]],
    permissions = [];
  if (name === 'promocoes' && sub === 'verificar') channelId = config.canais?.promocoes;
  if (name === 'auditoria') channelId = config.canais?.auditoria;
  if (['xp', 'ranking'].includes(name)) channelId = config.canais?.ranking;
  if (name === 'musica') channelId = config.canais?.vozMusica;
  if (name === 'streamer') channelId = config.streamers?.canalId;
  if (name === 'mesa') channelId = config.mesas?.categoriaId;
  if (name === 'moderar')
    permissions = [
      {
        limpar: 'Gerenciar mensagens',
        silenciar: 'Moderar membros',
        liberar: 'Moderar membros',
        expulsar: 'Expulsar membros',
        banir: 'Banir membros',
      }[sub],
    ].filter(Boolean);
  else if (['cargo_botao', 'xp'].includes(name) || role) permissions = ['Gerenciar cargos'];
  else if (name === 'musica') permissions = ['Ver canal', 'Conectar', 'Falar'];
  else if (name === 'mesa')
    permissions = ['Gerenciar canais', 'Gerenciar cargos/permissões', 'Mover membros'];
  else permissions = ['Ver canal', 'Enviar mensagens', 'Inserir links', 'Ler histórico'];
  return {
    action: `executar ${commandLabel(i)}`,
    channelId,
    roleId: role?.id,
    memberId: member?.id,
    permissions,
  };
}
function invalidFields(error) {
  const labels = {
    name: 'nome',
    topic: 'descrição do canal',
    description: 'descrição',
    content: 'texto da mensagem',
    embeds: 'cartões',
    components: 'botões e componentes',
    fields: 'campos',
    title: 'título',
    value: 'valor',
    options: 'opções',
    label: 'rótulo',
    permission_overwrites: 'permissões do canal',
    allow: 'permissões liberadas',
    deny: 'permissões bloqueadas',
    type: 'formato',
    parent_id: 'categoria',
    channel_id: 'canal',
    role_id: 'cargo',
    roles: 'cargos',
    limit: 'limite',
    duration: 'duração',
    user_limit: 'vagas',
    bitrate: 'qualidade de áudio',
    communication_disabled_until: 'tempo de espera',
  };
  const found = [],
    seen = new WeakSet();
  let visited = 0;
  const walk = (node, path, depth) => {
    if (
      !node ||
      typeof node !== 'object' ||
      depth > 6 ||
      visited++ > 64 ||
      seen.has(node) ||
      found.length >= 3
    )
      return;
    seen.add(node);
    if (Array.isArray(node._errors) && node._errors.length && path.length)
      found.push(path.join(' → '));
    for (const [key, child] of Object.entries(node)) {
      if (Object.hasOwn(labels, key)) walk(child, [...path, labels[key]], depth + 1);
      else if (/^\d{1,3}$/.test(key)) walk(child, [...path, `item ${Number(key) + 1}`], depth + 1);
    }
  };
  walk(error?.rawError?.errors, [], 0);
  return found.length ? ' Campos indicados: ' + found.join('; ') + '.' : '';
}
export function describeCommandError(error, i, config = {}) {
  // Mensagens de validação deliberadas, inclusive /mesa e /streamer preparar, já são específicas.
  if (error instanceof UserError) return error.message.slice(0, 1950);
  const fallback = fallbackContext(i, config),
    route = routeContext(error),
    extra = error && typeof error === 'object' ? (contexts.get(error) ?? {}) : {};
  const c = { ...fallback, ...route, ...extra };
  if (route.action === 'editar um membro' && i.commandName === 'moderar') {
    const sub = readOption(i, 'getSubcommand', false);
    c.action =
      sub === 'silenciar'
        ? 'aplicar tempo de espera no membro'
        : sub === 'liberar'
          ? 'remover tempo de espera do membro'
          : c.action;
    c.permissions = fallback.permissions;
  }
  // Uma rota de cargo/membro não usa por engano o canal geral da função como destino.
  if (Object.keys(route).length && !route.channelId && !extra.channelId) delete c.channelId;
  const destination = [
    snowflake(c.channelId)
      ? `Canal: <#${c.channelId}>.`
      : c.channelName
        ? `Canal: **${safeLabel(c.channelName)}**.`
        : '',
    snowflake(c.roleId)
      ? `Cargo: <@&${c.roleId}>.`
      : c.roleName
        ? `Cargo: **${safeLabel(c.roleName)}**.`
        : '',
    snowflake(c.memberId) ? `Membro: <@${c.memberId}>.` : '',
    snowflake(c.overwriteId) ? `Alvo da regra: ${c.overwriteId}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const action = safeLabel(c.action) || 'concluir o pedido',
    code = error?.code;
  let explanation;
  if (code === 50013 || code === 50001) {
    explanation =
      code === 50001
        ? 'O Discord recusou o acesso ao destino. Confira Ver canal e as regras do canal e da categoria.'
        : 'O Discord recusou esta operação por permissão ou hierarquia.';
    if (c.permissions?.length)
      explanation += ' Confira no Taverneiro: ' + c.permissions.map(safeLabel).join(', ') + '.';
    if (c.hint) explanation += ' ' + c.hint;
  } else if (code === 10003)
    explanation =
      'O canal não foi encontrado. A equipe deve conferir o destino desta função no painel e escolher um canal existente.';
  else if (code === 10011)
    explanation =
      'O cargo não foi encontrado. Confira o cargo escolhido e se ele foi apagado; ajuste a seleção da função no painel.';
  else if (code === 10007 || code === 10013)
    explanation =
      'O membro não foi encontrado. Confira se ele ainda participa do servidor e selecione-o novamente.';
  else if (code === 10008)
    explanation =
      'A mensagem não foi encontrada; pode ter sido apagada. Confira o cartão ou mensagem usado antes de publicar novamente.';
  else if (code === 50007 || code === 50278)
    explanation =
      'Não foi possível enviar mensagem direta ao membro. Ele pode estar com DMs bloqueadas, ter bloqueado o bot ou não compartilhar mais este servidor.';
  else if (code === 30005)
    explanation =
      'O servidor atingiu o limite de cargos. A equipe precisa revisar os cargos existentes antes de criar outro.';
  else if (code === 30013)
    explanation =
      'O servidor atingiu o limite de canais. A equipe precisa revisar os canais existentes antes de criar outro.';
  else if (code === 50035)
    explanation =
      'O Discord recusou o formato de um campo desta operação.' +
      invalidFields(error) +
      ' Confira limites de nome, texto, quantidade de itens e o tipo de canal escolhido. Se persistir, informe esta referência à equipe.';
  else if (code === 10062 || code === 40060)
    explanation =
      'A interação expirou ou já foi respondida. Confira se a ação foi concluída antes de enviar o comando novamente; botões antigos podem precisar de um cartão atualizado.';
  else if (code === 429 || error?.status === 429) {
    const seconds = Number(error?.rawError?.retry_after);
    explanation =
      Number.isFinite(seconds) && seconds > 0
        ? `O Discord limitou as consultas. Aguarde ${Math.ceil(seconds)} segundos antes de tentar novamente.`
        : 'O Discord limitou as consultas. Aguarde o prazo informado pelo Discord antes de tentar novamente.';
  } else if (
    [
      'ENOTFOUND',
      'ECONNRESET',
      'ECONNREFUSED',
      'ETIMEDOUT',
      'EAI_AGAIN',
      'UND_ERR_CONNECT_TIMEOUT',
      'UND_ERR_SOCKET',
      'ABORT_ERR',
    ].includes(code) ||
    ['AbortError', 'TimeoutError'].includes(error?.name)
  )
    explanation =
      'A conexão falhou ou excedeu o tempo de resposta. Confira a internet da hospedagem e a disponibilidade do serviço. A ação pode ter sido concluída parcialmente: confira o resultado antes de repetir.';
  else if (['EACCES', 'EPERM'].includes(code))
    explanation =
      'O Windows recusou acesso a um arquivo ou pasta do bot. Confira a permissão de gravação do usuário que executa o Taverneiro; preserve a pasta data.';
  else if (['SQLITE_BUSY', 'ERR_SQLITE_ERROR'].includes(code))
    explanation =
      'Não foi possível concluir o acesso ao banco de dados. Confira se existe outra instância do bot ou painel usando a instalação e consulte o diagnóstico. Não apague data.';
  else
    explanation =
      'A falha não trouxe detalhes suficientes para determinar a causa com segurança. Confira o resultado antes de repetir e informe à equipe qual comando foi utilizado para consultar o diagnóstico.';
  return [`❌ Não consegui ${action}.`, destination, explanation, `Pedido: ${commandLabel(i)}.`]
    .filter(Boolean)
    .join('\n')
    .slice(0, 1950);
}
