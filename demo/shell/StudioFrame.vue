<template>
  <!-- Ontology tools share one frame. Always destroy redaction on tab switch. -->
  <iframe
    v-if="page && (active || page !== 'redaction')"
    :title="title"
    :src="getContextPath() + '/studio.html?embedded=1#' + page"
    sandbox="allow-scripts allow-downloads"
    referrerpolicy="no-referrer"
    class="studio-frame"
  />
</template>
<script setup lang="ts">
import { getContextPath } from '@shared/env'
defineProps<{ page?: string; title?: string; active?: boolean }>()
</script>
<style scoped>
.studio-frame {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
}
</style>
