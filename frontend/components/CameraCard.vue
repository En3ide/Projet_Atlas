<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type Hls from 'hls.js'
const preferences = useAtlasSettings().values
const { can } = useAtlasAuth()
const presentation = useAtlasPresentation()

const props = defineProps<{
  camera: { name: string; label: string; url: string }
}>()

const emit = defineEmits<{
  remove: [name: string]
}>()

const videoRef = ref<HTMLVideoElement | null>(null)
const state = ref<'loading' | 'playing' | 'paused' | 'error'>('loading')
const errorMessage = ref('')
let player: Hls | null = null
let generation = 0
let mounted = false
let loadingTimer: ReturnType<typeof setTimeout> | undefined
let removeListeners = () => {}

const statusLabel = computed(() =>
  presentation.enabled
    ? 'Aperçu simulé'
    : {
        loading: 'Chargement',
        playing: 'En direct',
        paused: 'En pause',
        error: 'Flux indisponible',
      }[state.value],
)

//on arrête le flux avant de retirer la caméra ou de changer son adresse
function stopVideo() {
  clearTimeout(loadingTimer)
  removeListeners()
  removeListeners = () => {}
  player?.destroy()
  player = null
  const video = videoRef.value
  if (video) {
    video.pause()
    video.removeAttribute('src')
    video.load()
  }
}

/**
 * Cette fonction ouvre le flux HLS de la caméra et suit son état de lecture
 */
async function startVideo() {
  const current = ++generation
  stopVideo()
  if (presentation.enabled) {
    state.value = 'paused'
    return
  }
  const video = videoRef.value
  if (!mounted || !video) return
  state.value = 'loading'
  errorMessage.value = ''
  const active = () => mounted && current === generation

  const fail = (message: string) => {
    if (!active()) return
    generation++
    stopVideo()
    state.value = 'error'
    errorMessage.value = message
  }
  const unavailable =
    'Impossible de lire ce flux. Vérifie son adresse et son accès depuis le navigateur.'
  const playing = () => {
    if (!active()) return
    clearTimeout(loadingTimer)
    state.value = 'playing'
  }
  const paused = () => {
    if (!active() || state.value === 'error') return
    clearTimeout(loadingTimer)
    state.value = 'paused'
  }
  const waiting = () => {
    if (active() && state.value !== 'error') state.value = 'loading'
  }
  const error = () => fail(unavailable)
  video.addEventListener('playing', playing)
  video.addEventListener('pause', paused)
  video.addEventListener('ended', paused)
  video.addEventListener('waiting', waiting)
  video.addEventListener('error', error)
  removeListeners = () => {
    video.removeEventListener('playing', playing)
    video.removeEventListener('pause', paused)
    video.removeEventListener('ended', paused)
    video.removeEventListener('waiting', waiting)
    video.removeEventListener('error', error)
  }
  loadingTimer = setTimeout(
    () => fail('Le flux ne répond pas. Vérifie que la caméra est disponible.'),
    30_000,
  )

  const play = () => {
    if (!active()) return
    if (!preferences.value.autoplay) {
      paused()
      return
    }
    void video.play().catch((reason: unknown) => {
      if (!active()) return
      if (reason instanceof DOMException && reason.name === 'NotAllowedError') {
        paused()
      } else if (!(
        reason instanceof DOMException && reason.name === 'AbortError'
      )) {
        fail(unavailable)
      }
    })
  }

  try {
    //on charge le lecteur uniquement côté navigateur
    const { default: HlsPlayer } = await import('hls.js')
    if (!active()) return
    if (HlsPlayer.isSupported()) {
      player = new HlsPlayer()
      player.on(HlsPlayer.Events.MANIFEST_PARSED, play)
      player.on(HlsPlayer.Events.ERROR, (_event, details) => {
        if (details.fatal) fail(unavailable)
      })
      player.loadSource(props.camera.url)
      player.attachMedia(video)
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = props.camera.url
      play()
    } else {
      fail('Ce navigateur ne permet pas de lire ce flux HLS.')
    }
  } catch {
    fail(unavailable)
  }
}

onMounted(() => {
  mounted = true
  void startVideo()
})

watch(
  () => props.camera.url,
  () => {
    if (mounted) void startVideo()
  },
)

onBeforeUnmount(() => {
  mounted = false
  generation++
  stopVideo()
})
</script>

<template>
  <article class="pannel camera-card" :aria-label="camera.label">
    <header class="camera-header">
      <h2 :title="camera.label">{{ camera.label }}</h2>
      <div class="camera-actions">
        <span
          class="camera-status"
          :class="`camera-status-${state}`"
          role="status"
        >
          {{ statusLabel }}
        </span>
        <button
          v-if="can('cameras.manage')"
          class="camera-remove"
          type="button"
          :aria-label="`Supprimer ${camera.label}`"
          :title="`Supprimer ${camera.label}`"
          @click="emit('remove', camera.name)"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            aria-hidden="true"
          >
            <path
              d="M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6M14 10v6"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
      </div>
    </header>

    <PresentationCamera v-if="presentation.enabled" :label="camera.label" />
    <video
      v-else
      ref="videoRef"
      class="camera-video"
      :aria-label="`Flux vidéo de ${camera.label}`"
      controls
      :autoplay="Boolean(preferences.autoplay)"
      :muted="Boolean(preferences.muted)"
      playsinline
    ></video>

    <div v-if="errorMessage" class="camera-error">
      <p role="alert">{{ errorMessage }}</p>
      <button type="button" class="camera-retry" @click="startVideo">
        Réessayer
      </button>
    </div>
  </article>
</template>

<style scoped>
.camera-card {
  min-width: 0;
  margin: 0;
  padding: 0;
  overflow: hidden;
}

.camera-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 60px;
  padding: 14px 18px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
  background-color: rgba(255, 255, 255, 0.02);
}

.camera-header h2 {
  flex: 1 1 130px;
  min-width: 0;
  margin: 0;
  overflow-wrap: anywhere;
  font-size: 18px;
}

.camera-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.camera-status {
  padding: 6px 10px;
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 10px;
  color: #cbd5e1;
  background: rgba(255, 255, 255, 0.05);
  font-size: 12px;
}

.camera-status-playing {
  color: var(--atlas-accent, #00ff78);
  border-color: color-mix(
    in srgb,
    var(--atlas-accent, #00ff78) 20%,
    transparent
  );
  background: color-mix(in srgb, var(--atlas-accent, #00ff78) 12%, transparent);
}

.camera-status-error {
  color: #ffb4b4;
  border-color: rgba(255, 120, 120, 0.3);
  background: rgba(255, 120, 120, 0.08);
}

.camera-remove,
.camera-retry {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 38px;
  min-height: 38px;
  padding: 7px 10px;
  border: 1px solid rgba(255, 120, 120, 0.25);
  border-radius: 10px;
  background: rgba(255, 120, 120, 0.06);
  color: #ffb4b4;
  font: inherit;
  cursor: pointer;
}

.camera-remove:hover,
.camera-retry:hover {
  background: rgba(255, 120, 120, 0.15);
}

.camera-remove svg {
  width: 20px;
  height: 20px;
}

.camera-remove:focus-visible,
.camera-retry:focus-visible {
  outline: 2px solid var(--atlas-accent, #00ff78);
  outline-offset: 3px;
}

.camera-video {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  max-height: 360px;
  background: black;
  object-fit: contain;
}

.camera-error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 18px;
}

.camera-error p {
  flex: 1 1 180px;
  margin: 0;
  color: #ffb4b4;
  font-size: 14px;
}
</style>
