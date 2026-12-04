<template>
  <div>
    <Navbar v-if="route.path !== '/login'" />

    <main class="container">
      <PresentationBanner v-if="presentation.enabled" />
      <slot />
    </main>
  </div>
</template>

<style scoped></style>
<script setup lang="ts">
const route = useRoute()
const presentation = useAtlasPresentation()
</script>
