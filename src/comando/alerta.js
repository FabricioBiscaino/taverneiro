import { nextPublicCode, publicCode } from '../activity-codes.js';
/**
 * Comando /alerta: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { cmd, sub, num, bool, code } from '../command-builders.js';
import { ensure, nextId } from '../activities-core.js';
import { plain, stamp } from '../activities-cards.js';
import { statusLabel } from '../card-text.js';
import { own } from '../activity-records.js';
import { checkPrices } from '../activities-jobs.js';

export const data = cmd('alerta', 'Receba um aviso privado quando um jogo atingir seu preço.');
sub(data, 'criar', 'Acompanhe um aplicativo Steam na região Brasil.', (s) =>
  bool(
    num(s, 'aplicativo', 'Número do app Steam; encontre com /steam', 1, 9999999999).addNumberOption(
      (o) =>
        o
          .setName('preco')
          .setDescription('Preço máximo em reais, inclusive zero')
          .setRequired(true)
          .setMinValue(0)
          .setMaxValue(100000),
    ),
    'recorrente',
    'Rearmar quando o preço subir acima do alvo',
  ),
);
sub(data, 'listar', 'Veja somente seus próprios alertas.');
sub(data, 'remover', 'Remova um dos seus alertas.', code);
sub(data, 'verificar', 'Equipe: consulte agora os preços acompanhados.');

export const activity = true;

export async function execute(i, s) {
  const o = i.options;
  const sub = i.options.getSubcommand(false);
  if (sub === 'verificar') {
    s.staff(i);
    ensure(!s.priceBusy, 'Uma consulta de preços já está em andamento.');
    ensure(
      !s.data.ultimoAlerta || s.now() - s.data.ultimoAlerta >= 60000,
      'Aguarde um minuto entre consultas manuais.',
    );
    await checkPrices(s);
    return s.reply(
      '🏷️ Consulta concluída. Avisos são privados; cada membro consulta seus próprios alertas.',
    );
  }
  if (sub === 'criar') {
    s.quota(s.data.alertas, i.user.id, 10, (r) => r.ativo);
    const app = String(o.getInteger('aplicativo', true));
    const apps = new Set(
      Object.values(s.data.alertas)
        .filter((r) => r.ativo)
        .map((r) => r.aplicativo),
    );
    ensure(
      apps.has(app) || apps.size < 50,
      'O servidor já acompanha 50 jogos distintos em alertas pessoais.',
    );
    const game = await s.loadGame(app);
    ensure(
      game.is_free || game.price_overview?.currency === 'BRL',
      'Esse aplicativo não tem um preço em reais disponível para acompanhar.',
    );
    const id = nextId(s.data);
    s.data.alertas[id] = {
      id,
      codigo: nextPublicCode(s.data, 'alerta'),
      criador: i.user.id,
      aplicativo: app,
      nome: game.name,
      alvo: Math.round(o.getNumber('preco', true) * 100),
      recorrente: o.getBoolean('recorrente') ?? false,
      armado: true,
      ciclo: 0,
      ativo: true,
      criado: s.now(),
    };
    s.save();
    return s.reply(
      `🏷️ Alerta #${publicCode(s.data.alertas[id])}: **${plain(game.name)}** por até **R$ ${(s.data.alertas[id].alvo / 100).toFixed(2).replace('.', ',')}**. Consulta a cada 30 minutos; avisos privados.`,
    );
  }
  if (sub === 'remover') {
    const r = own(s.data.alertas, o.getString('codigo', true), i.user.id);
    delete s.data.alertas[r.id];
    s.save();
    return s.reply('✅ Seu alerta foi removido.');
  }
  return s.view(
    '🏷️ Seus alertas de preço',
    Object.values(s.data.alertas)
      .filter((r) => r.criador === i.user.id)
      .slice(-20)
      .map(
        (r) =>
          `**${plain(r.nome)}**\n**Código do alerta:** ${publicCode(r)}\n**Preço desejado:** até R$ ${(r.alvo / 100).toFixed(2).replace('.', ',')}\n**Situação:** ${r.ativo ? 'Ativo' : statusLabel(r.estado ?? 'concluido')}\n**Acompanhamento:** ${r.recorrente ? 'Contínuo, com novos avisos ao voltar à faixa de preço' : 'Encerrar após o primeiro aviso'}${r.verificado ? '\n**Última consulta:** ' + stamp(r.verificado) : '\n**Última consulta:** ainda não realizada'}`,
      )
      .join('\n\n') || 'Você não cadastrou alertas.',
  );
}
