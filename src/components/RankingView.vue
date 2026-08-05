<script setup>
/**
 * Ranking da janela móvel. Aberto a qualquer jogador — é o que dá sentido à
 * pontuação e o que atrai candidatos, então esconder de quem ainda não participa
 * tiraria justamente o efeito.
 *
 * Os perfis vão junto e são clicáveis: este é o único lugar do painel onde um
 * jogador descobre as contas de quem produz conteúdo sobre a cidade.
 */
import { onMounted, ref } from "vue";
import fetchNui from "@utils/fetchNui";
import { notify } from "@stores/notifications";
import { theme } from "@stores/theme";
import { formatNumber, formatCompact, platformColor } from "@utils/format";
import openUrl from "@utils/openUrl";
import PlatformIcon from "@components/PlatformIcon.vue";
import Empty from "@components/Empty.vue";
import Points from "@icons/Points.vue";
import Eye from "@icons/Eye.vue";
import Play from "@icons/Play.vue";
import Spinner from "@icons/Spinner.vue";

const entries = ref([]);
const windowDays = ref(30);
const loading = ref(true);

const asArray = (value) => (Array.isArray(value) ? value : []);

async function load() {
  loading.value = true;
  try {
    const response = await fetchNui("Ranking", {});
    entries.value = asArray(response?.Entries);
    windowDays.value = response?.ScoreWindowDays || 30;
  } finally {
    loading.value = false;
  }
}

async function open(url) {
  const result = await openUrl(url);

  if (result === "copied") {
    notify({ type: "amarelo", title: "Link copiado", text: "Cole no navegador para abrir." });
  }
}

onMounted(load);
</script>

<template>
  <div class="size-full flex flex-col gap-3 overflow-hidden">
    <div class="flex items-baseline justify-between shrink-0">
      <p class="text-xs uppercase tracking-widest font-bold text-white/40">
        Ranking dos últimos {{ windowDays }} dias
      </p>
      <span class="text-xs text-white/30">{{ entries.length }} participante(s)</span>
    </div>

    <div v-if="loading" class="flex-1 flex items-center justify-center">
      <Spinner class="size-6 text-white/30 animate-spin" />
    </div>

    <div v-else class="flex-1 overflow-hidden overflow-y-auto scrollbar-hide">
      <Empty v-if="entries.length === 0" text="Ninguém pontuou nesta janela ainda." />

      <div v-else class="space-y-2">
        <div
          v-for="entry in entries"
          :key="entry.Passport"
          :class="[
            'flex items-center gap-4 py-2.5 px-4 rounded-md ring-1 transition-colors',
            entry.Self
              ? theme.grayscale
                ? 'bg-white/10 ring-white/20'
                : 'bg-main/10 ring-main/20'
              : 'bg-white/5 ring-white/5',
          ]"
        >
          <!-- A posição é o dado que ordena tudo, então ela ganha largura fixa: sem isso os nomes
               começariam em colunas diferentes conforme o ranking passasse de 9 para 10. -->
          <span
            :class="[
              'w-8 shrink-0 text-center text-sm font-bold',
              entry.Position <= 3 ? 'text-amber-400' : 'text-white/30',
            ]"
          >
            {{ entry.Position }}º
          </span>

          <div class="w-56 shrink-0 min-w-0">
            <p class="text-sm font-semibold truncate">{{ entry.Name }}</p>
            <p class="text-xs text-white/30 truncate">
              {{ entry.TierName || "Sem nível" }} · {{ entry.Passport }}
            </p>
          </div>

          <!-- Selos clicáveis. Perfis públicos, nada a proteger — e é aqui que a divulgação
               prometida ao influencer de fato acontece. -->
          <div class="flex-1 min-w-0 flex items-center gap-1.5">
            <button
              v-for="profile in entry.Profiles"
              :key="profile.Id"
              v-tooltip="`Abrir @${profile.Identifier} no ${profile.Platform}`"
              type="button"
              :class="[
                'flex items-center gap-1.5 py-1 px-2 rounded text-xs ring-1 transition-opacity hover:opacity-70',
                platformColor(profile.Platform),
              ]"
              @click="open(profile.Url)"
            >
              <PlatformIcon :platform="profile.Platform" class="size-3.5 min-w-3.5" />
              <span class="max-w-28 truncate">{{ profile.Identifier }}</span>
            </button>
          </div>

          <span v-tooltip="'Vídeos aprovados na janela'" class="w-16 flex items-center justify-end gap-1.5 text-sm text-white/50">
            <Play class="size-3.5 min-w-3.5" />{{ formatNumber(entry.Videos) }}
          </span>

          <span v-tooltip="'Visualizações somadas'" class="w-20 flex items-center justify-end gap-1.5 text-sm text-white/50">
            <Eye class="size-3.5 min-w-3.5" />{{ formatCompact(entry.Views) }}
          </span>

          <span
            :class="[
              'w-24 flex items-center justify-end gap-1.5 text-sm font-bold',
              theme.grayscale ? 'text-white' : 'text-main',
            ]"
          >
            <Points class="size-4 min-w-4" />{{ formatNumber(entry.Score) }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>
