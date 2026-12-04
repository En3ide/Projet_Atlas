<script setup lang="ts">
import type { NasFile, NasListing } from '~/types/nas'
const api = useAtlasApi()
const auth = useAtlasAuth()
const { formatDate } = useAtlasSettings()
const config = useRuntimeConfig()
const presentation = useAtlasPresentation()
const files = ref<NasFile[]>([])
const currentPath = ref('/')
const configured = ref(false)
const connected = ref(false)
const loading = ref(true)
const transferring = ref(false)
const error = ref('')
const notice = ref('')
const truncated = ref(false)
const maxUpload = ref(100 * 1024 * 1024)
const uploadInput = ref<HTMLInputElement | null>(null)
const folderName = ref('')
const folderForm = ref(false)
const sortKey = ref<'name' | 'size' | 'modified' | 'type'>('name')
const direction = ref(1)
const busy = computed(() => loading.value || transferring.value)
const sortedFiles = computed(() =>
  [...files.value].sort((a, b) => {
    if ((a.type === 'directory') !== (b.type === 'directory'))
      return a.type === 'directory' ? -1 : 1
    const first = a[sortKey.value] ?? ''
    const second = b[sortKey.value] ?? ''
    return (
      direction.value *
      (typeof first === 'number' && typeof second === 'number'
        ? first - second
        : String(first).localeCompare(String(second), 'fr', { numeric: true }))
    )
  }),
)
const breadcrumbs = computed(() => {
  const parts = currentPath.value.split('/').filter(Boolean)
  return [
    { name: 'Partage', path: '/' },
    ...parts.map((name, index) => ({
      name,
      path: '/' + parts.slice(0, index + 1).join('/'),
    })),
  ]
})
const childPath = (name: string) =>
  currentPath.value.replace(/\/$/, '') + '/' + name
const downloadUrl = (file: NasFile) =>
  presentation.enabled
    ? '#'
    : String(config.public.apiBase).replace(/\/$/, '') +
      '/api/nas/download?path=' +
      encodeURIComponent(childPath(file.name))
const typeLabel = (file: NasFile) =>
  ({
    directory: 'Dossier',
    file: 'Fichier',
    link: 'Lien symbolique',
    other: 'Autre',
  })[file.type]

async function downloadDemo(file: NasFile, event: MouseEvent) {
  if (!presentation.enabled) return
  event.preventDefault()
  try {
    const blob = await api<Blob, 'blob'>('/nas/download', {
      query: { path: childPath(file.name) },
      responseType: 'blob',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = file.name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch (reason) {
    error.value = errorMessage(reason)
  }
}
function sizeLabel(bytes: number) {
  const units = ['o', 'Kio', 'Mio', 'Gio', 'Tio']
  const power =
    bytes > 0
      ? Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
      : 0
  return (
    new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(
      bytes / 1024 ** power,
    ) +
    ' ' +
    units[power]
  )
}
function errorMessage(reason: unknown) {
  return (
    (reason as { data?: { message?: string } }).data?.message ||
    'Impossible d’accéder au NAS. Vérifie sa connexion et réessaie.'
  )
}
function sortBy(key: typeof sortKey.value) {
  direction.value = sortKey.value === key ? -direction.value : 1
  sortKey.value = key
}
async function load(path = currentPath.value) {
  loading.value = true
  error.value = ''
  connected.value = false
  try {
    const status = await api<{ configured: boolean }>('/nas/status')
    configured.value = status.configured
    if (!status.configured) {
      files.value = []
      return
    }
    const result = await api<NasListing>('/nas/files', { query: { path } })
    currentPath.value = result.path
    files.value = result.files
    truncated.value = result.truncated
    maxUpload.value = result.maxUploadBytes
    connected.value = true
    folderForm.value = false
    folderName.value = ''
  } catch (reason) {
    error.value = errorMessage(reason)
  } finally {
    loading.value = false
  }
}
onMounted(() => load())

//on envoie le fichier directement au backend, qui le transmet au NAS par SFTP
async function upload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file || busy.value) return
  error.value = ''
  notice.value = ''
  if (file.size > maxUpload.value) {
    error.value =
      'La limite d’envoi est de ' + sizeLabel(maxUpload.value) + ' par fichier.'
    input.value = ''
    return
  }
  transferring.value = true
  try {
    await api('/nas/files', {
      method: 'POST',
      query: { path: currentPath.value, name: file.name },
      body: file,
      headers: { 'Content-Type': 'application/octet-stream' },
    })
    await load()
    notice.value = file.name + ' a été envoyé sur le NAS.'
  } catch (reason) {
    error.value = errorMessage(reason)
  } finally {
    transferring.value = false
    input.value = ''
  }
}
async function createFolder() {
  if (busy.value) return
  error.value = ''
  notice.value = ''
  transferring.value = true
  try {
    await api('/nas/folders', {
      method: 'POST',
      body: { path: currentPath.value, name: folderName.value.trim() },
    })
    await load()
    notice.value = 'Dossier créé sur le NAS.'
  } catch (reason) {
    error.value = errorMessage(reason)
  } finally {
    transferring.value = false
  }
}
</script>

<template>
  <div class="contenu">
    <section class="pannel cloud-panel" aria-labelledby="nas-title">
      <header class="cloud-header">
        <div>
          <h1 id="nas-title">Fichiers du NAS</h1>
          <p>Ton stockage partagé · SFTP</p>
        </div>
        <span class="connection-status" :class="{ online: connected }">{{
          loading
            ? 'Connexion…'
            : connected
              ? 'Connecté'
              : error
                ? 'Indisponible'
                : 'Non configuré'
        }}</span>
      </header>
      <p v-if="error" role="alert" class="message error">{{ error }}</p>
      <p v-if="notice" role="status" class="message">{{ notice }}</p>
      <div v-if="!configured && !loading && !error" class="empty-state">
        <p>Aucun NAS n’est configuré pour Atlas.</p>
        <NuxtLink v-if="auth.can('settings.manage')" to="/settings"
          >Configurer la connexion dans Settings → NAS</NuxtLink
        >
        <p v-else>
          Un administrateur peut configurer la connexion dans les paramètres.
        </p>
      </div>
      <div class="cloud-toolbar">
        <nav v-if="configured" aria-label="Dossier du NAS" class="breadcrumbs">
          <template v-for="(part, index) in breadcrumbs" :key="part.path">
            <span v-if="index" aria-hidden="true">/</span>
            <button
              type="button"
              :aria-current="part.path === currentPath ? 'location' : undefined"
              :disabled="busy || part.path === currentPath"
              @click="load(part.path)"
            >
              {{ part.name }}
            </button>
          </template>
        </nav>
        <div class="file-actions">
          <button type="button" :disabled="busy" @click="load()">
            Actualiser
          </button>
          <template v-if="auth.can('nas.write') && connected">
            <button
              type="button"
              :disabled="busy"
              @click="uploadInput?.click()"
            >
              Envoyer un fichier
            </button>
            <input
              ref="uploadInput"
              class="sr-only"
              type="file"
              aria-label="Fichier à envoyer"
              :disabled="busy"
              @change="upload"
            />
            <button
              type="button"
              :disabled="busy"
              @click="folderForm = !folderForm"
            >
              Nouveau dossier
            </button>
          </template>
        </div>
      </div>
      <form
        v-if="folderForm"
        class="folder-form"
        @submit.prevent="createFolder"
      >
        <label for="nas-new-folder">Nom du dossier</label>
        <input
          id="nas-new-folder"
          v-model="folderName"
          type="text"
          maxlength="255"
          required
          :disabled="busy"
        />
        <button type="submit" :disabled="busy || !folderName.trim()">
          Créer le dossier
        </button>
        <button type="button" :disabled="busy" @click="folderForm = false">
          Annuler
        </button>
      </form>
      <p v-if="loading || transferring" role="status">
        {{ transferring ? 'Transfert en cours…' : 'Chargement des fichiers…' }}
      </p>
      <p v-if="truncated && connected">
        Seuls les 5 000 premiers éléments sont affichés.
      </p>
      <div v-if="configured && connected" class="file-table-scroll">
        <table>
          <thead>
            <tr>
              <th
                v-for="column in [
                  { key: 'name', label: 'Nom' },
                  { key: 'type', label: 'Type' },
                  { key: 'size', label: 'Taille' },
                  { key: 'modified', label: 'Modifié' },
                ]"
                :key="column.key"
                :aria-sort="
                  sortKey === column.key
                    ? direction === 1
                      ? 'ascending'
                      : 'descending'
                    : 'none'
                "
              >
                <button
                  type="button"
                  @click="sortBy(column.key as typeof sortKey)"
                >
                  {{ column.label }}
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="file in sortedFiles" :key="file.name">
              <td class="file-name">
                <button
                  v-if="file.type === 'directory'"
                  type="button"
                  :disabled="busy"
                  @click="load(childPath(file.name))"
                >
                  <span aria-hidden="true">📁</span> {{ file.name }}
                </button>
                <a
                  v-else-if="file.type === 'file'"
                  :href="downloadUrl(file)"
                  @click="downloadDemo(file, $event)"
                  target="_blank"
                  rel="noopener"
                  :aria-label="'Télécharger ' + file.name"
                  ><span aria-hidden="true">📄</span> {{ file.name }}</a
                >
                <span v-else>{{ file.name }}</span>
              </td>
              <td>{{ typeLabel(file) }}</td>
              <td>{{ file.type === 'file' ? sizeLabel(file.size) : '—' }}</td>
              <td>{{ file.modified ? formatDate(file.modified) : '—' }}</td>
            </tr>
            <tr v-if="connected && !files.length">
              <td colspan="4">Ce dossier est vide.</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="connected" class="file-help">
        Clique sur un dossier pour l’ouvrir ou sur un fichier pour le
        télécharger.<template v-if="auth.can('nas.write')">
          Les envois sont limités à {{ sizeLabel(maxUpload) }} par fichier et ne
          remplacent pas les fichiers existants.</template
        >
      </p>
    </section>
  </div>
</template>

<style scoped>
.cloud-panel {
  margin: 0;
  min-height: 65vh;
  min-width: 0;
}
.cloud-header,
.cloud-toolbar {
  display: flex;
  justify-content: space-between;
  gap: 20px;
  align-items: center;
  flex-wrap: wrap;
  margin-bottom: 24px;
}
.cloud-header h1 {
  margin: 0 0 8px;
}
.cloud-header p {
  margin: 0;
}
.connection-status {
  border: 1px solid var(--color-border);
  border-radius: 20px;
  padding: 8px 14px;
}
.connection-status.online {
  color: var(--atlas-accent);
  border-color: var(--atlas-accent);
}
.breadcrumbs,
.file-actions {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
  min-width: 0;
}
button,
input {
  font: inherit;
  color: var(--color-text);
  border: 1px solid var(--color-border);
  border-radius: 10px;
  padding: 10px 12px;
  background: var(--color-link);
}
button {
  cursor: pointer;
}
button:hover:not(:disabled) {
  background: var(--color-link-hover);
}
button:disabled {
  opacity: 0.5;
  cursor: default;
}
button:focus-visible,
a:focus-visible,
input:focus-visible {
  outline: 2px solid var(--atlas-accent);
  outline-offset: 3px;
}
.breadcrumbs button {
  overflow-wrap: anywhere;
  max-width: 100%;
}
.folder-form {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin: 20px 0;
}
.folder-form input {
  min-width: 0;
  max-width: 100%;
}
.file-table-scroll {
  width: 100%;
  overflow-x: auto;
}
table {
  width: 100%;
  border-collapse: collapse;
}
th {
  text-align: left;
}
th,
td {
  padding: 12px;
  border-bottom: 1px solid var(--color-border);
}
th button {
  font-size: 13px;
}
.file-name {
  min-width: 180px;
}
.file-name button,
.file-name a {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  text-align: left;
  overflow-wrap: anywhere;
  color: var(--color-text);
}
.file-name a {
  padding: 10px 12px;
}
.file-name a:hover {
  color: var(--atlas-accent);
}
.message,
.empty-state {
  padding: 14px;
  border-radius: 10px;
  background: var(--color-link);
}
.error {
  color: #ffb4a8;
}
.empty-state a {
  color: var(--atlas-accent);
}
.file-help {
  margin-top: 20px;
  font-size: 12px;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
@media (max-width: 600px) {
  .cloud-panel {
    padding: 16px;
  }
  .file-actions {
    width: 100%;
  }
}
</style>
