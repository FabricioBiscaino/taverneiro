/**
 * Cálculo de nível, progresso, temporadas e títulos do XP.
 * Os títulos estão em XP_ROLES; pontos e limites ficam no painel e não exigem editar o código.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { isCommandEnabled } from './command-visibility.js';

// Pontos são calculados somente com eventos novos; nenhum conteúdo de chat é salvo.
// Padrões de novos campos. Prefira o painel para pontos, limites e canais da instalação atual.
export const XP_DEFAULTS = {
  ativo: true,
  mensagemXP: 10,
  intervaloMensagemSegundos: 60,
  limiteDiarioMensagem: 300,
  vozXP: 5,
  intervaloVozMinutos: 5,
  limiteDiarioVoz: 300,
  atualizarPainelMinutos: 5,
  canaisTexto: [
    '1571936920186003530',
    '1571939618364854342',
    '1571941189287018647',
    '1571998414374178887',
  ],
  cargosAutomaticos: true,
  cargos: [],
};
// AJUSTE DE TÍTULOS: nome, cor e nível de cada marco. Preserve a ordem crescente.
// Após mudar o código, confira os cargos já existentes pelo fluxo /xp cargos; não edite o SQLite.
export const XP_ROLES = [
  { nivel: 1, nome: 'Forasteiro da Taverna', cor: 0x858b8f },
  { nivel: 15, nome: 'Aprendiz da Taverna', cor: 0x9d8064 },
  { nivel: 30, nome: 'Frequentador da Taverna', cor: 0x699c82 },
  { nivel: 45, nome: 'Aventureiro Experiente', cor: 0x628fcb },
  { nivel: 60, nome: 'Veterano do Caos', cor: 0xaa78ca },
  { nivel: 75, nome: 'Campeão das Mesas', cor: 0xb66579 },
  { nivel: 90, nome: 'Portador da Caneca Dourada', cor: 0xcba345 },
  { nivel: 105, nome: 'Herói da Taverna', cor: 0xd9894e },
  { nivel: 120, nome: 'Lenda da Taverna', cor: 0xd6ac50 },
  { nivel: 135, nome: 'Mito do Caos', cor: 0xd07fbc },
  { nivel: 150, nome: 'Imortal da Taverna', cor: 0xf1d48a },
];
const calendar = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
export const xpDay = (now) => calendar.format(new Date(now));
export const xpMonth = (now) => xpDay(now).slice(0, 7);
// Regra de progressão. Alterá-la muda o nível calculado de quem já possui XP acumulado.
export const levelFor = (xp) => Math.floor(Math.sqrt(Math.max(0, xp) / 100));
export function progressFor(xp) {
  const nivel = levelFor(xp),
    inicio = 100 * nivel ** 2,
    proximo = 100 * (nivel + 1) ** 2;
  return {
    nivel,
    inicio,
    proximo,
    atual: xp - inicio,
    necessario: proximo - inicio,
    faltam: proximo - xp,
    fracao: (xp - inicio) / (proximo - inicio),
  };
}
export const newXpData = () => ({
  versao: 1,
  mes: '',
  membros: {},
  mesesAnteriores: {},
  painel: null,
});
export function xpOptions(config) {
  const options = { ...XP_DEFAULTS, ...config.xp };
  if (!isCommandEnabled(config, 'xp')) options.ativo = false;
  const limits = {
    mensagemXP: [1, 100],
    intervaloMensagemSegundos: [60, 3600],
    limiteDiarioMensagem: [1, 10000],
    vozXP: [1, 100],
    intervaloVozMinutos: [1, 60],
    limiteDiarioVoz: [1, 10000],
    atualizarPainelMinutos: [5, 60],
  };
  for (const [key, [min, max]] of Object.entries(limits))
    options[key] = Number.isSafeInteger(options[key])
      ? Math.max(min, Math.min(max, options[key]))
      : XP_DEFAULTS[key];
  return options;
}

export class XpEngine {
  constructor(store, config, clock = Date.now) {
    this.store = store;
    this.config = config;
    this.clock = clock;
    this.sessions = new Map();
    store.data.membros ??= {};
    store.data.mesesAnteriores ??= {};
  }
  rollover(now = this.clock()) {
    const data = this.store.data,
      mes = xpMonth(now);
    // Não volte o calendário se o relógio do computador retroceder.
    if (data.mes && mes <= data.mes) return false;
    if (data.mes)
      data.mesesAnteriores[data.mes] = this.ranking('mensal', false)
        .slice(0, 100)
        .map(({ id, nome, mensal }) => ({ id, nome, xp: mensal }));
    for (const key of Object.keys(data.mesesAnteriores).sort().slice(0, -12))
      delete data.mesesAnteriores[key];
    data.mes = mes;
    for (const member of Object.values(data.membros)) {
      member.mensal = 0;
      member.mensalEm = 0;
    }
    return true;
  }
  ranking(tipo = 'geral', advance = true) {
    if (advance && this.rollover()) this.store.save();
    const field = tipo === 'mensal' ? 'mensal' : 'total',
      time = tipo === 'mensal' ? 'mensalEm' : 'totalEm';
    return Object.entries(this.store.data.membros)
      .filter(([, m]) => m.ativo !== false && m[field] > 0)
      .map(([id, m]) => ({ id, ...m }))
      .sort((a, b) => b[field] - a[field] || a[time] - b[time] || a.id.localeCompare(b.id));
  }
  award(user, source, now = this.clock()) {
    const options = xpOptions(this.config()),
      data = this.store.data;
    if (!options.ativo || !['mensagem', 'voz'].includes(source)) return null;
    if (data.mes && xpMonth(now) < data.mes) return null;
    const changedMonth = this.rollover(now),
      previous = data.membros[user.id];
    if (
      source === 'mensagem' &&
      previous &&
      ((user.mensagemId && previous.mensagemId === user.mensagemId) ||
        (user.mensagemEm && previous.mensagemEm >= user.mensagemEm))
    ) {
      if (changedMonth) this.store.save();
      return null;
    }
    if (
      source === 'mensagem' &&
      previous?.ultimaMensagem != null &&
      now - previous.ultimaMensagem < options.intervaloMensagemSegundos * 1000
    ) {
      if (changedMonth) this.store.save();
      return null;
    }
    const m = previous ?? { total: 0, mensal: 0, totalEm: 0, mensalEm: 0 };
    const day = xpDay(now);
    if (m.dia !== day) {
      m.dia = day;
      m.diarioMensagem = 0;
      m.diarioVoz = 0;
    }
    const voice = source === 'voz',
      counter = voice ? 'diarioVoz' : 'diarioMensagem';
    const cap = voice ? options.limiteDiarioVoz : options.limiteDiarioMensagem;
    const points = Math.max(
      0,
      Math.min(voice ? options.vozXP : options.mensagemXP, cap - (m[counter] ?? 0)),
    );
    if (!points) {
      if (changedMonth) this.store.save();
      return null;
    }
    const oldLevel = levelFor(m.total);
    m.nome = String(user.nome ?? user.username ?? 'Aventureiro')
      .replace(/[\p{C}\r\n]/gu, '')
      .slice(0, 64);
    m.avatar = user.avatar ?? '';
    m.ativo = true;
    m.total = Math.min(1e12, m.total + points);
    m.mensal += points;
    m[counter] = (m[counter] ?? 0) + points;
    m.totalEm = now;
    m.mensalEm = now;
    if (!voice) {
      m.ultimaMensagem = now;
      m.mensagemId = user.mensagemId ?? '';
      m.mensagemEm = user.mensagemEm ?? now;
    }
    data.membros[user.id] = m;
    this.store.save();
    return {
      id: user.id,
      pontos: points,
      nivel: levelFor(m.total),
      subiu: levelFor(m.total) > oldLevel,
    };
  }
  // Uma sessão precisa permanecer elegível na mesma sala entre duas observações.
  // Quedas, pausas longas, AFK e trocas de sala descartam o bloco incompleto.
  voiceTick(eligible, now = this.clock()) {
    if (!xpOptions(this.config()).ativo) {
      this.sessions.clear();
      return [];
    }
    const block = xpOptions(this.config()).intervaloVozMinutos * 60000,
      awards = [];
    for (const [id, session] of this.sessions) {
      const current = eligible.get(id),
        elapsed = now - session.last;
      if (!current || current.canal !== session.canal || elapsed < 0 || elapsed > 90000) {
        this.sessions.delete(id);
        continue;
      }
      session.ms += elapsed;
      session.last = now;
      if (session.ms >= block) {
        session.ms %= block;
        const result = this.award({ id, ...current }, 'voz', now);
        if (result) awards.push(result);
      }
    }
    for (const [id, member] of eligible)
      if (!this.sessions.has(id)) this.sessions.set(id, { canal: member.canal, last: now, ms: 0 });
    return awards;
  }
  resetVoice() {
    this.sessions.clear();
  }
  membership(id, active) {
    const member = this.store.data.membros[id];
    if (member && member.ativo !== active) {
      member.ativo = active;
      this.store.save();
    }
    if (!active) this.sessions.delete(id);
  }
}
