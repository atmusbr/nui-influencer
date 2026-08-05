<script setup>
/**
 * Configurações do programa, em abas internas.
 *
 * Rolagem simples não serve aqui: são quatro grupos de campos que não se
 * comparam entre si, e um administrador que abre para mexer no teto por vídeo não
 * deveria passar pelos limiares dos cinco níveis no caminho. As abas reaproveitam
 * o vocabulário de navegação que o painel já usa.
 *
 * A altura é fixa (`h-[19rem]`) para o dialog não pular de tamanho ao trocar de
 * aba — o rodapé com o botão de salvar mudaria de lugar debaixo do cursor.
 */
import { computed, reactive, ref, watch } from "vue";
import fetchNui from "@utils/fetchNui";
import { notify } from "@stores/notifications";
import { theme } from "@stores/theme";
import { panel } from "@stores/panel";
import { formatNumber } from "@utils/format";
import Dialog from "@components/Dialog.vue";
import Input from "@components/Input.vue";
import Checkbox from "@components/Checkbox.vue";
import Points from "@icons/Points.vue";
import Limit from "@icons/Limit.vue";
import Info from "@icons/Info.vue";
import Trophy from "@icons/Trophy.vue";
import SettingsIcon from "@icons/Settings.vue";

const props = defineProps({
  show: { type: Boolean, default: false },
});

const emit = defineEmits(["close"]);

const TABS = [
  { key: "score", label: "Pontuação", icon: Points },
  { key: "limits", label: "Limites", icon: Limit },
  { key: "announce", label: "Anúncios", icon: Info },
  { key: "tiers", label: "Níveis", icon: Trophy },
];

const tab = ref("score");
const saving = ref(false);

const form = reactive({
  ViewWeight: 0.01,
  MaxScorePerVideo: 2000,
  MinViews: 500,
  RequiredKeyword: "",
  MaxVideosPerDay: 3,
  MaxPending: 5,
  RemeasureHours: 48,
  ScoreWindowDays: 30,
  AutoPromote: true,
  AnnounceApproved: true,
  AnnounceMinViews: 1000,
  AnnounceCooldownMinutes: 30,
  Tiers: [],
});

/** Exemplo vivo: mudar o peso e ver o efeito na hora evita salvar um número absurdo. */
const example = computed(() => {
  const views = 50000;
  return Math.floor(Math.min(views * (Number(form.ViewWeight) || 0), Number(form.MaxScorePerVideo) || Infinity));
});

watch(
  () => props.show,
  (open) => {
    if (!open) return;

    const settings = panel.settings || {};

    form.ViewWeight = settings.ViewWeight ?? 0.01;
    form.MaxScorePerVideo = settings.MaxScorePerVideo ?? 2000;
    form.MinViews = settings.MinViews ?? 500;
    form.RequiredKeyword = settings.RequiredKeyword ?? "";
    form.MaxVideosPerDay = settings.MaxVideosPerDay ?? 3;
    form.MaxPending = settings.MaxPending ?? 5;
    form.RemeasureHours = settings.RemeasureHours ?? 48;
    form.ScoreWindowDays = settings.ScoreWindowDays ?? 30;
    form.AutoPromote = settings.AutoPromote ?? true;
    form.AnnounceApproved = settings.AnnounceApproved ?? true;
    form.AnnounceMinViews = settings.AnnounceMinViews ?? 1000;
    form.AnnounceCooldownMinutes = settings.AnnounceCooldownMinutes ?? 30;
    // Cópia, não referência: cancelar o dialog não pode deixar o painel com os valores digitados.
    form.Tiers = (Array.isArray(settings.TierThresholds) ? settings.TierThresholds : []).map((entry) => ({
      ...entry,
    }));

    tab.value = "score";
  },
);

async function save() {
  saving.value = true;
  try {
    const response = await fetchNui("SaveSettings", {
      ...form,
      TierThresholds: form.Tiers.map((entry) => ({ Tier: entry.Tier, Score: Number(entry.Score) || 0 })),
    });

    if (!response?.Success) {
      notify({ type: "vermelho", title: "Atenção", text: response?.Message || "Não foi possível salvar." });
      return;
    }

    panel.settings = response.Settings || panel.settings;
    notify({ type: "verde", title: "Tudo certo", text: response.Message });
    emit("close");
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Dialog
    :show="show"
    title="Configurações do programa"
    :icon="SettingsIcon"
    confirm-text="Salvar"
    :loading="saving"
    width="w-[40rem]"
    @close="emit('close')"
    @confirm="save"
  >
    <div class="space-y-4 text-left">
      <nav class="flex items-center gap-2">
        <button
          v-for="entry in TABS"
          :key="entry.key"
          type="button"
          :class="[
            'flex-1 flex items-center justify-center gap-2 py-2 rounded-md text-xs font-bold transition-colors',
            tab === entry.key
              ? theme.grayscale
                ? 'bg-white text-from'
                : 'bg-main text-mainText'
              : 'text-white/50 bg-white/5 hover:bg-white/10 hover:text-white',
          ]"
          @click="tab = entry.key"
        >
          <component :is="entry.icon" class="size-3.5 min-w-3.5" />
          {{ entry.label }}
        </button>
      </nav>

      <div class="h-[19rem] overflow-y-auto scrollbar-hide">
        <!-- PONTUAÇÃO -->
        <div v-if="tab === 'score'" class="space-y-3">
          <div class="grid grid-cols-2 gap-3">
            <Input v-model="form.ViewWeight" label="Pontos por visualização" number step="0.001" :number-min="0" />
            <Input v-model="form.MaxScorePerVideo" label="Teto por vídeo" number step="1" :number-min="1" />
            <Input v-model="form.MinViews" label="Visualizações mínimas" number step="1" :number-min="0" />
            <Input v-model="form.ScoreWindowDays" label="Janela do ranking (dias)" number step="1" :number-min="1" />
          </div>

          <Input
            v-model="form.RequiredKeyword"
            label="Palavra exigida na descrição"
            placeholder="Deixe vazio para não exigir"
            :max="64"
          />

          <p class="text-xs text-white/40 flex items-start gap-1.5 px-1 leading-relaxed">
            <Info class="size-3.5 min-w-3.5 mt-0.5" />
            <span>
              Com estes valores, um vídeo com 50 mil visualizações rende
              <b class="text-white/70">{{ formatNumber(example) }}</b> pontos. O servidor não lê a
              descrição de Reels, Shorts nem TikToks — a palavra exigida é conferida por quem revisa.
            </span>
          </p>

          <Checkbox v-model="form.AutoPromote" label="Promover e rebaixar o nível automaticamente" />
        </div>

        <!-- LIMITES -->
        <div v-else-if="tab === 'limits'" class="space-y-3">
          <div class="grid grid-cols-2 gap-3">
            <Input v-model="form.MaxVideosPerDay" label="Envios por dia" number step="1" :number-min="1" />
            <Input v-model="form.MaxPending" label="Pendentes simultâneos" number step="1" :number-min="1" />
            <Input v-model="form.RemeasureHours" label="Carência de re-aferição (horas)" number step="1" :number-min="0" />
          </div>

          <p class="text-xs text-white/40 flex items-start gap-1.5 px-1 leading-relaxed">
            <Info class="size-3.5 min-w-3.5 mt-0.5" />
            <span>
              Com aprovação manual, a fila é o gargalo do programa. Estes dois primeiros limites são o
              que impede uma pessoa de enfileirar dezenas de links numa tarde e travar a revisão de
              todo mundo. A carência evita que re-aferir vire tarefa diária: visualizações de um Reel
              crescem em dias, não em horas.
            </span>
          </p>
        </div>

        <!-- ANÚNCIOS -->
        <div v-else-if="tab === 'announce'" class="space-y-3">
          <Checkbox v-model="form.AnnounceApproved" label="Anunciar no chat e no Discord quando um vídeo é aprovado" />

          <div class="grid grid-cols-2 gap-3">
            <Input
              v-model="form.AnnounceMinViews"
              label="Visualizações mínimas para anunciar"
              number
              step="1"
              :number-min="0"
              :disabled="!form.AnnounceApproved"
            />
            <Input
              v-model="form.AnnounceCooldownMinutes"
              label="Carência por influencer (min)"
              number
              step="1"
              :number-min="0"
              :disabled="!form.AnnounceApproved"
            />
          </div>

          <p class="text-xs text-white/40 flex items-start gap-1.5 px-1 leading-relaxed">
            <Info class="size-3.5 min-w-3.5 mt-0.5" />
            <span>
              O anúncio é o que devolve audiência ao servidor — sem ele o programa paga pelo conteúdo
              e não colhe nada. A carência existe porque a fila é revisada em lote: sem ela, aprovar
              dez vídeos seguidos despejaria dez linhas do mesmo influencer no chat.
            </span>
          </p>
        </div>

        <!-- NÍVEIS -->
        <div v-else class="space-y-2">
          <div class="flex items-center gap-4 text-xs uppercase tracking-widest font-bold text-white/40 px-1">
            <span class="flex-1">Nível</span>
            <span class="w-32 text-right">Pontos mínimos</span>
          </div>

          <div
            v-for="tier in form.Tiers"
            :key="tier.Tier"
            class="flex items-center gap-4 py-2 px-4 rounded-md ring-1 ring-white/5 bg-white/5"
          >
            <span class="flex-1 text-sm font-semibold truncate">{{ tier.Name }}</span>
            <div class="w-32">
              <Input v-model="tier.Score" number step="1" :number-min="0" compact />
            </div>
          </div>

          <p class="text-xs text-white/40 flex items-start gap-1.5 px-1 leading-relaxed pt-1">
            <Info class="size-3.5 min-w-3.5 mt-0.5" />
            <span>
              Os nomes, o salário e a mochila de cada nível vêm do grupo Influencer no vRP, não daqui
              — aqui só se define quanta pontuação cada degrau exige.
            </span>
          </p>
        </div>
      </div>
    </div>
  </Dialog>
</template>
