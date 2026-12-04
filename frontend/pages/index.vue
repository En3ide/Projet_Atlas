<script setup lang="ts">
import CameraCard from '~/components/CameraCard.vue'

type Camera = { name: string; label: string; url: string }
const defaultCameras: Camera[] = [
  {
    name: 'camera1',
    label: 'Amiens',
    url: 'https://visionenvironnement.quanteec.com/contents/encodings/live/6085bba1-eaf8-46e0-746c-7561-6665-64-a59e-d4220c8f0b8ed/media_0.m3u8',
  },

  {
    name: 'camera2',
    label: 'Webcam Bailleul - Boule Flamande',
    url: 'https://visionenvironnement.quanteec.com/contents/encodings/live/20b41781-b470-456b-746c-7561-6665-64-add0-68ce669556cbd/media_0.m3u8',
  },

  {
    name: 'camera3',
    label: 'Port de Nice',
    url: 'https://deliverys4.quanteec.com/contents/encodings/vod/2f7bbb49-b6c0-4bd1-3634-3130-6d61-63-8397-67c873cc0e13d/media_0.m3u8',
  },

  {
    name: 'camera4',
    label: 'Promenade des Anglais',
    url: 'https://ds2-cache.quanteec.com/contents/encodings/live/4c362a32-a803-482b-3338-3630-6d61-63-b2af-1318979a1b8fd/media_1.m3u8',
  },

  {
    name: 'camera5',
    label: 'Port de Nice (HLS)',
    url: 'https://deliverys4.quanteec.com/contents/encodings/vod/1875b0fa-4e81-4717-3634-3130-6d61-63-8d41-5d7e1a962a76d/media_1.m3u8',
  },
  {
    name: 'camera6',
    label: 'Port de Villefranche-sur-Mer (HLS)',
    url: 'https://ds2-cache.quanteec.com/contents/encodings/live/8c26eae2-6653-4f7d-3931-3730-6d61-63-a9d0-7259aeb98134d/master.m3u8',
  },
]
const api = useAtlasApi()
const { can } = useAtlasAuth()
const preferences = useAtlasSettings().values
const gridStyle = computed(() =>
  preferences.value.cameraColumns === 'auto'
    ? undefined
    : {
        '--camera-columns': `repeat(${preferences.value.cameraColumns}, minmax(0, 1fr))`,
      },
)
const cameras = ref<Camera[]>([])
const ready = ref(false)
const dialog = ref<HTMLDialogElement | null>(null)
const cameraLabel = ref('')
const cameraUrl = ref('')
const formError = ref('')
const storageMessage = ref('')
const removedCamera = ref<{ camera: Camera; index: number } | null>(null)

function streamUrl(value: string) {
  const url = new URL(value.trim())
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password
  ) {
    throw new Error(
      'Utilise une adresse de flux HLS HTTP ou HTTPS, sans identifiants dans l’URL.',
    )
  }
  return url.href
}

//on récupère les caméras enregistrées sur le serveur
onMounted(async () => {
  try {
    cameras.value = await api<Camera[]>('/cameras')
  } catch {
    storageMessage.value =
      'Impossible de charger les caméras depuis le serveur.'
  } finally {
    ready.value = true
  }
})

async function importDemoCameras() {
  try {
    const added = []
    for (const camera of defaultCameras) {
      if (!cameras.value.some((item) => item.name === camera.name))
        added.push(
          await api<Camera>('/cameras', { method: 'POST', body: camera }),
        )
    }
    cameras.value = await api<Camera[]>('/cameras')
    storageMessage.value = ''
  } catch {
    cameras.value = await api<Camera[]>('/cameras').catch(() => cameras.value)
    storageMessage.value =
      'Certaines caméras de démonstration n’ont pas pu être ajoutées.'
  }
}
function resetForm() {
  cameraLabel.value = ''
  cameraUrl.value = ''
  formError.value = ''
}

function openCameraForm() {
  resetForm()
  dialog.value?.showModal()
}

/**
 * Cette fonction ajoute la caméra et enregistre la nouvelle liste
 */
async function addCamera() {
  const label = cameraLabel.value.trim()
  if (!label) {
    formError.value = 'Renseigne le nom de la caméra.'
    return
  }
  let url: string
  try {
    url = streamUrl(cameraUrl.value)
  } catch (error) {
    formError.value =
      error instanceof TypeError
        ? 'Renseigne une adresse de flux valide, par exemple https://camera.example/live.m3u8.'
        : error instanceof Error
          ? error.message
          : 'L’adresse du flux est invalide.'
    return
  }
  try {
    const camera = await api<Camera>('/cameras', {
      method: 'POST',
      body: { name: crypto.randomUUID(), label, url },
    })
    cameras.value.push(camera)
    removedCamera.value = null
    storageMessage.value = ''
    dialog.value?.close()
  } catch (reason) {
    formError.value =
      (reason as { data?: { message?: string } }).data?.message ||
      'Impossible d’enregistrer la caméra.'
  }
}

//on garde la caméra supprimée pour pouvoir annuler la suppression
async function removeCamera(name: string) {
  const index = cameras.value.findIndex((camera) => camera.name === name)
  if (index < 0) return
  const camera = cameras.value[index]
  if (!camera) return
  try {
    await api('/cameras/' + encodeURIComponent(name), { method: 'DELETE' })
    removedCamera.value = { camera, index }
    cameras.value.splice(index, 1)
    storageMessage.value = ''
  } catch {
    storageMessage.value = 'Impossible de supprimer cette caméra.'
  }
}

async function undoRemove() {
  if (!removedCamera.value) return
  const { camera, index } = removedCamera.value
  try {
    await api('/cameras', { method: 'POST', body: camera })
    cameras.value.splice(index, 0, camera)
    removedCamera.value = null
    storageMessage.value = ''
  } catch {
    storageMessage.value = 'Impossible de restaurer cette caméra.'
  }
}
</script>

<template>
  <div class="contenu">
    <div class="pannel welcome-panel">
      <h1>{{ preferences.instanceName }}</h1>
      <p>
        Bienvenue sur <strong>Atlas</strong>, une plateforme centralisée de
        supervision et de gestion de votre infrastructure domestique et réseau
        local.
      </p>
      <p>
        Accédez à vos caméras, surveillez vos équipements, gérez votre NAS et
        supervisez votre réseau depuis une interface unique.
      </p>
    </div>

    <section aria-labelledby="cameras-heading" class="cameras-section">
      <div class="cameras-toolbar">
        <h2 id="cameras-heading">
          Caméras <span v-if="ready">({{ cameras.length }})</span>
        </h2>
        <p v-if="removedCamera" class="camera-notice" role="status">
          {{ removedCamera.camera.label }} supprimée.
          <button type="button" class="text-button" @click="undoRemove">
            Annuler
          </button>
        </p>
      </div>
      <p v-if="storageMessage" class="camera-warning" role="alert">
        {{ storageMessage }}
      </p>
      <p v-if="!ready" role="status">Chargement des caméras…</p>
      <p v-else-if="cameras.length === 0" class="camera-empty">
        Aucune caméra configurée pour le moment.
      </p>

      <div class="grid-pannels video-pannel" :style="gridStyle">
        <CameraCard
          v-for="camera in cameras"
          :key="camera.name"
          :camera="camera"
          @remove="removeCamera"
        />
        <button
          v-if="ready && can('cameras.manage')"
          class="add_camera"
          type="button"
          :disabled="!ready"
          @click="openCameraForm"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            aria-hidden="true"
          >
            <path d="M12 5v14M5 12h14" stroke-linecap="round" />
          </svg>
          <span>Ajouter une caméra</span>
        </button>
      </div>
    </section>

    <button
      v-if="ready && cameras.length === 0 && can('cameras.manage')"
      class="text-button"
      type="button"
      @click="importDemoCameras"
    >
      Ajouter les caméras de démonstration
    </button>
    <dialog
      ref="dialog"
      class="camera-dialog"
      aria-labelledby="camera-dialog-title"
      @close="resetForm"
    >
      <form class="camera-form" @submit.prevent="addCamera">
        <div class="dialog-heading">
          <h2 id="camera-dialog-title">Ajouter une caméra</h2>
          <button
            type="button"
            class="close-button"
            aria-label="Fermer le formulaire"
            @click="dialog?.close()"
          >
            ×
          </button>
        </div>
        <label for="camera-label">Nom de la caméra</label>
        <input
          id="camera-label"
          v-model="cameraLabel"
          maxlength="100"
          placeholder="Entrée, jardin…"
          required
          autofocus
        />
        <label for="camera-url">Adresse du flux HLS</label>
        <input
          id="camera-url"
          v-model="cameraUrl"
          type="url"
          maxlength="4096"
          placeholder="https://camera.example/live.m3u8"
          required
          aria-describedby="camera-url-help"
        />
        <p id="camera-url-help" class="field-help">
          Utilise un flux HLS accessible par le navigateur. Une adresse RTSP
          nécessite une passerelle vidéo.
        </p>
        <p v-if="formError" class="form-error" role="alert">{{ formError }}</p>
        <div class="dialog-actions">
          <button
            type="button"
            class="secondary-button"
            @click="dialog?.close()"
          >
            Annuler
          </button>
          <button type="submit" class="primary-button">Ajouter</button>
        </div>
      </form>
    </dialog>
  </div>
</template>

<style scoped>
.welcome-panel {
  margin: 0;
  min-height: auto;
}
.cameras-section {
  margin-top: 32px;
}
.cameras-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 20px;
}
.cameras-toolbar h2 {
  margin: 0;
  font-size: 22px;
}
.cameras-toolbar h2 span {
  color: rgba(255, 255, 255, 0.55);
  font-size: 16px;
}
.video-pannel {
  grid-template-columns: var(
    --camera-columns,
    repeat(auto-fit, minmax(min(100%, 320px), 1fr))
  );
  align-items: stretch;
  gap: 24px;
}
.add_camera {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  min-height: 300px;
  border: 2px dashed
    color-mix(in srgb, var(--atlas-accent, #00ff78) 30%, transparent);
  border-radius: 24px;
  background: color-mix(in srgb, var(--atlas-accent, #00ff78) 3%, transparent);
  color: var(--atlas-accent, #00ff78);
  font: inherit;
  cursor: pointer;
  transition:
    background-color 150ms,
    border-color 150ms;
}
.add_camera:hover {
  background: color-mix(in srgb, var(--atlas-accent, #00ff78) 9%, transparent);
  border-color: var(--atlas-accent, #00ff78);
}
.add_camera svg {
  width: 40px;
  height: 40px;
}
button:focus-visible,
input:focus-visible {
  outline: 2px solid var(--atlas-accent, #00ff78);
  outline-offset: 3px;
}
button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.camera-notice,
.camera-empty,
.field-help {
  color: rgba(255, 255, 255, 0.65);
}
.camera-notice {
  margin: 0;
}
.text-button {
  padding: 4px 8px;
  border: 0;
  background: transparent;
  color: var(--atlas-accent, #00ff78);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}
.camera-warning,
.form-error {
  color: #ffb4a8;
}
.camera-dialog {
  width: min(520px, calc(100vw - 32px));
  max-height: calc(100dvh - 32px);
  padding: 28px;
  border: 1px solid
    color-mix(in srgb, var(--atlas-accent, #00ff78) 20%, transparent);
  border-radius: 20px;
  color: #e2e8f0;
  background: #111827;
  overflow-y: auto;
  box-sizing: border-box;
}
.camera-dialog::backdrop {
  background: rgba(0, 0, 0, 0.7);
}
.camera-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.dialog-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.dialog-heading h2 {
  margin: 0;
  font-size: 22px;
}
.close-button {
  padding: 0 8px;
  border: 0;
  background: transparent;
  color: inherit;
  font-size: 30px;
  cursor: pointer;
}
.camera-form input {
  min-width: 0;
  width: 100%;
  padding: 12px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 10px;
  color: inherit;
  background: #0a101c;
  font: inherit;
  box-sizing: border-box;
}
.field-help {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
}
.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  margin-top: 12px;
}
.primary-button,
.secondary-button {
  padding: 10px 18px;
  border: 1px solid
    color-mix(in srgb, var(--atlas-accent, #00ff78) 30%, transparent);
  border-radius: 10px;
  font: inherit;
  cursor: pointer;
}
.primary-button {
  color: #04140c;
  background: var(--atlas-accent, #00ff78);
}
.secondary-button {
  color: #e2e8f0;
  background: transparent;
}
@media (max-width: 768px) {
  .video-pannel {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 600px) {
  .add_camera {
    min-height: 220px;
  }
  .camera-dialog {
    padding: 20px;
  }
}
</style>
