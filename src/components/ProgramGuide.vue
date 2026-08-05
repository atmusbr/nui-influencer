<script setup>
/**
 * Explicação do programa de influencers: como funciona, quanto rende, o que cada
 * nível dá e o que é exigido.
 *
 * Todos os números vêm do servidor (`Rules` e `TierThresholds`), nenhum é escrito
 * aqui. Texto fixo envelheceria sozinho: bastaria um admin mudar o peso por
 * visualização para a tela passar a mentir para quem se candidata — e ninguém
 * iria lembrar de vir corrigir.
 *
 * Serve as duas telas sem candidatura (formulário e "em análise"), que sem isso
 * seriam só um campo de texto no meio do vazio.
 */
import { computed } from "vue";
import { panel } from "@stores/panel";
import { theme } from "@stores/theme";
import { formatNumber, formatCompact } from "@utils/format";
import Info from "@icons/Info.vue";
import Points from "@icons/Points.vue";
import Eye from "@icons/Eye.vue";
import Limit from "@icons/Limit.vue";
import Check from "@icons/Check.vue";

const rules = computed(() => panel.rules || {});

/**
 * Exemplo com os parâmetros reais. Uma conta concreta explica a fórmula melhor
 * que a fórmula: "0,01 ponto por visualização" é abstrato, "50 mil views = 500
 * pontos" não é.
 */
const example = computed(() => {
  const views = 50000;
  const weight = Number(rules.value.ViewWeight) || 0;
  const cap = Number(rules.value.MaxScorePerVideo) || Infinity;

  return { views, score: Math.floor(Math.min(views * weight, cap)) };
});

const steps = computed(() => [
  { title: "Envie seus perfis", text: "O @ de cada rede em que você publica." },
  { title: "Aguarde a análise", text: "Um administrador aprova ou reprova, sempre com motivo." },
  {
    title: "Publique o vídeo",
    text: rules.value.RequiredKeyword
      ? `Cite "${rules.value.RequiredKeyword}" na descrição.`
      : "Reels, Shorts ou TikTok sobre a cidade.",
  },
  { title: "Cole o link aqui", text: "Ele entra na fila e é avaliado por um administrador." },
]);

/** Só os requisitos realmente ativos — mínimo em zero não é regra. */
const requirements = computed(() => {
  const list = [];

  if (Number(rules.value.MinViews) > 0) {
    list.push(`Ter pelo menos ${formatNumber(rules.value.MinViews)} visualizações.`);
  }

  if (rules.value.RequiredKeyword) {
    list.push(`Citar "${rules.value.RequiredKeyword}" na descrição do vídeo.`);
  }

  if (Number(rules.value.MaxScorePerVideo) > 0) {
    list.push(`Cada vídeo rende no máximo ${formatNumber(rules.value.MaxScorePerVideo)} pontos.`);
  }

  list.push("O vídeo precisa ser de um perfil seu já aprovado.");
  list.push("Cada vídeo só pode ser enviado uma vez, por uma pessoa.");
  // Sem isto, a maior fonte de frustração do programa vira surpresa: a pontuação de quem publicou
  // há muito tempo sai da janela, e ele não faz ideia do porquê.
  list.push(`O ranking considera os últimos ${rules.value.ScoreWindowDays || 30} dias.`);

  return list;
});
</script>

<template>
  <div class="h-full flex flex-col gap-4 overflow-hidden">
    <!-- Quatro passos numa linha só: em 2x2 eles ocupavam o dobro da altura e empurravam a tabela
         de níveis para um scroll que escondia justamente o mais alto. -->
    <div class="space-y-2 shrink-0">
      <p class="text-xs uppercase tracking-widest font-bold text-white/40">Como funciona</p>
      <div class="grid grid-cols-4 gap-2">
        <div
          v-for="(step, index) in steps"
          :key="step.title"
          class="py-2.5 px-3 rounded-md ring-1 ring-white/5 bg-white/5"
        >
          <p class="text-xs font-semibold flex items-center gap-2">
            <span
              :class="[
                'size-5 min-w-5 rounded-full flex items-center justify-center text-[0.65rem] font-bold',
                theme.grayscale ? 'bg-white/15 text-white' : 'bg-main/20 text-main',
              ]"
            >
              {{ index + 1 }}
            </span>
            <span class="truncate">{{ step.title }}</span>
          </p>
          <p class="text-[0.7rem] text-white/40 mt-1.5 leading-relaxed">{{ step.text }}</p>
        </div>
      </div>
    </div>

    <div class="space-y-2 shrink-0">
      <p class="text-xs uppercase tracking-widest font-bold text-white/40">Pontuação</p>
      <div class="flex items-center gap-6 py-3 px-4 rounded-md ring-1 ring-white/5 bg-white/5">
        <span v-tooltip="'Pontos ganhos por visualização'" class="flex items-center gap-2 text-sm shrink-0">
          <Eye class="size-4 min-w-4 text-white/40" />
          <b>{{ rules.ViewWeight }}</b>
          <span class="text-white/40">por visualização</span>
        </span>
        <span
          v-tooltip="'Teto de um vídeo, somando todas as aferições'"
          class="flex items-center gap-2 text-sm shrink-0"
        >
          <Limit class="size-4 min-w-4 text-white/40" />
          <b>{{ formatNumber(rules.MaxScorePerVideo) }}</b>
          <span class="text-white/40">no máximo</span>
        </span>
        <span class="text-xs text-white/40 flex items-center gap-1.5 ml-auto">
          <Info class="size-3.5 min-w-3.5" />
          {{ formatCompact(example.views) }} de visualizações rendem
          <b class="text-white/70">{{ formatNumber(example.score) }}</b> pontos
        </span>
      </div>

      <!-- A re-aferição é o que faz valer a pena enviar cedo, e ninguém adivinharia que ela existe:
           sem essa linha, o influencer esperaria o vídeo "amadurecer" antes de mandar, e a fila
           receberia tudo semanas depois de publicado. -->
      <p class="text-xs text-white/40 flex items-start gap-1.5 px-1 leading-relaxed">
        <Info class="size-3.5 min-w-3.5 mt-0.5" />
        <span>
          Envie assim que publicar. Conforme as visualizações crescerem, um administrador pode
          re-aferir o vídeo e você recebe a diferença — não perde nada por enviar cedo.
        </span>
      </p>
    </div>

    <div class="space-y-2 shrink-0">
      <!-- Cabeçalho de colunas em vez de tooltip: os três números por linha não se explicam
           sozinhos, e ter que passar o mouse para descobrir o que é cada um não serve numa tela
           que existe para convencer alguém a entrar. -->
      <div class="flex items-center gap-4 text-xs uppercase tracking-widest font-bold text-white/40">
        <span class="flex-1">Níveis</span>
        <span class="w-20 text-right">Pontos</span>
        <span class="w-24 text-right">Salário</span>
        <span class="w-16 text-right">Mochila</span>
      </div>

      <div class="space-y-1.5">
        <div
          v-for="tier in panel.tiers"
          :key="tier.Tier"
          class="flex items-center gap-4 py-2 px-4 rounded-md ring-1 ring-white/5 bg-white/5 text-sm"
        >
          <span class="flex-1 font-semibold truncate">{{ tier.Name }}</span>
          <span class="w-20 flex items-center justify-end gap-1.5 text-white/50">
            <Points class="size-3.5 min-w-3.5" />{{ formatNumber(tier.Score) }}
          </span>
          <span class="w-24 text-right text-white/50">R$ {{ formatNumber(tier.Salary) }}</span>
          <span class="w-16 text-right text-white/50">+{{ tier.Backpack }} kg</span>
        </div>
      </div>
    </div>

    <div class="flex-1 space-y-2 overflow-hidden">
      <p class="text-xs uppercase tracking-widest font-bold text-white/40">Para o vídeo contar</p>
      <!-- Duas colunas: em lista única, seis regras curtas gastavam o dobro da altura. -->
      <ul class="grid grid-cols-2 gap-x-6 gap-y-1">
        <li
          v-for="rule in requirements"
          :key="rule"
          class="flex items-start gap-2 text-xs text-white/40 leading-relaxed"
        >
          <Check :class="['size-3.5 min-w-3.5 mt-0.5', theme.grayscale ? 'text-white/50' : 'text-main']" />
          <span>{{ rule }}</span>
        </li>
      </ul>
    </div>
  </div>
</template>
