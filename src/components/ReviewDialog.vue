<script setup>
/**
 * Revisão de um vídeo da fila.
 *
 * A navegação próximo/anterior fica DENTRO do dialog de propósito: com aprovação
 * manual, a velocidade desta tela é a velocidade do programa inteiro, e fechar e
 * reabrir a cada item é o que faz um administrador desistir de revisar trinta
 * vídeos. Ao decidir um, o dialog avança sozinho para o seguinte.
 *
 * O botão que abre o link é obrigatório, não conforto: em Reel e Short a URL não
 * carrega o autor, então conferir se o vídeo é mesmo da conta cadastrada só é
 * possível abrindo — é a única verificação de autoria que existe nessas duas
 * plataformas. Ver server/platforms/init.lua.
 */
import { computed, ref, watch } from "vue";
import fetchNui from "@utils/fetchNui";
import { notify } from "@stores/notifications";
import { theme } from "@stores/theme";
import { panel, estimateScore } from "@stores/panel";
import { formatNumber, formatDateTime, formatRelative, platformColor } from "@utils/format";
import openUrl from "@utils/openUrl";
import Dialog from "@components/Dialog.vue";
import Input from "@components/Input.vue";
import Textarea from "@components/Textarea.vue";
import PlatformIcon from "@components/PlatformIcon.vue";
import ActionButton from "@components/ActionButton.vue";
import Check from "@icons/Check.vue";
import Close from "@icons/Close.vue";
import Exchange from "@icons/Exchange.vue";
import ChevronLeft from "@icons/ChevronLeft.vue";
import ChevronRight from "@icons/ChevronRight.vue";
import Points from "@icons/Points.vue";
import Info from "@icons/Info.vue";
import Warning from "@icons/Warning.vue";

const props = defineProps({
  videos: { type: Array, default: () => [] },
  index: { type: Number, default: 0 },
});

const emit = defineEmits(["close", "navigate", "reviewed"]);

const approve = ref(true);
const views = ref(0);
const note = ref("");
const saving = ref(false);

const video = computed(() => props.videos[props.index] || null);

const minViews = computed(() => Number(panel.rules?.MinViews) || 0);
const keyword = computed(() => panel.rules?.RequiredKeyword || "");

/** Quanto o vídeo vai render — mostrado enquanto o admin digita, não depois de aprovar. */
const preview = computed(() => estimateScore(views.value));

const blocked = computed(() => {
  if (!approve.value) return note.value.trim() === "";
  return Number(views.value) < minViews.value;
});

// Trocar de vídeo precisa zerar o formulário: manter as views do anterior é o caminho mais curto
// para creditar o número errado na pressa de revisar a fila.
//
// Observa o ID e não o índice. Ao revisar, o item sai da fila e o índice continua o MESMO — agora
// apontando para o próximo vídeo. Vigiar o índice deixaria as visualizações do vídeo anterior no
// campo exatamente no caso mais perigoso, que é o de revisar em sequência.
watch(
  () => video.value?.Id,
  () => {
    approve.value = true;
    views.value = 0;
    note.value = "";
  },
  { immediate: true },
);

function move(delta) {
  const next = props.index + delta;
  if (next >= 0 && next < props.videos.length) emit("navigate", next);
}

async function open() {
  const result = await openUrl(video.value?.Url);

  if (result === "copied") {
    notify({ type: "amarelo", title: "Link copiado", text: "Cole no navegador para abrir." });
  }
}

async function confirm() {
  saving.value = true;
  try {
    const response = await fetchNui("ReviewVideo", {
      Id: video.value.Id,
      Approve: approve.value,
      Views: views.value,
      Note: note.value,
    });

    if (!response?.Success) {
      notify({ type: "vermelho", title: "Atenção", text: response?.Message || "Não foi possível revisar." });
      return;
    }

    notify({ type: "verde", title: "Tudo certo", text: response.Message });
    emit("reviewed", props.index);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Dialog
    :show="!!video"
    title="Revisar vídeo"
    :icon="Check"
    :confirm-text="approve ? 'Aprovar' : 'Reprovar'"
    :loading="saving"
    :confirm-disabled="blocked"
    width="w-[38rem]"
    @close="emit('close')"
    @confirm="confirm"
  >
    <div v-if="video" class="space-y-4 text-left">
      <!-- Contador e setas: saber que ainda faltam onze muda como o admin conduz a sessão. -->
      <div class="flex items-center justify-between gap-3">
        <ActionButton
          type="tertiary"
          :icon="ChevronLeft"
          tooltip="Anterior"
          :disabled="index === 0"
          @click="move(-1)"
        />
        <span class="text-xs text-white/40 font-bold">
          {{ index + 1 }} de {{ videos.length }} na fila
        </span>
        <ActionButton
          type="tertiary"
          :icon="ChevronRight"
          tooltip="Próximo"
          :disabled="index >= videos.length - 1"
          @click="move(1)"
        />
      </div>

      <div class="flex items-center gap-3 py-3 px-4 rounded-md ring-1 ring-white/5 bg-white/5">
        <span :class="['size-9 min-w-9 rounded flex items-center justify-center ring-1', platformColor(video.Platform)]">
          <PlatformIcon :platform="video.Platform" class="size-4" />
        </span>
        <div class="flex-1 min-w-0">
          <p class="text-sm font-semibold truncate">{{ video.Name }}</p>
          <p class="text-xs text-white/30">
            Passaporte {{ video.Passport }} · enviado {{ formatRelative(video.SubmittedAt) }}
          </p>
        </div>
        <ActionButton type="primary" :icon="Exchange" tooltip="Abrir o vídeo" @click="open" />
      </div>

      <!-- Perfis cadastrados ao lado do link: é com eles que a autoria é conferida, e tê-los aqui
           evita abrir outra tela no meio da revisão. -->
      <div class="space-y-1.5">
        <p class="text-xs uppercase tracking-widest font-bold text-white/40">Perfis desta pessoa</p>
        <div class="flex flex-wrap items-center gap-1.5">
          <span
            v-for="profile in video.Profiles || []"
            :key="profile.Id"
            :class="[
              'flex items-center gap-1.5 py-1 px-2 rounded text-xs ring-1',
              platformColor(profile.Platform),
              profile.Enabled ? '' : 'opacity-40 line-through',
            ]"
          >
            <PlatformIcon :platform="profile.Platform" class="size-3.5 min-w-3.5" />
            {{ profile.Identifier }}
          </span>
        </div>
      </div>

      <!-- A palavra exigida em destaque: o servidor não consegue ler a descrição de um Reel, então
           esta conferência é humana e precisa estar à vista de quem está decidindo. -->
      <div
        v-if="keyword"
        class="flex items-start gap-2.5 py-2.5 px-3 rounded-md bg-amber-400/10 ring-1 ring-amber-400/20"
      >
        <Warning class="size-4 min-w-4 mt-0.5 text-amber-400" />
        <p class="text-xs text-white/60 leading-relaxed">
          A descrição precisa citar <b class="text-amber-400">{{ keyword }}</b
          >. Confira no vídeo antes de aprovar — o servidor não tem como verificar isso sozinho.
        </p>
      </div>

      <div class="flex items-center gap-2">
        <button
          type="button"
          :class="[
            'flex-1 flex items-center justify-center gap-2 py-2.5 rounded-md text-sm font-bold transition-colors ring-1',
            approve
              ? 'bg-emerald-500/20 text-emerald-400 ring-emerald-400/30'
              : 'bg-white/5 text-white/40 ring-white/5 hover:bg-white/10',
          ]"
          @click="approve = true"
        >
          <Check class="size-4" />Aprovar
        </button>
        <button
          type="button"
          :class="[
            'flex-1 flex items-center justify-center gap-2 py-2.5 rounded-md text-sm font-bold transition-colors ring-1',
            !approve
              ? 'bg-red-500/20 text-red-400 ring-red-400/30'
              : 'bg-white/5 text-white/40 ring-white/5 hover:bg-white/10',
          ]"
          @click="approve = false"
        >
          <Close class="size-4" />Reprovar
        </button>
      </div>

      <template v-if="approve">
        <Input v-model="views" label="Visualizações" number step="1" :number-min="0" />

        <p class="text-xs flex items-center gap-1.5 px-1" :class="blocked ? 'text-amber-400' : 'text-white/40'">
          <Info class="size-3.5 min-w-3.5" />
          <span v-if="blocked">O programa exige pelo menos {{ formatNumber(minViews) }} visualizações.</span>
          <span v-else class="flex items-center gap-1.5">
            Vai render
            <b :class="theme.grayscale ? 'text-white' : 'text-main'">
              <Points class="size-3.5 inline -mt-0.5" /> {{ formatNumber(preview) }}
            </b>
            pontos
          </span>
        </p>
      </template>

      <Textarea
        v-model="note"
        :label="approve ? 'Observação (opcional)' : 'Motivo da reprovação'"
        :placeholder="approve ? 'Fica registrado junto do vídeo.' : 'O influencer vê este texto no painel dele.'"
        :rows="2"
        :max="255"
      />
    </div>
  </Dialog>
</template>
