<template>
  <!-- Related tools share one frame per workspace. Always destroy redaction on tab switch. -->
  <iframe
    v-if="current"
    :title="title"
    :src="getContextPath() + '/studio.html?embedded=1#' + current"
    sandbox="allow-scripts allow-downloads"
    referrerpolicy="no-referrer"
    class="studio-frame"
  />
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { getContextPath } from '@shared/env'
const props = defineProps<{ page?: string; title?: string; active: boolean }>()
// Don't navigate hidden frames. In particular, an inactive audit tab must not
// produce a new audit event when another workspace is brought to the front.
const current = computed<string | undefined>((previous) =>
  props.active ? props.page : props.page === 'redaction' ? undefined : previous,
)
</script>
<style scoped>
.studio-frame {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
}
</style>
