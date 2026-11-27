import { publicCode } from '../activity-codes.js';
/**
 * Comando /atendimento: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { cmd, sub, str, code } from '../command-builders.js';
import { ensure } from '../activities-core.js';

export const data = cmd('atendimento', 'Converse em privado com a Guarda da Taverna.');
sub(data, 'abrir', 'Abra um atendimento privado.', (s) =>
  str(
    str(s, 'assunto', 'Dúvida, denúncia, problema técnico ou recurso', false, 100),
    'descricao',
    'Descreva seu pedido; somente a equipe e você terão acesso',
    false,
    1500,
  ),
);
sub(data, 'painel', 'Equipe: publique o painel de abertura de atendimento.');
sub(data, 'assumir', 'Equipe: assuma um atendimento.', code);
sub(data, 'encerrar', 'Encerre um atendimento com motivo.', (s) =>
  str(code(s), 'motivo', 'Motivo do encerramento', true, 300),
);

sub(data, 'fila', 'Equipe: veja a fila e os responsáveis.');
sub(data, 'avaliacoes', 'Equipe: consulte avaliações privadas.');
sub(data, 'situacao', 'Equipe: atualize a situação do atendimento.', (s) =>
  code(s).addStringOption((o) =>
    o
      .setName('estado')
      .setDescription('Situação atual')
      .setRequired(true)
      .addChoices(
        ...['aguardando equipe', 'em atendimento', 'aguardando membro'].map((value) => ({
          name: value,
          value,
        })),
      ),
  ),
);
export const activity = true;

export async function execute(i, s) {
  const o = i.options;
  const sub = i.options.getSubcommand(false);
  const extension = await s.upgrades?.features.command(i);
  if (extension !== undefined) return extension;
  if (sub === 'abrir')
    return s.privateTicket(i, o.getString('assunto') ?? '', o.getString('descricao') ?? '');
  if (sub === 'painel') return s.ticketPanel(i);
  const r = s.lookup(o.getString('codigo', true), 'atendimento');
  if (sub === 'encerrar') return s.closeTicket(i, r, o.getString('motivo', true));
  s.staff(i);
  ensure(
    r.status === 'aberto' && (!r.responsavel || r.responsavel === i.user.id),
    'O atendimento está encerrado ou já foi assumido por outra pessoa.',
  );
  r.responsavel = i.user.id;
  r.situacao = 'em atendimento';
  r.sujo = true;
  s.save();
  await s.publish(r);
  return s.reply(`🛎️ Atendimento #${publicCode(r)} atribuído a você: <#${r.canal}>.`);
}
