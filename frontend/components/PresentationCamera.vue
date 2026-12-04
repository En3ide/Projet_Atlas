<script setup lang="ts">
defineProps<{ label: string }>()
const time = ref('')
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  const update = () => {
    time.value = new Date().toLocaleTimeString('fr-FR')
  }
  update()
  timer = setInterval(update, 1000)
})
onBeforeUnmount(() => clearInterval(timer))
</script>
<template>
  <div
    class="camera-preview"
    role="img"
    :aria-label="'Aperçu fictif de ' + label"
  >
    <svg viewBox="0 0 640 360" aria-hidden="true">
      <rect width="640" height="360" fill="#14232a" />
      <path d="M0 235 135 120 270 230 420 140 640 250V360H0Z" fill="#253f3a" />
      <path
        d="M0 290H640M320 180 190 360M320 180 450 360"
        stroke="#709684"
        stroke-width="2"
        opacity=".4"
      />
      <rect x="220" y="135" width="200" height="140" fill="#38514f" />
      <path
        d="m200 140 120-80 120 80"
        fill="#253836"
        stroke="#80a896"
        stroke-width="3"
      />
      <rect x="300" y="195" width="45" height="80" fill="#162c2b" />
      <path d="M250 170h30v35h-30zM360 170h30v35h-30z" fill="#abc9af" />
      <path
        d="M30 60V30h30M580 30h30v30M30 300v30h30M580 330h30v-30"
        stroke="#b4dcc1"
        stroke-width="2"
        fill="none"
      />
      <circle
        cx="320"
        cy="180"
        r="34"
        fill="none"
        stroke="#b4dcc1"
        opacity=".4"
      />
    </svg>
    <span class="preview-label">{{ label }} · Aperçu simulé</span>
    <time>{{ time }}</time>
  </div>
</template>
<style scoped>
.camera-preview {
  position: relative;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  background: #14232a;
  color: #e6f4eb;
  font: 12px monospace;
}
svg {
  display: block;
  width: 100%;
  height: 100%;
}
.preview-label,
time {
  position: absolute;
  padding: 6px 10px;
  background: #0008;
  border-radius: 6px;
}
.preview-label {
  top: 12px;
  left: 12px;
}
time {
  bottom: 12px;
  right: 12px;
}
</style>
