/**
 * Comando /aniversario: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { cmd, sub, num, bool } from '../command-builders.js';
import { validBirthday } from '../activities-core.js';

export const data = cmd('aniversario', 'Cadastre voluntariamente somente dia e mês.');
sub(data, 'cadastrar', 'Escolha dia e mês da homenagem.', (s) =>
  bool(
    num(num(s, 'dia', 'Dia do aniversário', 1, 31), 'mes', 'Mês do aniversário', 1, 12),
    'mencionar',
    'Permitir que a homenagem mencione sua conta',
  ),
);
sub(data, 'ver', 'Confira seu próprio cadastro.');
sub(data, 'remover', 'Apague seu cadastro de aniversário.');

export const activity = true;

export async function execute(i, s) {
  const o = i.options;
  const sub = i.options.getSubcommand(false);
  if (sub === 'remover') {
    delete s.data.aniversarios[i.user.id];
    s.save();
    return s.reply('🎂 Seu cadastro de aniversário foi apagado.');
  }
  if (sub === 'cadastrar') {
    s.data.aniversarios[i.user.id] = {
      ...validBirthday(o.getInteger('dia', true), o.getInteger('mes', true)),
      mencionar: o.getBoolean('mencionar') ?? false,
    };
    s.save();
    return s.reply(
      '🎂 Dia e mês salvos. A homenagem será publicada no canal configurado. Nenhum ano de nascimento foi solicitado. Em anos sem 29/02, a homenagem acontece em 01/03.',
    );
  }
  const birthday = s.data.aniversarios[i.user.id];
  return s.reply(
    birthday
      ? `🎂 Seu cadastro: ${String(birthday.dia).padStart(2, '0')}/${String(birthday.mes).padStart(2, '0')} • menção ${birthday.mencionar ? 'permitida' : 'desativada'}.`
      : 'Você ainda não cadastrou um aniversário.',
  );
}
