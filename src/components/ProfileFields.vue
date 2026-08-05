<script setup>
/**
 * Uma linha por plataforma: selo, nome e o campo do perfil, tudo lado a lado.
 *
 * A lista vem de `panel.platforms`, que o servidor monta a partir dos adaptadores
 * registrados: acrescentar uma plataforma não exige tocar aqui.
 *
 * Não há passo de seleção — preencher é escolher. Cada linha ocupa a altura de um
 * item de lista, então o formulário não vira uma torre conforme o programa aceite
 * mais plataformas.
 */
import { panel } from "@stores/panel";
import { theme } from "@stores/theme";
import Container from "@components/Container.vue";
import PlatformIcon from "@components/PlatformIcon.vue";
import { platformColor } from "@utils/format";

const props = defineProps({
  modelValue: { type: Object, default: () => ({}) },
});

const emit = defineEmits(["update:modelValue"]);

function update(platform, value) {
  emit("update:modelValue", { ...props.modelValue, [platform]: value });
}
</script>

<template>
  <div class="space-y-2">
    <Container
      v-for="platform in panel.platforms"
      :key="platform"
      :class="[
        'flex items-center gap-3 py-2 pl-2 pr-4 transition',
        theme.grayscale ? 'focus-within:ring-white' : 'focus-within:ring-main',
      ]"
    >
      <span
        :class="[
          'size-8 min-w-8 rounded flex items-center justify-center ring-1',
          platformColor(platform),
        ]"
      >
        <PlatformIcon :platform="platform" class="size-4" />
      </span>

      <span class="w-20 shrink-0 text-sm text-white/50 truncate">{{ platform }}</span>

      <input
        type="text"
        class="flex-1 min-w-0 bg-transparent text-sm placeholder:text-white/25"
        placeholder="@ do perfil ou link"
        maxlength="128"
        :value="modelValue[platform] || ''"
        @input="update(platform, $event.target.value)"
      />
    </Container>

    <p class="text-xs text-white/25 px-1">Deixe em branco as plataformas que você não usa.</p>
  </div>
</template>
