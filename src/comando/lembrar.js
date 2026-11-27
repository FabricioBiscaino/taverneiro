import { nextPublicCode, publicCode } from '../activity-codes.js';
/**
 * Comando /lembrar: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { cmd, sub, str, code } from '../command-builders.js';
import { durationMs, ensure, nextId } from '../activities-core.js';
import { plain, stamp } from '../activities-cards.js';
import { statusLabel } from '../card-text.js';
import { own } from '../activity-records.js';

export const data = cmd('lembrar', 'Guarde um recado pessoal e receba-o no prazo escolhido.');
sub(data, 'criar', 'Crie um lembrete privado que sobrevive a reinícios.', (s) =>
  str(
    str(s, 'tempo', 'Exemplos: 30m, 2h ou 1d', true, 10),
    'texto',
    'Seu recado pessoal',
    true,
    500,
  ),
);
sub(data, 'listar', 'Confira seus lembretes e o estado da entrega.');
sub(data, 'cancelar', 'Cancele um dos seus lembretes.', code);

export const activity = true;

export async function execute(i, s) {
  const o = i.options;
  const sub = i.options.getSubcommand(false);
  if (sub === 'criar') {
    s.quota(s.data.lembretes, i.user.id, 30, (r) => r.estado === 'pendente');
    const id = nextId(s.data),
      due = s.now() + durationMs(o.getString('tempo', true));
    s.data.lembretes[id] = {
      id,
      codigo: nextPublicCode(s.data, 'lembrar'),
      criador: i.user.id,
      texto: o.getString('texto', true),
      horario: due,
      estado: 'pendente',
      criado: s.now(),
    };
    s.save();
    return s.reply(
      `💬 Lembrete #${publicCode(s.data.lembretes[id])} salvo para ${stamp(due)}. A entrega será por mensagem direta. Confira se você aceita mensagens do Taverneiro.`,
    );
  }
  if (sub === 'cancelar') {
    const r = own(s.data.lembretes, o.getString('codigo', true), i.user.id);
    ensure(r.estado === 'pendente', 'Este lembrete já foi concluído.');
    r.estado = 'cancelado';
    r.canceladoEm = s.now();
    delete r.texto;
    s.save();
    return s.reply('✅ Lembrete cancelado.');
  }
  return s.view(
    '💬 Seus recados',
    Object.values(s.data.lembretes)
      .filter((r) => r.criador === i.user.id)
      .slice(-25)
      .map(
        (r) =>
          `**Lembrete #${publicCode(r)}**\n**Entrega prevista:** ${stamp(r.horario)}\n**Situação:** ${statusLabel(r.estado)}\n**Mensagem:** ${plain(r.texto || 'Conteúdo removido após o encerramento.')}${s.data.entregas['lembrete:' + r.id]?.motivo ? '\n**Observação:** ' + s.data.entregas['lembrete:' + r.id].motivo : ''}`,
      )
      .join('\n\n') || 'Você não tem lembretes salvos.',
  );
}
