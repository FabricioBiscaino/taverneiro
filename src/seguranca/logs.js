/**
 * Oculta credenciais e endereços antes de registrar erros operacionais.
 * Não serializa objetos/stack nem recebe o banco ou o cofre.
 * Passe os segredos já disponíveis em memória; não descriptografe credenciais só para criar logs.
 */
export function sanitizeLogMessage(value, { secrets = [], maxLength = 300 } = {}) {
  // Não chame JSON.stringify/toString de objetos fornecidos por bibliotecas externas.
  let message = typeof value === 'string' ? value : 'Falha de operação';
  for (const secret of secrets) {
    if (typeof secret === 'string' && secret.length) {
      message = message.split(secret).join('[credencial oculta]');
    }
  }

  // URLs podem conter OAuth, chaves de API ou webhooks. Não são necessárias ao diagnóstico.
  message = message.replace(/https?:\/\/[^\s<>"']+/gi, '[endereço oculto]');
  message = message.replace(/\b(?:cookie|set-cookie)\s*:\s*[^\r\n]*/gi, '[cookie oculto]');
  message = message.replace(
    /\b(?:Bot|Bearer|Basic)\s+[a-z0-9._~+\/-]{20,}={0,2}/gi,
    '[autorização oculta]',
  );
  message = message.replace(
    /\b((?:discord[_ -]?)?token|access[_ -]?token|refresh[_ -]?token|client[_ -]?secret|api[_ -]?key|password|senha|secret)\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,
    '$1=[credencial oculta]',
  );
  message = message.replace(
    /\b(?:mfa\.[a-z0-9_-]{40,}|[a-z0-9_-]{23,28}\.[a-z0-9_-]{6,8}\.[a-z0-9_-]{20,})\b/gi,
    '[credencial oculta]',
  );

  // Uma mensagem não pode injetar linhas extras no log. O teto impede despejos extensos.
  message = message.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ');
  const limit =
    Number.isSafeInteger(maxLength) && maxLength > 0 && maxLength <= 1000 ? maxLength : 300;
  return message.slice(0, limit);
}

export function createSafeLogger({
  secrets = [],
  write = (message) => console.error(message),
  clock = Date.now,
} = {}) {
  return (error) => {
    const message = sanitizeLogMessage(error?.message ?? 'Falha de operação', { secrets });
    write(`[${new Date(clock()).toISOString()}] ${message}`);
  };
}
