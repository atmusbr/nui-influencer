<script setup>
/**
 * Visão administrativa: fila de revisão, candidaturas, influencers e loja.
 *
 * A fila vem primeiro porque é o gargalo: com aprovação manual, a velocidade com
 * que os vídeos são revisados É a velocidade do programa. Por isso ela abre por
 * padrão e carrega o contador antes de a aba ser aberta.
 *
 * "Meu Painel" existe porque o admin também é jogador: sem ela, quem tem permissão
 * administrativa nunca alcançaria o próprio formulário de candidatura nem o
 * próprio histórico.
 */
import { computed, reactive, ref, watch } from "vue";
import fetchNui from "@utils/fetchNui";
import { notify } from "@stores/notifications";
import { theme } from "@stores/theme";
import { panel, setData, videoStatus, pushDialog, popDialog } from "@stores/panel";
import { formatNumber, formatCompact, formatRelative, formatDateTime, platformColor } from "@utils/format";
import openUrl from "@utils/openUrl";
import ReviewDialog from "@components/ReviewDialog.vue";
import SettingsDialog from "@components/SettingsDialog.vue";
import InfluencerView from "@components/InfluencerView.vue";
import ShopAdmin from "@components/ShopAdmin.vue";
import ProfileFields from "@components/ProfileFields.vue";
import PlatformIcon from "@components/PlatformIcon.vue";
import SearchInput from "@components/SearchInput.vue";
import Container from "@components/Container.vue";
import ActionButton from "@components/ActionButton.vue";
import Dialog from "@components/Dialog.vue";
import Input from "@components/Input.vue";
import Textarea from "@components/Textarea.vue";
import Empty from "@components/Empty.vue";
import Creative from "@icons/Creative.vue";
import Inbox from "@icons/Inbox.vue";
import Play from "@icons/Play.vue";
import Trophy from "@icons/Trophy.vue";
import Shop from "@icons/Shop.vue";
import Points from "@icons/Points.vue";
import Eye from "@icons/Eye.vue";
import Wallet from "@icons/Wallet.vue";
import Check from "@icons/Check.vue";
import Close from "@icons/Close.vue";
import Trash from "@icons/Trash.vue";
import Edit from "@icons/Edit.vue";
import Plus from "@icons/Plus.vue";
import Exchange from "@icons/Exchange.vue";
import Warning from "@icons/Warning.vue";
import SettingsIcon from "@icons/Settings.vue";

const TABS = [
  { key: "queue", label: "Fila", icon: Play },
  { key: "applications", label: "Candidaturas", icon: Inbox },
  { key: "influencers", label: "Influencers", icon: Trophy },
  { key: "shop", label: "Loja", icon: Shop },
  { key: "mine", label: "Meu Painel", icon: Creative },
];

const queue = ref([]);
const applications = ref([]);
const influencers = ref([]);
const search = ref("");
const showSettings = ref(false);

// Revisão de vídeo — o índice fica aqui e não no dialog para a navegação
// próximo/anterior percorrer a mesma lista que a tela mostra.
const reviewIndex = ref(null);

// Candidatura
const reviewing = ref(null);
const reviewApprove = ref(true);
const reviewNote = ref("");
const savingReview = ref(false);

// Ajuste manual de pontos
const adjusting = ref(null);
const adjustForm = reactive({ Score: 500, Reason: "" });
const savingAdjust = ref(false);

// Re-aferição de um vídeo já aprovado
const remeasuring = ref(null);
const remeasureViews = ref(0);
const savingRemeasure = ref(false);

// Cadastro manual
const adding = ref(false);
const addForm = reactive({ Passport: "", Profiles: {} });
const savingAdd = ref(false);

// Edição de perfil
const editing = ref(null);
const editIdentifier = ref("");
const savingEdit = ref(false);

const removing = ref(null);
const savingRemove = ref(false);

// Detalhe expandido de um influencer
const selected = ref(null);
const videos = ref([]);
const adjustments = ref([]);

const asArray = (value) => (Array.isArray(value) ? value : []);

const filtered = computed(() => {
  const query = search.value.toLowerCase().trim();
  return influencers.value.filter(
    (item) => !query || item.Name.toLowerCase().includes(query) || String(item.Passport).includes(query),
  );
});

watch(reviewIndex, (value) => (value === null ? popDialog() : pushDialog()));
watch(reviewing, (value) => (value ? pushDialog() : popDialog()));
watch(adjusting, (value) => (value ? pushDialog() : popDialog()));
watch(remeasuring, (value) => (value ? pushDialog() : popDialog()));
watch(adding, (value) => (value ? pushDialog() : popDialog()));
watch(editing, (value) => (value ? pushDialog() : popDialog()));
watch(removing, (value) => (value ? pushDialog() : popDialog()));
watch(showSettings, (value) => (value ? pushDialog() : popDialog()));

async function refresh() {
  const data = await fetchNui("Refresh", {});
  if (data) setData(data);
}

async function loadQueue() {
  queue.value = asArray(await fetchNui("Queue", { Status: 0 }));
}

async function loadApplications() {
  applications.value = asArray(await fetchNui("Applications", 0));
}

async function loadInfluencers() {
  influencers.value = asArray(await fetchNui("Influencers", {}));
}

watch(
  () => panel.screen,
  (screen) => {
    if (screen === "queue") loadQueue();
    if (screen === "applications") loadApplications();
    if (screen === "influencers") loadInfluencers();
  },
  { immediate: true },
);

/**
 * Depois de revisar, o item sai da fila e o dialog fica no MESMO índice — que
 * agora aponta para o próximo vídeo. É o que faz revisar em lote fluir sem
 * fechar e reabrir. Quando o revisado era o último, o dialog fecha.
 */
async function onReviewed(index) {
  queue.value.splice(index, 1);
  if (index >= queue.value.length) reviewIndex.value = null;
  await refresh();
}

async function confirmApplication() {
  savingReview.value = true;
  try {
    const response = await fetchNui("Review", {
      Id: reviewing.value.Id,
      Approve: reviewApprove.value,
      Note: reviewNote.value,
    });

    if (!response?.Success) {
      notify({ type: "vermelho", title: "Atenção", text: response?.Message || "Não foi possível revisar." });
      return;
    }

    notify({ type: "verde", title: "Tudo certo", text: response.Message });
    reviewing.value = null;
    await loadApplications();
    await refresh();
  } finally {
    savingReview.value = false;
  }
}

function openAdjust(influencer) {
  adjusting.value = influencer;
  adjustForm.Score = 500;
  adjustForm.Reason = "";
}

async function confirmAdjust() {
  savingAdjust.value = true;
  try {
    const response = await fetchNui("Adjust", {
      Passport: adjusting.value.Passport,
      Score: adjustForm.Score,
      Reason: adjustForm.Reason,
    });

    if (!response?.Success) {
      notify({ type: "vermelho", title: "Atenção", text: response?.Message || "Não foi possível ajustar." });
      return;
    }

    notify({ type: "verde", title: "Tudo certo", text: response.Message });
    adjusting.value = null;
    await loadInfluencers();
  } finally {
    savingAdjust.value = false;
  }
}

function openRemeasure(video) {
  remeasuring.value = video;
  remeasureViews.value = video.Views || 0;
}

async function confirmRemeasure() {
  savingRemeasure.value = true;
  try {
    const response = await fetchNui("Remeasure", {
      Id: remeasuring.value.Id,
      Views: remeasureViews.value,
    });

    if (!response?.Success) {
      notify({ type: "vermelho", title: "Atenção", text: response?.Message || "Não foi possível aferir." });
      return;
    }

    notify({ type: "verde", title: "Tudo certo", text: response.Message });
    remeasuring.value = null;
    if (selected.value) await expand(selected.value);
    await loadInfluencers();
  } finally {
    savingRemeasure.value = false;
  }
}

function openAdd() {
  adding.value = true;
  addForm.Passport = "";
  addForm.Profiles = {};
}

async function confirmAdd() {
  const profiles = Object.entries(addForm.Profiles)
    .filter(([, value]) => String(value || "").trim() !== "")
    .map(([Platform, Identifier]) => ({ Platform, Identifier: String(Identifier).trim() }));

  savingAdd.value = true;
  try {
    const response = await fetchNui("AddInfluencer", { Passport: addForm.Passport, Profiles: profiles });

    if (!response?.Success) {
      notify({ type: "vermelho", title: "Atenção", text: response?.Message || "Não foi possível cadastrar." });
      return;
    }

    notify({ type: "verde", title: "Tudo certo", text: response.Message });
    adding.value = false;
    await loadInfluencers();
  } finally {
    savingAdd.value = false;
  }
}

function openEdit(profile) {
  editing.value = profile;
  editIdentifier.value = profile.Identifier;
}

async function confirmEdit() {
  savingEdit.value = true;
  try {
    const response = await fetchNui("EditProfile", { Id: editing.value.Id, Identifier: editIdentifier.value });

    if (!response?.Success) {
      notify({ type: "vermelho", title: "Atenção", text: response?.Message || "Não foi possível salvar." });
      return;
    }

    notify({ type: "verde", title: "Tudo certo", text: response.Message });
    editing.value = null;
    await loadInfluencers();
  } finally {
    savingEdit.value = false;
  }
}

async function toggleProfile(profile) {
  const response = await fetchNui("ToggleProfile", { Id: profile.Id });

  if (!response?.Success) {
    notify({ type: "vermelho", title: "Atenção", text: response?.Message || "Não foi possível alterar." });
    return;
  }

  notify({ type: "verde", title: "Tudo certo", text: response.Message });
  await loadInfluencers();
}

async function confirmRemove() {
  savingRemove.value = true;
  try {
    const response = await fetchNui("RemoveProfile", { Id: removing.value.Id });

    if (!response?.Success) {
      notify({ type: "vermelho", title: "Atenção", text: response?.Message || "Não foi possível remover." });
      return;
    }

    notify({ type: "verde", title: "Tudo certo", text: response.Message });
    removing.value = null;
    selected.value = null;
    await loadInfluencers();
  } finally {
    savingRemove.value = false;
  }
}

async function expand(influencer) {
  // Segundo clique na mesma linha recolhe: sem isso a única forma de fechar o detalhe seria abrir
  // outro, e a lista ficaria permanentemente com uma linha expandida.
  if (selected.value?.Passport === influencer.Passport && videos.value.length > 0) {
    selected.value = null;
    return;
  }

  selected.value = influencer;
  videos.value = asArray(await fetchNui("Videos", { Passport: influencer.Passport }));
  adjustments.value = asArray(await fetchNui("Adjustments", { Passport: influencer.Passport }));
}

async function open(url) {
  const result = await openUrl(url);

  if (result === "copied") {
    notify({ type: "amarelo", title: "Link copiado", text: "Cole no navegador para abrir." });
  }
}
</script>

<template>
  <div class="size-full flex flex-col gap-5 overflow-hidden">
    <div class="flex items-start justify-between gap-4 shrink-0">
      <div class="flex items-center gap-3">
        <div
          :class="[
            'size-11 min-w-11 rounded-lg flex items-center justify-center ring-1',
            theme.grayscale ? 'bg-white/10 text-white ring-white/20' : 'bg-main/10 text-main ring-main/20',
          ]"
        >
          <Creative class="size-5" />
        </div>
        <div>
          <h1 class="text-lg font-bold leading-4">INFLUENCERS</h1>
          <span class="text-xs text-white/40 font-bold leading-4">PAINEL ADMINISTRATIVO</span>
        </div>
      </div>

      <div class="flex items-center gap-2">
        <nav class="flex items-center gap-2">
          <button
            v-for="tab in TABS"
            :key="tab.key"
            type="button"
            :class="[
              'flex items-center gap-2 py-2.5 px-4 rounded-md text-sm font-bold transition-colors',
              panel.screen === tab.key
                ? theme.grayscale
                  ? 'bg-white text-from'
                  : 'bg-main text-mainText'
                : 'text-white/50 bg-white/5 hover:bg-white/10 hover:text-white',
            ]"
            @click="panel.screen = tab.key"
          >
            <component :is="tab.icon" class="size-4 min-w-4" />
            <span>{{ tab.label }}</span>
            <!-- O contador vem do payload de abertura, não da aba: um backlog que só aparece
                 depois de clicar é um backlog que ninguém vê. -->
            <span
              v-if="tab.key === 'queue' && panel.queueSize > 0"
              class="py-0.5 px-1.5 rounded text-xs bg-red-500 text-white"
            >
              {{ panel.queueSize }}
            </span>
            <span
              v-if="tab.key === 'applications' && panel.applicationsSize > 0"
              class="py-0.5 px-1.5 rounded text-xs bg-red-500 text-white"
            >
              {{ panel.applicationsSize }}
            </span>
          </button>
        </nav>
        <ActionButton
          type="primary"
          size="md"
          :icon="SettingsIcon"
          tooltip="Configurações"
          @click="showSettings = true"
        />
      </div>
    </div>

    <!-- Troca de aba com fade curto e `out-in`: sem isso o conteúdo pula de uma tela para outra no
         mesmo quadro. Cada ramo precisa de :key porque todos são <div> — sem chave o Vue
         reaproveitaria o elemento e não haveria transição. -->
    <Transition name="fade-fast" mode="out-in">
      <!-- FILA -->
      <div v-if="panel.screen === 'queue'" key="queue" class="stagger flex-1 flex flex-col gap-3 overflow-hidden">
        <div class="flex-1 overflow-hidden overflow-y-auto scrollbar-hide">
          <Empty v-if="queue.length === 0" text="Nenhum vídeo aguardando revisão." />

          <div v-else class="space-y-2">
            <div
              v-for="(video, index) in queue"
              :key="video.Id"
              class="flex items-center gap-4 py-3 px-5 rounded-md ring-1 ring-white/5 bg-white/5"
            >
              <span :class="['size-9 min-w-9 rounded flex items-center justify-center ring-1', platformColor(video.Platform)]">
                <PlatformIcon :platform="video.Platform" class="size-4" />
              </span>

              <div class="w-56 shrink-0 min-w-0">
                <p class="text-sm font-semibold truncate">{{ video.Name }}</p>
                <p class="text-xs text-white/30">
                  {{ video.Passport }} · enviado {{ formatRelative(video.SubmittedAt) }}
                </p>
              </div>

              <p class="flex-1 min-w-0 text-xs text-white/40 truncate">{{ video.Title || video.Url }}</p>

              <!-- Os perfis do dono ficam na linha porque é a única pista de autoria que existe em
                   Reel e Short antes de abrir o vídeo. -->
              <div class="flex items-center gap-1.5 shrink-0">
                <span
                  v-for="profile in video.Profiles || []"
                  :key="profile.Id"
                  v-tooltip="`${profile.Platform}: ${profile.Identifier}`"
                  :class="['size-6 min-w-6 rounded flex items-center justify-center ring-1', platformColor(profile.Platform)]"
                >
                  <PlatformIcon :platform="profile.Platform" class="size-3" />
                </span>
              </div>

              <div class="flex items-center gap-2 shrink-0">
                <ActionButton type="tertiary" :icon="Exchange" tooltip="Abrir o vídeo" @click="open(video.Url)" />
                <ActionButton type="primary" :icon="Check" tooltip="Revisar" @click="reviewIndex = index" />
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- CANDIDATURAS -->
      <div
        v-else-if="panel.screen === 'applications'"
        key="applications"
        class="stagger flex-1 flex flex-col gap-3 overflow-hidden"
      >
        <div class="flex-1 overflow-hidden overflow-y-auto scrollbar-hide">
          <Empty v-if="applications.length === 0" text="Nenhum pedido pendente." />

          <div v-else class="space-y-2">
            <div
              v-for="application in applications"
              :key="application.Id"
              class="flex items-stretch rounded-md ring-1 ring-white/5 bg-white/5 overflow-hidden"
            >
              <!-- Faixa de cor pelo tipo: é a diferença que mais muda a decisão do admin, e um
                   ícone pequeno ao lado do nome passava batido. -->
              <div
                :class="[
                  'w-1 shrink-0',
                  application.Kind === 1 ? 'bg-amber-400/60' : theme.grayscale ? 'bg-white/40' : 'bg-main/60',
                ]"
              />

              <div class="flex-1 min-w-0 flex items-center gap-5 py-3 px-5">
                <div class="w-56 shrink-0 min-w-0">
                  <p class="text-sm font-semibold truncate">{{ application.Name }}</p>
                  <p class="text-xs text-white/30">
                    {{ application.Kind === 1 ? "Troca de perfil" : "Candidatura" }} ·
                    {{ formatRelative(application.CreatedAt) }}
                  </p>
                </div>

                <div class="w-56 shrink-0 flex flex-wrap items-center gap-1.5">
                  <span
                    v-for="profile in application.Profiles"
                    :key="profile.Platform"
                    :class="['flex items-center gap-1.5 py-1 px-2 rounded text-xs ring-1', platformColor(profile.Platform)]"
                  >
                    <PlatformIcon :platform="profile.Platform" class="size-3.5 min-w-3.5" />
                    <span class="max-w-24 truncate">{{ profile.Identifier }}</span>
                  </span>
                </div>

                <p class="flex-1 min-w-0 text-xs text-white/40 line-clamp-2 leading-relaxed">
                  {{ application.Message || "Sem mensagem." }}
                </p>

                <div class="flex items-center gap-2 shrink-0">
                  <ActionButton
                    type="edit"
                    :icon="Check"
                    tooltip="Aprovar"
                    @click="((reviewing = application), (reviewApprove = true), (reviewNote = ''))"
                  />
                  <ActionButton
                    type="destroy"
                    :icon="Close"
                    tooltip="Reprovar"
                    @click="((reviewing = application), (reviewApprove = false), (reviewNote = ''))"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- INFLUENCERS -->
      <div
        v-else-if="panel.screen === 'influencers'"
        key="influencers"
        class="stagger flex-1 flex flex-col gap-3 overflow-hidden"
      >
        <div class="flex items-center gap-2 shrink-0">
          <SearchInput v-model="search" placeholder="Buscar por nome ou passaporte..." class="flex-1" />
          <ActionButton type="primary" size="md" :icon="Plus" tooltip="Cadastrar manualmente" @click="openAdd" />
        </div>

        <div class="flex-1 overflow-hidden overflow-y-auto scrollbar-hide">
          <Empty v-if="filtered.length === 0" text="Nenhum influencer cadastrado." />

          <div v-else class="space-y-2">
            <div v-for="item in filtered" :key="item.Passport" class="space-y-2">
              <div class="flex items-center gap-4 py-3 px-5 rounded-md ring-1 ring-white/5 bg-white/5">
                <button type="button" class="flex-1 min-w-0 flex items-center gap-4 text-left" @click="expand(item)">
                  <div class="w-52 shrink-0 min-w-0">
                    <p class="text-sm font-semibold truncate">{{ item.Name }}</p>
                    <p class="text-xs text-white/30">
                      {{ item.TierName || "Sem nível" }} · {{ item.Passport }}
                    </p>
                  </div>

                  <div class="flex-1 min-w-0 flex flex-wrap items-center gap-1.5">
                    <span
                      v-for="profile in item.Profiles"
                      :key="profile.Id"
                      :class="[
                        'flex items-center gap-1.5 py-1 px-2 rounded text-xs ring-1',
                        platformColor(profile.Platform),
                        profile.Enabled ? '' : 'opacity-40 line-through',
                      ]"
                    >
                      <PlatformIcon :platform="profile.Platform" class="size-3.5 min-w-3.5" />
                      <span class="max-w-28 truncate">{{ profile.Identifier }}</span>
                    </span>
                  </div>

                  <span v-tooltip="'Vídeos aprovados na janela'" class="w-14 flex items-center justify-end gap-1.5 text-sm text-white/50">
                    <Play class="size-3.5 min-w-3.5" />{{ formatNumber(item.Videos) }}
                  </span>

                  <span v-tooltip="'Visualizações somadas'" class="w-20 flex items-center justify-end gap-1.5 text-sm text-white/50">
                    <Eye class="size-3.5 min-w-3.5" />{{ formatCompact(item.Views) }}
                  </span>

                  <span v-tooltip="'Saldo disponível na loja'" class="w-20 flex items-center justify-end gap-1.5 text-sm text-white/50">
                    <Wallet class="size-3.5 min-w-3.5" />{{ formatNumber(item.Balance) }}
                  </span>

                  <span
                    v-tooltip="`Pontuação nos últimos ${panel.scoreWindowDays} dias`"
                    :class="['w-24 flex items-center justify-end gap-1.5 text-sm font-bold', theme.grayscale ? 'text-white' : 'text-main']"
                  >
                    <Points class="size-4 min-w-4" />{{ formatNumber(item.Score) }}
                  </span>
                </button>

                <ActionButton type="edit" :icon="Points" tooltip="Ajustar pontuação" @click="openAdjust(item)" />
              </div>

              <!-- DETALHE -->
              <div
                v-if="selected?.Passport === item.Passport"
                class="ml-4 space-y-3 py-3 px-5 rounded-md ring-1 ring-white/5 bg-white/[0.02]"
              >
                <div class="space-y-1.5">
                  <p class="text-xs uppercase tracking-widest font-bold text-white/30">Perfis</p>
                  <div
                    v-for="profile in item.Profiles"
                    :key="profile.Id"
                    class="flex items-center gap-3 py-1.5 px-3 rounded bg-white/5 text-xs"
                  >
                    <span :class="['size-6 min-w-6 rounded flex items-center justify-center ring-1', platformColor(profile.Platform)]">
                      <PlatformIcon :platform="profile.Platform" class="size-3" />
                    </span>
                    <span class="w-20 text-white/40">{{ profile.Platform }}</span>
                    <span class="flex-1 min-w-0 truncate">{{ profile.Identifier }}</span>
                    <span v-if="!profile.Enabled" class="text-amber-400">desativado</span>
                    <ActionButton type="tertiary" :icon="Exchange" tooltip="Abrir o perfil" @click="open(profile.Url)" />
                    <ActionButton type="edit" :icon="Edit" tooltip="Alterar o @" @click="openEdit(profile)" />
                    <ActionButton
                      type="show"
                      :icon="profile.Enabled ? Close : Check"
                      :tooltip="profile.Enabled ? 'Desativar (impede novos envios)' : 'Reativar'"
                      @click="toggleProfile(profile)"
                    />
                    <ActionButton type="destroy" :icon="Trash" tooltip="Remover" @click="removing = profile" />
                  </div>
                </div>

                <div v-if="adjustments.length > 0" class="space-y-1.5">
                  <p class="text-xs uppercase tracking-widest font-bold text-white/30">Ajustes manuais</p>
                  <div
                    v-for="entry in adjustments"
                    :key="entry.Id"
                    class="flex items-center gap-3 py-1.5 px-3 rounded text-xs bg-white/5"
                  >
                    <span :class="['font-bold shrink-0 w-14', entry.Score > 0 ? 'text-emerald-400' : 'text-red-400']">
                      {{ entry.Score > 0 ? "+" : "" }}{{ formatNumber(entry.Score) }}
                    </span>
                    <span class="flex-1 min-w-0 truncate text-white/50">{{ entry.Reason }}</span>
                    <span class="text-white/30 shrink-0">
                      {{ entry.CreatedByName }} · {{ formatRelative(entry.CreatedAt) }}
                    </span>
                  </div>
                </div>

                <div class="space-y-1.5">
                  <p class="text-xs uppercase tracking-widest font-bold text-white/30">Vídeos</p>
                  <Empty v-if="videos.length === 0" text="Nenhum vídeo enviado." />
                  <div
                    v-for="video in videos"
                    :key="video.Id"
                    class="flex items-center gap-3 py-1.5 px-3 rounded text-xs bg-white/5"
                  >
                    <span :class="['size-6 min-w-6 rounded flex items-center justify-center ring-1', platformColor(video.Platform)]">
                      <PlatformIcon :platform="video.Platform" class="size-3" />
                    </span>
                    <span class="flex-1 min-w-0 truncate text-white/50">{{ video.Title || video.Url }}</span>
                    <span class="text-white/30 shrink-0">{{ formatDateTime(video.SubmittedAt) }}</span>
                    <span v-if="video.Status === 1" class="w-20 text-right text-white/50">
                      {{ formatCompact(video.Views) }} views
                    </span>
                    <span
                      v-if="video.Status === 1"
                      :class="['w-16 text-right font-bold', theme.grayscale ? 'text-white' : 'text-main']"
                    >
                      {{ formatNumber(video.Score) }}
                    </span>
                    <span
                      :class="['py-0.5 px-2 rounded ring-1 shrink-0 w-20 text-center', videoStatus(video).tone, videoStatus(video).ring, videoStatus(video).bg]"
                    >
                      {{ videoStatus(video).label }}
                    </span>
                    <ActionButton type="tertiary" :icon="Exchange" tooltip="Abrir o vídeo" @click="open(video.Url)" />
                    <ActionButton
                      type="edit"
                      :icon="Eye"
                      tooltip="Atualizar as visualizações"
                      :disabled="video.Status !== 1"
                      @click="openRemeasure(video)"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div v-else-if="panel.screen === 'shop'" key="shop" class="stagger flex-1 overflow-hidden">
        <ShopAdmin />
      </div>

      <div v-else key="mine" class="stagger flex-1 overflow-hidden">
        <InfluencerView embedded />
      </div>
    </Transition>

    <ReviewDialog
      v-if="reviewIndex !== null"
      :videos="queue"
      :index="reviewIndex"
      @close="reviewIndex = null"
      @navigate="reviewIndex = $event"
      @reviewed="onReviewed"
    />

    <SettingsDialog :show="showSettings" @close="showSettings = false" />

    <!-- REVISÃO DE CANDIDATURA -->
    <Dialog
      :show="!!reviewing"
      :title="reviewApprove ? 'Aprovar pedido' : 'Reprovar pedido'"
      :icon="reviewApprove ? Check : Close"
      :confirm-text="reviewApprove ? 'Aprovar' : 'Reprovar'"
      :loading="savingReview"
      :confirm-disabled="!reviewApprove && !reviewNote.trim()"
      @close="reviewing = null"
      @confirm="confirmApplication"
    >
      <div v-if="reviewing" class="space-y-3 text-left">
        <p class="text-sm text-white/60 text-center">
          <b>{{ reviewing.Name }}</b> pediu
          {{ reviewing.Kind === 1 ? "a troca dos perfis" : "para entrar no programa" }}.
        </p>

        <div class="flex flex-wrap items-center justify-center gap-1.5">
          <span
            v-for="profile in reviewing.Profiles"
            :key="profile.Platform"
            :class="['flex items-center gap-1.5 py-1 px-2 rounded text-xs ring-1', platformColor(profile.Platform)]"
          >
            <PlatformIcon :platform="profile.Platform" class="size-3.5 min-w-3.5" />
            {{ profile.Identifier }}
          </span>
        </div>

        <!-- Numa troca o admin precisa ver de onde para onde; só os perfis novos não bastam. -->
        <div v-if="reviewing.Kind === 1 && reviewing.Current?.length" class="text-xs text-white/40 text-center">
          Substitui:
          <span v-for="profile in reviewing.Current" :key="profile.Id" class="mx-1">
            {{ profile.Platform }}/{{ profile.Identifier }}
          </span>
        </div>

        <Textarea
          v-model="reviewNote"
          :label="reviewApprove ? 'Observação (opcional)' : 'Motivo da reprovação'"
          :placeholder="reviewApprove ? 'Fica registrado no log.' : 'O jogador vê este texto no painel dele.'"
          :rows="3"
          :max="255"
        />
      </div>
    </Dialog>

    <!-- AJUSTE DE PONTOS -->
    <Dialog
      :show="!!adjusting"
      title="Ajustar pontuação"
      :icon="Points"
      confirm-text="Aplicar"
      :loading="savingAdjust"
      :confirm-disabled="!adjustForm.Reason.trim() || Number(adjustForm.Score) === 0"
      @close="adjusting = null"
      @confirm="confirmAdjust"
    >
      <div class="space-y-3 text-left">
        <p class="text-sm text-white/60 text-center">
          Creditar ou descontar pontos de <b>{{ adjusting?.Name }}</b
          >. Use valor negativo para punir. O lançamento entra no ranking <b>e</b> no saldo da loja, e
          pode mudar o nível.
        </p>

        <Input v-model="adjustForm.Score" label="Pontos" number step="1" />

        <Textarea
          v-model="adjustForm.Reason"
          label="Motivo"
          placeholder="Ex.: vídeo perdido na fila durante a manutenção"
          :rows="3"
          :max="255"
        />

        <small class="block text-white/40 text-xs px-1">
          O motivo é obrigatório e aparece para o influencer no painel dele — um ajuste sem
          justificativa é indistinguível de erro ou favorecimento.
        </small>
      </div>
    </Dialog>

    <!-- RE-AFERIÇÃO -->
    <Dialog
      :show="!!remeasuring"
      title="Atualizar visualizações"
      :icon="Eye"
      confirm-text="Aferir"
      :loading="savingRemeasure"
      @close="remeasuring = null"
      @confirm="confirmRemeasure"
    >
      <div v-if="remeasuring" class="space-y-3 text-left">
        <p class="text-sm text-white/60 text-center">
          O vídeo está com <b>{{ formatNumber(remeasuring.Views) }}</b> visualizações e já rendeu
          <b>{{ formatNumber(remeasuring.Score) }}</b> pontos.
        </p>

        <div class="flex items-center gap-2">
          <div class="flex-1">
            <Input v-model="remeasureViews" label="Visualizações agora" number step="1" :number-min="0" />
          </div>
          <ActionButton
            type="tertiary"
            size="md"
            :icon="Exchange"
            tooltip="Abrir o vídeo"
            class="mt-6"
            @click="open(remeasuring.Url)"
          />
        </div>

        <small class="block text-white/40 text-xs px-1">
          Só a diferença é creditada, e o teto por vídeo continua valendo — um vídeo que já bateu o
          limite não rende mais nada por mais que cresça.
        </small>
      </div>
    </Dialog>

    <!-- CADASTRO MANUAL -->
    <Dialog
      :show="adding"
      title="Novo influencer"
      :icon="Plus"
      confirm-text="Cadastrar"
      :loading="savingAdd"
      :confirm-disabled="!String(addForm.Passport).trim()"
      @close="adding = false"
      @confirm="confirmAdd"
    >
      <div class="space-y-3 text-left">
        <Input v-model="addForm.Passport" label="Passaporte" number step="1" />
        <ProfileFields v-model="addForm.Profiles" />
        <small class="block text-white/40 text-xs px-1">
          O jogador entra direto no nível mais baixo, sem passar pela fila de candidaturas.
        </small>
      </div>
    </Dialog>

    <!-- EDIÇÃO DE PERFIL -->
    <Dialog
      :show="!!editing"
      title="Alterar perfil"
      :icon="Edit"
      confirm-text="Salvar"
      :loading="savingEdit"
      :confirm-disabled="!editIdentifier.trim()"
      @close="editing = null"
      @confirm="confirmEdit"
    >
      <div v-if="editing" class="space-y-3 text-left">
        <p class="text-sm text-white/60 text-center">
          Perfil do <b>{{ editing.Platform }}</b> deste influencer.
        </p>
        <Input v-model="editIdentifier" label="@ do perfil ou link" :max="128" />
      </div>
    </Dialog>

    <!-- REMOÇÃO -->
    <Dialog
      :show="!!removing"
      title="Remover perfil"
      :icon="Warning"
      confirm-text="Remover"
      :loading="savingRemove"
      @close="removing = null"
      @confirm="confirmRemove"
    >
      <p v-if="removing" class="text-sm text-white/60 text-center">
        Remover <b>{{ removing.Identifier }}</b> do {{ removing.Platform }}? Os vídeos já aprovados
        continuam valendo — a pontuação sai da janela sozinha com o tempo. Se este for o último perfil,
        o jogador sai do programa.
      </p>
    </Dialog>
  </div>
</template>
