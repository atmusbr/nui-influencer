<script setup>
/**
 * Visão do influencer. Três estados, nesta ordem de precedência:
 *
 *   sem perfil aprovado  → candidatura (ou "em análise") ao lado do guia do programa
 *   com perfil           → abas Meus Vídeos / Ranking / Loja
 *
 * O que decide não é a candidatura e sim `panel.profiles`: uma candidatura
 * aprovada pode ter tido os perfis removidos depois, e nesse caso a pessoa
 * precisa voltar a ver o formulário, não um painel vazio.
 */
import { computed, reactive, ref, watch } from "vue";
import fetchNui from "@utils/fetchNui";
import { notify } from "@stores/notifications";
import { theme } from "@stores/theme";
import {
  panel,
  setData,
  isInfluencer,
  hasPendingApplication,
  tierProgress,
  submitBlocker,
  videoStatus,
  pushDialog,
  popDialog,
} from "@stores/panel";
import { formatNumber, formatCompact, formatRelative, formatDateTime, platformColor } from "@utils/format";
import openUrl from "@utils/openUrl";
import ProgramGuide from "@components/ProgramGuide.vue";
import RankingView from "@components/RankingView.vue";
import ShopView from "@components/ShopView.vue";
import ProfileFields from "@components/ProfileFields.vue";
import PlatformIcon from "@components/PlatformIcon.vue";
import Container from "@components/Container.vue";
import Textarea from "@components/Textarea.vue";
import Dialog from "@components/Dialog.vue";
import Empty from "@components/Empty.vue";
import ActionButton from "@components/ActionButton.vue";
import Rocket from "@icons/Rocket.vue";
import Points from "@icons/Points.vue";
import Eye from "@icons/Eye.vue";
import Play from "@icons/Play.vue";
import Plus from "@icons/Plus.vue";
import Trophy from "@icons/Trophy.vue";
import Shop from "@icons/Shop.vue";
import Clock from "@icons/Clock.vue";
import Info from "@icons/Info.vue";
import Warning from "@icons/Warning.vue";
import Exchange from "@icons/Exchange.vue";
import Edit from "@icons/Edit.vue";

// Embutido dentro da aba "Meu Painel" do modo administrativo, o título vira o segundo cabeçalho da
// mesma tela — as abas continuam, o bloco de identidade sai.
defineProps({
  embedded: { type: Boolean, default: false },
});

const TABS = [
  { key: "videos", label: "Meus Vídeos", icon: Play },
  { key: "ranking", label: "Ranking", icon: Trophy },
  { key: "shop", label: "Loja", icon: Shop },
];

// Candidatura / troca de perfil
const form = reactive({ Profiles: {}, Message: "" });
const sending = ref(false);

// Troca de perfil de quem já está no programa — mesmo callback da candidatura, com Kind = 1.
const changing = ref(false);

watch(changing, (value) => (value ? pushDialog() : popDialog()));

/** Um pedido de troca em análise trava o botão; um reprovado precisa mostrar o motivo. */
const pendingChange = computed(() =>
  panel.application?.Kind === 1 && panel.application?.Status === 0 ? panel.application : null,
);

const rejectedChange = computed(() =>
  panel.application?.Kind === 1 && panel.application?.Status === 2 ? panel.application : null,
);

/**
 * Totais do histórico completo, para as legendas dos cards.
 *
 * `panel.stats` só cobre a janela de avaliação — é ela que define o nível. O histórico inteiro já
 * está no client (`panel.videos`), então somá-lo aqui não custa consulta e responde a pergunta que
 * o número da janela levanta: "então eu só fiz isso?".
 */
const totals = computed(() => {
  const approved = panel.videos.filter((video) => video.Status === 1);

  return {
    videos: approved.length,
    views: approved.reduce((sum, video) => sum + (video.Views || 0), 0),
  };
});

// Submissão de vídeo
const link = ref("");
const submitting = ref(false);

// Detalhe de um vídeo (histórico de aferições)
const detail = ref(null);
const measurements = ref([]);
const loadingDetail = ref(false);

watch(detail, (value) => (value ? pushDialog() : popDialog()));

const asArray = (value) => (Array.isArray(value) ? value : []);

/** Pedido de troca quando já há perfis; candidatura quando não há. */
const isExchange = computed(() => isInfluencer.value);

async function refresh() {
  const data = await fetchNui("Refresh", {});
  if (data) setData(data);
}

async function sendApplication() {
  const profiles = Object.entries(form.Profiles)
    .filter(([, value]) => String(value || "").trim() !== "")
    .map(([Platform, Identifier]) => ({ Platform, Identifier: String(Identifier).trim() }));

  if (profiles.length === 0) {
    notify({ type: "vermelho", title: "Atenção", text: "Informe pelo menos um perfil." });
    return;
  }

  sending.value = true;
  try {
    const response = await fetchNui("Apply", {
      Profiles: profiles,
      Message: form.Message,
      Kind: isExchange.value ? 1 : 0,
    });

    if (!response?.Success) {
      notify({ type: "vermelho", title: "Atenção", text: response?.Message || "Não foi possível enviar." });
      return;
    }

    notify({ type: "verde", title: "Tudo certo", text: response.Message });
    form.Profiles = {};
    form.Message = "";
    changing.value = false;
    await refresh();
  } finally {
    sending.value = false;
  }
}

/** Abre a troca já preenchida com os perfis atuais: quem troca um mexe em um, não redigita todos. */
function openChange() {
  form.Profiles = Object.fromEntries(panel.profiles.map((entry) => [entry.Platform, entry.Identifier]));
  form.Message = "";
  changing.value = true;
}

async function submitVideo() {
  const url = link.value.trim();

  if (!url) {
    notify({ type: "vermelho", title: "Atenção", text: "Cole o link do vídeo." });
    return;
  }

  submitting.value = true;
  try {
    const response = await fetchNui("Submit", { Url: url });

    if (!response?.Success) {
      notify({ type: "vermelho", title: "Atenção", text: response?.Message || "Não foi possível enviar." });
      return;
    }

    notify({ type: "verde", title: "Tudo certo", text: response.Message });
    link.value = "";
    await refresh();
  } finally {
    submitting.value = false;
  }
}

async function openDetail(video) {
  detail.value = video;
  measurements.value = [];

  // Só vídeo aprovado tem aferição; pendente e reprovado abririam uma lista vazia sem motivo.
  if (video.Status !== 1) return;

  loadingDetail.value = true;
  try {
    measurements.value = asArray(await fetchNui("Measurements", { Id: video.Id }));
  } finally {
    loadingDetail.value = false;
  }
}

async function open(url) {
  const result = await openUrl(url);

  if (result === "copied") {
    notify({ type: "amarelo", title: "Link copiado", text: "Cole no navegador para abrir." });
  }
}
</script>

<template>
  <div class="size-full flex flex-col gap-6 overflow-hidden">
    <div class="flex items-center gap-4 shrink-0">
      <div v-if="!embedded" class="flex items-center gap-3">
        <div
          :class="[
            'size-11 min-w-11 rounded-lg flex items-center justify-center ring-1',
            theme.grayscale ? 'bg-white/10 text-white ring-white/20' : 'bg-main/10 text-main ring-main/20',
          ]"
        >
          <Rocket class="size-5" />
        </div>
        <div>
          <h1 class="text-lg font-bold leading-4">INFLUENCERS</h1>
          <span class="text-xs text-white/40 font-bold leading-4">PROGRAMA DE PARCEIROS</span>
        </div>
      </div>

      <nav class="flex items-center gap-2 ml-auto">
        <button
          v-for="tab in TABS"
          :key="tab.key"
          type="button"
          :class="[
            'flex items-center gap-2 py-2.5 px-4 rounded-md text-sm font-bold transition-colors',
            panel.influencerScreen === tab.key
              ? theme.grayscale
                ? 'bg-white text-from'
                : 'bg-main text-mainText'
              : 'text-white/50 bg-white/5 hover:bg-white/10 hover:text-white',
          ]"
          @click="panel.influencerScreen = tab.key"
        >
          <component :is="tab.icon" class="size-4 min-w-4" />
          <span>{{ tab.label }}</span>
        </button>
      </nav>
    </div>

    <!-- Troca de aba com fade curto e `out-in`, igual ao painel administrativo. As chaves são
         obrigatórias: sem elas o Vue reaproveitaria o elemento e não haveria transição.
         Ranking e Loja vêm primeiro e SEM invólucro: os dois trazem o próprio dimensionamento na
         raiz (`ShopView` é `flex-1`, e envolvê-lo num div não-flex faz o painel de detalhe encolher
         para a altura do conteúdo em vez de ocupar a coluna inteira). -->
    <Transition name="fade-fast" mode="out-in">
      <RankingView v-if="panel.influencerScreen === 'ranking'" key="ranking" />
      <ShopView v-else-if="panel.influencerScreen === 'shop'" key="shop" />

      <!-- CANDIDATURA -->
      <div v-else-if="!isInfluencer" key="apply" class="stagger flex-1 flex gap-6 overflow-hidden">
        <div class="w-[26rem] shrink-0 flex flex-col gap-3 overflow-hidden">
          <!-- Em análise: o formulário some porque um segundo envio seria recusado pelo servidor, e
               deixá-lo visível só faria a pessoa preencher duas vezes para nada. -->
          <template v-if="hasPendingApplication">
            <Container class="flex-1 flex flex-col items-center justify-center gap-4 p-8 text-center overflow-y-auto scrollbar-hide">
              <div
                :class="[
                  'size-14 rounded-full flex items-center justify-center',
                  theme.grayscale ? 'bg-white/10 text-white' : 'bg-main/10 text-main',
                ]"
              >
                <Clock class="size-7" />
              </div>
              <div>
                <p class="font-bold">Candidatura em análise</p>
                <p class="text-sm text-white/40 mt-1">
                  Enviada {{ formatRelative(panel.application.CreatedAt) }}. Você recebe um aviso assim que houver resposta — não precisa manter o painel aberto.
                </p>
              </div>

              <!-- O que foi enviado. Sem isto, quem se candidatou dias atrás não tem como conferir se digitou
                   certo, e o único caminho seria perguntar a um administrador. -->
              <div class="w-full space-y-1.5 pt-2">
                <div
                  v-for="entry in panel.application?.Profiles || []"
                  :key="`${entry.Platform}-${entry.Identifier}`"
                  class="flex items-center gap-2.5 py-2 px-3 rounded-md bg-white/5 text-sm"
                >
                  <span
                    :class="['size-6 min-w-6 rounded flex items-center justify-center ring-1', platformColor(entry.Platform)]"
                  >
                    <PlatformIcon :platform="entry.Platform" class="size-3.5" />
                  </span>
                  <span class="truncate">{{ entry.Identifier }}</span>
                </div>
              </div>

              <p
                v-if="panel.application?.Message"
                class="w-full text-xs text-white/40 italic leading-relaxed text-left py-3 px-4 rounded-md bg-white/5"
              >
                "{{ panel.application?.Message }}"
              </p>
            </Container>
          </template>

          <!-- Mesmo cartão da tela de análise, e ele envolve a coluna inteira: aviso, campos e
               botão. Só o miolo rola — o botão fica ancorado no rodapé do cartão, no lugar onde
               estaria de qualquer jeito, sem depender de a pessoa rolar até o fim para achá-lo. -->
          <Container v-else class="flex-1 flex flex-col gap-3 p-5 overflow-hidden">
            <!-- Reprovada: o motivo fica acima do formulário, senão a pessoa reenviaria a mesma
                 coisa e seria reprovada pela mesma razão. -->
            <div
              v-if="panel.application?.Status === 2"
              class="flex items-start gap-2.5 py-3 px-4 rounded-md bg-red-500/10 ring-1 ring-red-500/20 shrink-0"
            >
              <Warning class="size-4 min-w-4 mt-0.5 text-red-400" />
              <div class="min-w-0">
                <p class="text-sm font-semibold text-red-400">Candidatura reprovada</p>
                <p class="text-xs text-white/50 mt-0.5 leading-relaxed">{{ panel.application.ReviewNote }}</p>
              </div>
            </div>

            <div class="flex-1 flex flex-col gap-3 overflow-y-auto scrollbar-hide">
              <ProfileFields v-model="form.Profiles" />

              <Textarea
                v-model="form.Message"
                label="Conte sobre seu conteúdo"
                placeholder="O que você publica, com que frequência, público que alcança..."
                :rows="4"
                :max="500"
              />
            </div>

            <button
              type="button"
              :disabled="sending"
              :class="[
                'w-full py-3 rounded-md text-sm font-bold transition-colors disabled:opacity-50 shrink-0',
                theme.grayscale ? 'bg-white text-from hover:bg-white/90' : 'bg-main text-mainText hover:bg-mainHover',
              ]"
              @click="sendApplication"
            >
              {{ sending ? "Enviando..." : "Enviar candidatura" }}
            </button>
          </Container>
        </div>

        <div class="flex-1 min-w-0"><ProgramGuide /></div>
      </div>

      <!-- MEUS VÍDEOS -->
      <div v-else key="videos" class="stagger flex-1 flex flex-col gap-4 overflow-hidden">
        <!-- Mesma grade do dashboard do streamer: oito células iguais, rótulo pequeno em caixa alta,
             valor grande e uma legenda que diz de que recorte aquele número é. Sem ícone e sem cor
             de destaque dentro do card — com oito células, qualquer um dos dois vira ruído. -->
        <div class="grid grid-cols-8 gap-2 shrink-0">
          <div class="py-3 px-4 rounded-md ring-1 ring-white/5 bg-white/5">
            <p class="text-[0.65rem] text-white/40 font-bold uppercase tracking-widest">Pontuação</p>
            <p class="text-xl font-semibold mt-0.5">{{ formatNumber(panel.score) }}</p>
            <p class="text-xs text-white/40">últimos {{ panel.scoreWindowDays }} dias</p>
          </div>
          <div class="py-3 px-4 rounded-md ring-1 ring-white/5 bg-white/5">
            <p class="text-[0.65rem] text-white/40 font-bold uppercase tracking-widest">Nível</p>
            <p class="text-xl font-semibold mt-0.5">{{ panel.tierName || "-" }}</p>
            <p v-if="tierProgress.next" class="text-xs text-white/40">
              +{{ formatNumber(tierProgress.needed) }} pro {{ tierProgress.name }}
            </p>
            <p v-else class="text-xs text-white/40">nível máximo</p>
          </div>
          <div class="py-3 px-4 rounded-md ring-1 ring-white/5 bg-white/5">
            <p class="text-[0.65rem] text-white/40 font-bold uppercase tracking-widest">Saldo</p>
            <p class="text-xl font-semibold mt-0.5">{{ formatNumber(panel.balance) }}</p>
            <p class="text-xs text-white/40">para resgatar</p>
          </div>
          <div class="py-3 px-4 rounded-md ring-1 ring-white/5 bg-white/5">
            <p class="text-[0.65rem] text-white/40 font-bold uppercase tracking-widest">Aprovados</p>
            <p class="text-xl font-semibold mt-0.5">{{ formatNumber(panel.stats?.Videos || 0) }}</p>
            <p class="text-xs text-white/40">{{ totals.videos }} no histórico</p>
          </div>

          <div class="py-3 px-4 rounded-md ring-1 ring-white/5 bg-white/5">
            <p class="text-[0.65rem] text-white/40 font-bold uppercase tracking-widest">Visualizações</p>
            <p class="text-xl font-semibold mt-0.5">{{ formatCompact(panel.stats?.Views || 0) }}</p>
            <p class="text-xs text-white/40">{{ formatCompact(totals.views) }} total</p>
          </div>
          <div class="py-3 px-4 rounded-md ring-1 ring-white/5 bg-white/5">
            <p class="text-[0.65rem] text-white/40 font-bold uppercase tracking-widest">Média/vídeo</p>
            <p class="text-xl font-semibold mt-0.5">{{ formatCompact(panel.stats?.Average || 0) }}</p>
            <p class="text-xs text-white/40">visualizações</p>
          </div>
          <div class="py-3 px-4 rounded-md ring-1 ring-white/5 bg-white/5">
            <p class="text-[0.65rem] text-white/40 font-bold uppercase tracking-widest">Melhor vídeo</p>
            <p class="text-xl font-semibold mt-0.5">{{ formatCompact(panel.stats?.Best || 0) }}</p>
            <p class="text-xs text-white/40">visualizações</p>
          </div>
          <div class="py-3 px-4 rounded-md ring-1 ring-white/5 bg-white/5">
            <p class="text-[0.65rem] text-white/40 font-bold uppercase tracking-widest">Em análise</p>
            <p class="text-xl font-semibold mt-0.5">{{ panel.quota?.Pending || 0 }}</p>
            <p class="text-xs text-white/40">de {{ panel.quota?.MaxPending || 0 }} por vez</p>
          </div>
        </div>

        <div v-if="tierProgress.next" class="h-1 rounded-full bg-white/10 overflow-hidden shrink-0">
          <div
            :class="['h-full rounded-full transition-all duration-500', theme.grayscale ? 'bg-white' : 'bg-main']"
            :style="{ width: `${Math.round(tierProgress.ratio * 100)}%` }"
          />
        </div>

        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <span
            v-for="profile in panel.profiles"
            :key="profile.Id"
            :class="['flex items-center gap-2 py-1.5 px-3 rounded-md text-sm ring-1', platformColor(profile.Platform)]"
          >
            <PlatformIcon :platform="profile.Platform" class="size-4 min-w-4" />
            <span class="font-semibold">{{ profile.Identifier }}</span>
            <Warning
              v-if="!profile.Enabled"
              v-tooltip="'Perfil desativado por um administrador — não aceita envios'"
              class="size-3.5 min-w-3.5 opacity-70"
            />
          </span>

          <span
            v-if="pendingChange"
            class="py-1.5 px-3 rounded-md text-sm ring-1 ring-amber-400/20 bg-amber-400/10 text-amber-400"
          >
            Troca de perfil em análise
          </span>
          <button
            v-else
            type="button"
            class="flex items-center gap-2 py-1.5 px-3 rounded-md text-sm text-white/50 bg-white/5 ring-1 ring-white/10 hover:bg-white/10 hover:text-white transition-colors"
            @click="openChange"
          >
            <Edit class="size-3.5 min-w-3.5" />
            <span>Trocar perfil</span>
          </button>
        </div>

        <div
          v-if="rejectedChange"
          class="py-2 px-4 rounded-md ring-1 ring-red-500/20 bg-red-500/10 shrink-0 text-xs"
        >
          <span class="font-semibold text-red-400">Troca de perfil reprovada</span>
          <span class="text-white/60"> · {{ rejectedChange.ReviewNote }}</span>
        </div>

        <!-- Enviar vídeo. Sem seletor de plataforma: o servidor descobre pelo domínio do link, e um
             seletor errado seria só mais uma forma de a submissão ser recusada. -->
        <div class="shrink-0 space-y-2">
          <div class="flex items-center gap-2">
            <Container
              :class="[
                'flex-1 flex items-center gap-3 py-2.5 px-4 transition',
                theme.grayscale ? 'focus-within:ring-white' : 'focus-within:ring-main',
              ]"
            >
              <Plus class="size-4 min-w-4 text-white/30" />
              <input
                v-model="link"
                type="text"
                class="flex-1 min-w-0 bg-transparent text-sm placeholder:text-white/25"
                placeholder="Cole aqui o link do Reel, Short ou TikTok"
                maxlength="255"
                :disabled="!!submitBlocker"
                @keyup.enter="submitVideo"
              />
            </Container>

            <button
              type="button"
              :disabled="submitting || !!submitBlocker"
              :class="[
                'py-3 px-6 rounded-md text-sm font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed',
                theme.grayscale ? 'bg-white text-from hover:bg-white/90' : 'bg-main text-mainText hover:bg-mainHover',
              ]"
              @click="submitVideo"
            >
              {{ submitting ? "Enviando..." : "Enviar" }}
            </button>
          </div>

          <!-- A cota fica visível o tempo todo: um botão que recusa sem avisar quanto falta faz o
               jogador descobrir o limite esbarrando nele. -->
          <p class="text-xs flex items-center gap-1.5 px-1" :class="submitBlocker ? 'text-amber-400' : 'text-white/30'">
            <Info class="size-3.5 min-w-3.5" />
            <span v-if="submitBlocker">{{ submitBlocker }}</span>
            <span v-else>
              {{ (panel.quota?.Max || 0) - (panel.quota?.Used || 0) }} envio(s) restantes hoje ·
              {{ panel.quota?.Pending || 0 }} de {{ panel.quota?.MaxPending || 0 }} em análise
            </span>
          </p>
        </div>

        <div class="flex-1 flex gap-5 overflow-hidden">
          <div class="flex-1 flex flex-col gap-2 overflow-hidden">
            <p class="text-xs uppercase tracking-widest font-bold text-white/40 shrink-0">Histórico</p>

            <div class="flex-1 overflow-hidden overflow-y-auto scrollbar-hide">
              <Empty v-if="panel.videos.length === 0" text="Você ainda não enviou nenhum vídeo." />

              <div v-else class="space-y-2">
                <button
                  v-for="video in panel.videos"
                  :key="video.Id"
                  type="button"
                  class="w-full flex items-center gap-4 py-2.5 px-4 rounded-md ring-1 ring-white/5 bg-white/5 hover:bg-white/10 transition-colors text-left"
                  @click="openDetail(video)"
                >
                  <span
                    :class="['size-8 min-w-8 rounded flex items-center justify-center ring-1', platformColor(video.Platform)]"
                  >
                    <PlatformIcon :platform="video.Platform" class="size-4" />
                  </span>

                  <div class="flex-1 min-w-0">
                    <p class="text-sm truncate">{{ video.Title || video.Url }}</p>
                    <p class="text-xs text-white/30">
                      Enviado {{ formatRelative(video.SubmittedAt) }}
                      <span v-if="video.Status === 2 && video.ReviewNote"> · {{ video.ReviewNote }}</span>
                    </p>
                  </div>

                  <span
                    v-if="video.Status === 1"
                    v-tooltip="'Visualizações na última aferição'"
                    class="flex items-center gap-1.5 text-sm text-white/50 shrink-0"
                  >
                    <Eye class="size-3.5 min-w-3.5" />{{ formatCompact(video.Views) }}
                  </span>

                  <span
                    v-if="video.Status === 1"
                    :class="['flex items-center gap-1.5 text-sm font-bold shrink-0 w-20 justify-end', theme.grayscale ? 'text-white' : 'text-main']"
                  >
                    <Points class="size-4 min-w-4" />{{ formatNumber(video.Score) }}
                  </span>

                  <span
                    :class="[
                      'py-1 px-2.5 rounded text-xs font-semibold ring-1 shrink-0 w-24 text-center',
                      videoStatus(video).tone,
                      videoStatus(video).ring,
                      videoStatus(video).bg,
                    ]"
                  >
                    {{ videoStatus(video).label }}
                  </span>
                </button>
              </div>
            </div>
          </div>

          <!-- Coluna à direita em vez de faixa horizontal: os lançamentos são poucos e curtos, e
               empilhados em largura total roubavam da lista ao lado a altura que ela usa de verdade.
               Sem esta coluna, pontos creditados por um admin apareceriam do nada nos cards acima. -->
          <div v-if="panel.adjustments.length > 0" class="w-72 shrink-0 flex flex-col gap-2 overflow-hidden">
            <p class="text-xs uppercase tracking-widest font-bold text-white/40 shrink-0">
              Ajustes da administração
            </p>
            <div class="flex-1 overflow-y-auto scrollbar-hide space-y-1.5">
              <div
                v-for="entry in panel.adjustments"
                :key="entry.Id"
                class="py-2 px-3 rounded-md ring-1 ring-white/5 bg-white/5"
              >
                <p class="flex items-center justify-between gap-2 text-xs">
                  <b :class="entry.Score > 0 ? 'text-emerald-400' : 'text-red-400'">
                    {{ entry.Score > 0 ? "+" : "" }}{{ formatNumber(entry.Score) }}
                  </b>
                  <span class="text-white/30 truncate">
                    {{ entry.CreatedByName }} · {{ formatRelative(entry.CreatedAt) }}
                  </span>
                </p>
                <p class="text-xs text-white/40 mt-1 leading-relaxed">{{ entry.Reason }}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

    </Transition>

    <!-- TROCA DE PERFIL -->
    <Dialog
      :show="changing"
      title="Trocar perfil"
      :icon="Edit"
      confirm-text="Enviar pedido"
      :loading="sending"
      @close="changing = false"
      @confirm="sendApplication"
    >
      <div class="space-y-3 text-left">
        <p class="text-sm text-white/60 text-center">
          O pedido descreve o conjunto <b>completo</b> de perfis. Deixar uma plataforma em branco
          remove o perfil dela do programa.
        </p>

        <ProfileFields v-model="form.Profiles" />

        <Textarea
          v-model="form.Message"
          label="Motivo da troca"
          placeholder="Ex.: mudei de conta, a antiga foi derrubada"
          :rows="3"
          :max="500"
        />

        <small class="block text-white/40 text-xs px-1">
          Os vídeos já aprovados continuam valendo — a pontuação deles sai da janela sozinha com o
          tempo, não é apagada por trocar de conta.
        </small>
      </div>
    </Dialog>

    <!-- DETALHE DO VÍDEO -->
    <Dialog
      :show="!!detail"
      title="Detalhes do vídeo"
      :icon="Play"
      confirm-text="Fechar"
      width="w-[32rem]"
      @close="detail = null"
      @confirm="detail = null"
    >
      <div v-if="detail" class="space-y-3 text-left">
        <div class="flex items-center gap-3">
          <span :class="['size-9 min-w-9 rounded flex items-center justify-center ring-1', platformColor(detail.Platform)]">
            <PlatformIcon :platform="detail.Platform" class="size-4" />
          </span>
          <div class="flex-1 min-w-0">
            <p class="text-sm font-semibold truncate">{{ detail.Title || detail.Platform }}</p>
            <p class="text-xs text-white/30">Enviado em {{ formatDateTime(detail.SubmittedAt) }}</p>
          </div>
          <ActionButton type="tertiary" :icon="Exchange" tooltip="Abrir o vídeo" @click="open(detail.Url)" />
        </div>

        <div
          v-if="detail.Status === 2 && detail.ReviewNote"
          class="flex items-start gap-2.5 py-2.5 px-3 rounded-md bg-red-500/10 ring-1 ring-red-500/20"
        >
          <Warning class="size-4 min-w-4 mt-0.5 text-red-400" />
          <p class="text-xs text-white/50 leading-relaxed">{{ detail.ReviewNote }}</p>
        </div>

        <template v-if="detail.Status === 1">
          <p class="text-xs uppercase tracking-widest font-bold text-white/40">Aferições</p>

          <div v-if="loadingDetail" class="text-xs text-white/30 py-2">Carregando...</div>

          <div v-else class="space-y-1.5">
            <div
              v-for="entry in measurements"
              :key="entry.Id"
              class="flex items-center gap-3 py-2 px-3 rounded bg-white/5 text-xs"
            >
              <span class="flex items-center gap-1.5 text-white/50 w-24">
                <Eye class="size-3.5 min-w-3.5" />{{ formatCompact(entry.Views) }}
              </span>
              <b :class="['w-16', entry.Score >= 0 ? 'text-emerald-400' : 'text-red-400']">
                {{ entry.Score > 0 ? "+" : "" }}{{ formatNumber(entry.Score) }}
              </b>
              <span class="flex-1 text-white/30 text-right">{{ formatDateTime(entry.CreatedAt) }}</span>
            </div>
          </div>

          <p class="text-xs text-white/30 leading-relaxed">
            Cada linha é uma medição feita por um administrador, e o valor é a diferença creditada
            naquele momento. Quando as visualizações crescerem, o vídeo pode ser re-aferido e você
            recebe só o que ainda não recebeu.
          </p>
        </template>
      </div>
    </Dialog>
  </div>
</template>
