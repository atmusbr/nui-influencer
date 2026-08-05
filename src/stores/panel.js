import { computed, reactive } from "vue";

/**
 * Estado reativo do painel de influencers. Singleton simples (mesmo padrão de
 * theme.js/notifications.js) — sem Pinia. App.vue escreve aqui a partir dos
 * eventos NUI; as telas leem e mutam diretamente.
 *
 * Um único painel atende os dois públicos: `isAdmin` (decidido no servidor,
 * nunca no client) escolhe entre a visão do influencer e a administrativa.
 */
export const panel = reactive({
  isOpen: false,
  isAdmin: false,
  screen: "queue", // aba corrente do modo admin
  // Aba do influencer: "videos" | "ranking" | "shop". Separada de `screen` porque a visão do
  // influencer também é embutida numa aba do painel administrativo — uma variável só faria as duas
  // navegações brigarem pelo mesmo estado.
  influencerScreen: "videos",
  platforms: [],

  // Visão do influencer
  application: null, // { Id, Profiles, Message, Kind, Status, ReviewNote, CreatedAt }
  profiles: [],
  videos: [],
  adjustments: [], // lançamentos manuais de pontos feitos por administradores
  stats: null, // agregados da janela (ver StatsOf no servidor)
  quota: null, // { Used, Max, Pending, MaxPending }
  score: 0,
  // Saldo da loja: acumulado menos resgatado. NÃO é `score` — aquele é a pontuação da janela, que
  // define a hierarquia e nunca é gasta. Ver server/shop.lua.
  balance: 0,
  tier: null,
  tierName: null,
  scoreWindowDays: 30,
  tierThresholds: {},
  tierNames: {},
  tiers: [], // escada completa { Tier, Score, Name, Salary, Backpack }, do topo para a base
  rules: null, // parâmetros públicos de pontuação, para a tela de candidatura explicar o programa
  updatedAt: 0,

  // Visão do admin
  settings: null,
  // Tamanho das duas filas, no payload de abertura: é o número que decide se o admin precisa sentar
  // e revisar agora, e ele precisa aparecer no menu ANTES de a aba ser aberta.
  queueSize: 0,
  applicationsSize: 0,

  // Contador (não booleano) pra suportar dialogs aninhados: só permite o
  // Escape do App fechar o painel quando nenhum dialog filho está aberto.
  openDialogs: 0,
});

export function pushDialog() {
  panel.openDialogs++;
}

export function popDialog() {
  panel.openDialogs = Math.max(0, panel.openDialogs - 1);
}

/**
 * Uma tabela Lua vazia serializa como `{}`, não `[]` — o encoder não distingue
 * array vazio de objeto vazio. Sem essa normalização, um influencer sem perfis
 * receberia um objeto onde a tela espera lista, e o primeiro `.filter` quebraria.
 */
const asArray = (value) => (Array.isArray(value) ? value : []);

/** Aplica o payload de `influencer:Data` (abertura e recarga). */
export function setData(data) {
  panel.isAdmin = !!data?.IsAdmin;
  panel.platforms = asArray(data?.Platforms);
  panel.application = data?.Application || null;
  panel.profiles = asArray(data?.Profiles);
  panel.videos = asArray(data?.Videos);
  panel.adjustments = asArray(data?.Adjustments);
  panel.stats = data?.Stats || null;
  panel.quota = data?.Quota || null;
  panel.score = data?.Score || 0;
  panel.balance = data?.Balance || 0;
  panel.tier = data?.Tier ?? null;
  panel.tierName = data?.TierName ?? null;
  panel.scoreWindowDays = data?.ScoreWindowDays || 30;
  panel.updatedAt = data?.UpdatedAt || 0;
  panel.queueSize = data?.QueueSize || 0;
  panel.applicationsSize = data?.ApplicationsSize || 0;
  // Chega como array de { Tier, Score, Name } — convertido aqui para mapas por nível.
  const thresholds = asArray(data?.TierThresholds);
  panel.tierThresholds = Object.fromEntries(
    thresholds.map((entry) => [entry.Tier, Number(entry.Score) || 0]),
  );
  panel.tierNames = Object.fromEntries(thresholds.map((entry) => [entry.Tier, entry.Name]));
  // Índice 1 é o topo; a escada é exibida de baixo para cima, na ordem em que se progride.
  panel.tiers = [...thresholds].sort((a, b) => b.Tier - a.Tier);
  panel.rules = data?.Rules || panel.rules;
  panel.settings = data?.Settings || panel.settings;
}

/**
 * O jogador está no programa quando tem ao menos um perfil aprovado — não pela
 * candidatura, que pode ter sido reprovada depois ou ter os perfis removidos.
 */
export const isInfluencer = computed(() => panel.profiles.length > 0);

/** 0 pendente | 1 aprovada | 2 reprovada */
export const hasPendingApplication = computed(() => panel.application?.Status === 0);

/**
 * Quanto o vídeo renderia com uma dada audiência, espelhando VideoScore no
 * servidor. Existe para o admin ver o resultado enquanto digita as views, em vez
 * de aprovar às cegas e descobrir o número depois.
 */
export function estimateScore(views) {
  const rules = panel.rules || {};
  const weight = Number(rules.ViewWeight) || 0;
  const cap = Number(rules.MaxScorePerVideo) || Infinity;

  return Math.floor(Math.min((Number(views) || 0) * weight, cap));
}

/**
 * Rótulo e cor de um status de vídeo. Fica aqui, e não espalhado nas telas,
 * porque os três lugares que mostram vídeo (histórico do influencer, fila do
 * admin e detalhe) precisam dizer exatamente a mesma coisa.
 *
 * 0 pendente | 1 aprovado | 2 reprovado
 */
export function videoStatus(video) {
  if (video?.Status === 1) {
    return { label: "Aprovado", tone: "text-emerald-400", ring: "ring-emerald-400/20", bg: "bg-emerald-400/10" };
  }

  if (video?.Status === 2) {
    return { label: "Reprovado", tone: "text-red-400", ring: "ring-red-400/20", bg: "bg-red-400/10" };
  }

  return { label: "Em análise", tone: "text-amber-400", ring: "ring-amber-400/20", bg: "bg-amber-400/10" };
}

/**
 * Por que a submissão está bloqueada agora, se estiver.
 *
 * Espelha `CanSubmit` no servidor, na mesma ordem. O servidor continua sendo
 * quem decide — isto existe só para o botão explicar o bloqueio antes do clique,
 * em vez de o jogador descobrir o limite esbarrando nele.
 */
export const submitBlocker = computed(() => {
  const quota = panel.quota;
  if (!quota) return null;

  if (quota.Pending >= quota.MaxPending) {
    return `Você tem ${quota.Pending} vídeos aguardando revisão (limite ${quota.MaxPending}).`;
  }

  if (quota.Used >= quota.Max) {
    return `Você já enviou ${quota.Used} vídeos nas últimas 24 horas (limite ${quota.Max}).`;
  }

  return null;
});

/** Próximo nível e quanto falta, para a barra de progresso do dashboard. */
export const tierProgress = computed(() => {
  const current = panel.tier ?? 5;
  // Índice 1 é o topo da hierarquia, então "próximo" é o índice imediatamente menor.
  const next = current > 1 ? current - 1 : null;
  if (next === null) return { next: null, name: null, needed: 0, ratio: 1 };

  const target = Number(panel.tierThresholds[next] ?? 0);
  const base = Number(panel.tierThresholds[current] ?? 0);
  const span = Math.max(target - base, 1);

  return {
    next,
    name: panel.tierNames[next] || `nível ${next}`,
    target,
    needed: Math.max(target - panel.score, 0),
    ratio: Math.min(Math.max((panel.score - base) / span, 0), 1),
  };
});
