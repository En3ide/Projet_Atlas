<script setup lang="ts">
import type { NasConfig, NasConfigView } from '~/types/nas'
const api = useAtlasApi()
const auth = useAtlasAuth()
const presentation = useAtlasPresentation()
const draft = reactive<NasConfig>({
  host: '',
  port: 22,
  username: '',
  rootPath: '/',
  fingerprint: '',
})
const saved = ref<NasConfigView | null>(null)
const password = ref('')
const ready = ref(false)
const busy = ref(false)
const message = ref('')
const failed = ref(false)
const reusable = computed(
  () =>
    saved.value?.passwordSaved &&
    saved.value.host === draft.host &&
    saved.value.port === draft.port &&
    saved.value.username === draft.username,
)

function apply(config: NasConfig) {
  const { host, port, username, rootPath, fingerprint } = config
  Object.assign(draft, { host, port, username, rootPath, fingerprint })
}

function errorMessage(reason: unknown) {
  return (
    (reason as { data?: { message?: string } }).data?.message ||
    'Impossible de contacter le NAS.'
  )
}
async function load() {
  busy.value = true
  message.value = ''
  try {
    const config = await api<NasConfigView>('/nas/config')
    saved.value = config
    apply(config)
    password.value = ''
    ready.value = true
    failed.value = false
  } catch (reason) {
    failed.value = true
    message.value = errorMessage(reason)
  } finally {
    busy.value = false
  }
}
onMounted(load)
onBeforeUnmount(() => {
  password.value = ''
})

async function run(action: 'save' | 'test' | 'fingerprint') {
  if (busy.value || !ready.value) return
  busy.value = true
  message.value = ''
  failed.value = false
  try {
    if (action === 'fingerprint') {
      const result = await api<{ fingerprint: string }>('/nas/fingerprint', {
        method: 'POST',
        body: { host: draft.host.trim(), port: draft.port },
      })
      draft.fingerprint = result.fingerprint
      message.value =
        'Empreinte récupérée. Compare-la à celle du NAS avant de tester ou d’enregistrer la connexion.'
    } else {
      const body = {
        ...draft,
        host: draft.host.trim(),
        username: draft.username.trim(),
        rootPath: draft.rootPath.trim(),
        fingerprint: draft.fingerprint.trim(),
        ...(password.value ? { password: password.value } : {}),
      }
      if (action === 'test') {
        const result = await api<{ message: string }>('/nas/test', {
          method: 'POST',
          body,
        })
        message.value = result.message
      } else {
        saved.value = await api<NasConfigView>('/nas/config', {
          method: 'PATCH',
          body,
        })
        apply(saved.value)
        password.value = ''
        message.value = presentation.enabled
          ? 'Configuration NAS modifiée pour cette présentation.'
          : 'Connexion NAS enregistrée. Tu peux ouvrir les fichiers depuis le menu principal.'
      }
    }
  } catch (reason) {
    failed.value = true
    message.value = errorMessage(reason)
  } finally {
    busy.value = false
  }
}
async function disconnect() {
  if (busy.value) return
  busy.value = true
  try {
    await api('/nas/config', { method: 'DELETE' })
    password.value = ''
    busy.value = false
    await load()
    message.value =
      'Connexion retirée d’Atlas. Les fichiers du NAS sont conservés.'
  } catch (reason) {
    failed.value = true
    message.value = errorMessage(reason)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="nas-settings">
    <p v-if="presentation.enabled">
      Le NAS et ses paramètres sont fictifs. Aucun serveur n’est contacté en
      mode présentation.
    </p>
    <p>
      La connexion utilise SFTP, avec chiffrement SSH. Active ce service sur le
      NAS et utilise un compte ayant accès au dossier à partager.
    </p>
    <p>
      Cette connexion est partagée avec les comptes autorisés à accéder au NAS
      dans Atlas.
    </p>
    <p v-if="message" :role="failed ? 'alert' : 'status'">{{ message }}</p>
    <button v-if="!ready && !busy" type="button" @click="load">
      Réessayer le chargement
    </button>
    <form @submit.prevent="run('save')">
      <fieldset :disabled="!ready || busy">
        <div class="nas-fields">
          <label for="nas-host"
            >Adresse du NAS
            <input
              id="nas-host"
              v-model="draft.host"
              type="text"
              placeholder="192.168.1.20 ou nas.local"
              maxlength="253"
              autocomplete="off"
              required
            />
          </label>
          <label for="nas-port"
            >Port SFTP
            <input
              id="nas-port"
              v-model.number="draft.port"
              type="number"
              min="1"
              max="65535"
              step="1"
              required
            />
          </label>
          <label for="nas-username"
            >Identifiant NAS
            <input
              id="nas-username"
              v-model="draft.username"
              type="text"
              maxlength="128"
              autocomplete="off"
              required
            />
          </label>
          <label for="nas-password"
            >Mot de passe NAS
            <input
              id="nas-password"
              v-model="password"
              type="password"
              :placeholder="
                reusable
                  ? 'Enregistré — laisser vide pour le conserver'
                  : 'Mot de passe du compte NAS'
              "
              :required="!reusable"
              autocomplete="new-password"
            />
          </label>
          <label for="nas-root" class="full-width"
            >Dossier partagé
            <input
              id="nas-root"
              v-model="draft.rootPath"
              type="text"
              placeholder="/volume1/partage"
              maxlength="4096"
              required
              aria-describedby="nas-root-help"
            />
          </label>
          <p id="nas-root-help" class="full-width help">
            Chemin visible par SFTP. Atlas présente ce dossier comme la racine
            du partage.
          </p>
          <label for="nas-fingerprint" class="full-width"
            >Empreinte du NAS (SHA256)
            <input
              id="nas-fingerprint"
              v-model="draft.fingerprint"
              type="text"
              placeholder="SHA256:…"
              autocomplete="off"
              required
              aria-describedby="nas-key-help"
            />
          </label>
          <p id="nas-key-help" class="full-width help">
            Compare l’empreinte à celle affichée dans la console ou
            l’administration du NAS. Aucun mot de passe n’est envoyé lors de sa
            récupération.
          </p>
        </div>
        <div class="nas-actions">
          <button
            type="button"
            :disabled="!draft.host || !draft.port"
            @click="run('fingerprint')"
          >
            Récupérer l’empreinte
          </button>
          <button type="button" @click="run('test')">
            Tester la connexion
          </button>
          <button type="submit" class="primary">
            Enregistrer la connexion
          </button>
          <button v-if="saved?.configured" type="button" @click="disconnect">
            Retirer la connexion
          </button>
        </div>
      </fieldset>
    </form>
    <p v-if="busy" role="status">Opération en cours…</p>
    <NuxtLink v-if="saved?.configured && auth.can('nas.read')" to="/cloud"
      >Ouvrir les fichiers du NAS →</NuxtLink
    >
  </div>
</template>

<style scoped>
.nas-settings {
  display: grid;
  gap: 16px;
}
.nas-settings p {
  margin: 0;
  line-height: 1.6;
}
fieldset {
  border: 0;
  padding: 0;
  min-width: 0;
}
.nas-fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 16px;
}
label {
  display: grid;
  gap: 8px;
  min-width: 0;
}
.full-width {
  grid-column: 1 / -1;
}
input,
button {
  font: inherit;
  padding: 11px 12px;
  border-radius: 10px;
  border: 1px solid var(--color-border);
  background: var(--color-link);
  color: var(--color-text);
  min-width: 0;
}
input {
  width: 100%;
}
button {
  cursor: pointer;
}
button:hover:not(:disabled) {
  background: var(--color-link-hover);
}
button:disabled,
input:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.nas-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 20px;
}
.help {
  font-size: 12px;
  opacity: 0.8;
}
a {
  color: var(--atlas-accent);
}
[role='alert'] {
  color: #ffb4a8;
}
input:focus-visible,
button:focus-visible {
  outline: 2px solid var(--atlas-accent);
  outline-offset: 3px;
}
@media (max-width: 650px) {
  .nas-fields {
    grid-template-columns: 1fr;
  }
}
</style>
