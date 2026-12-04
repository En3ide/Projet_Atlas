<script setup lang="ts">
import { defaultSettings, settingsSections } from '~/utils/settings'
import type { SettingsSection, SettingsValues } from '~/utils/settings'
const config = useRuntimeConfig()
const settings = useAtlasSettings()
const auth = useAtlasAuth()
const presentation = useAtlasPresentation()
const active = ref('general')
const sections = computed(() =>
  settingsSections
    .filter(
      (section) =>
        section.id !== 'administration' ||
        (ready.value && auth.can('users.manage')),
    )
    .filter(
      (section) =>
        section.id !== 'nas' || (ready.value && auth.can('settings.manage')),
    ),
)
const current = computed(
  () =>
    sections.value.find((section) => section.id === active.value) ??
    sections.value[0]!,
)
const values = reactive(defaultSettings())
const saved = ref(defaultSettings())
const ready = ref(false)
const loading = ref(true)
const saving = ref(false)
const notice = ref('')
const failure = ref(false)
function isDirty(section: SettingsSection) {
  return section.fields.some(
    (field) =>
      settings.editable(field.key) &&
      values[field.key] !== saved.value[field.key],
  )
}
watch(active, () => {
  if (ready.value) {
    notice.value = ''
    failure.value = false
  }
})
watch(sections, (available) => {
  if (!available.some((section) => section.id === active.value))
    active.value = 'general'
})

//on charge les préférences du compte depuis l’API avant de permettre la modification
async function load() {
  loading.value = true
  ready.value = false
  notice.value = ''
  failure.value = false
  try {
    await settings.load()
    saved.value = { ...settings.values.value }
    Object.assign(values, settings.values.value)
    ready.value = true
  } catch {
    failure.value = true
    notice.value =
      'Impossible de charger tes préférences depuis le serveur. Réessaie avant de les modifier.'
  } finally {
    loading.value = false
  }
}
onMounted(load)

//on enregistre uniquement le panneau choisi pour garder les autres modifications en attente
async function save() {
  if (!ready.value || saving.value) return
  notice.value = ''
  failure.value = false
  const patch: SettingsValues = {}
  for (const field of current.value.fields) {
    if (
      !settings.editable(field.key) ||
      values[field.key] === saved.value[field.key]
    )
      continue
    patch[field.key] =
      typeof values[field.key] === 'string'
        ? String(values[field.key]).trim()
        : values[field.key]!
  }
  if (!Object.keys(patch).length) return
  saving.value = true
  try {
    const stored = await settings.save(patch)
    for (const key of Object.keys(stored)) {
      if (key in patch || values[key] === saved.value[key])
        values[key] = stored[key]!
    }
    saved.value = { ...stored }
    notice.value = presentation.enabled
      ? 'Préférences modifiées pour cette présentation.'
      : 'Préférences enregistrées sur le serveur.'
  } catch (reason) {
    failure.value = true
    const message = (reason as { data?: { message?: string | string[] } }).data
      ?.message
    notice.value =
      (Array.isArray(message) ? message.join(' ') : message) ||
      'Enregistrement impossible. Tes modifications restent dans le formulaire.'
  } finally {
    saving.value = false
  }
}
function reset() {
  if (!ready.value || saving.value) return
  for (const field of current.value.fields) {
    if (settings.editable(field.key)) values[field.key] = field.default
  }
  failure.value = false
  notice.value = 'Valeurs par défaut restaurées. Enregistre pour les conserver.'
}
</script>

<template>
  <div class="contenu settings-page">
    <header class="settings-header">
      <div>
        <p class="eyebrow">ATLAS / PRÉFÉRENCES</p>
        <h1>Configuration</h1>
        <p>Personnalise ton espace de supervision.</p>
      </div>
      <span class="local-badge">{{
        presentation.enabled
          ? 'Présentation · mémoire temporaire'
          : 'SQLite · stockage local'
      }}</span>
    </header>
    <p v-if="presentation.enabled" class="scope-note">
      Les réglages et les comptes de cette démonstration sont fictifs. Les
      modifications restent temporaires et sont réinitialisées au rechargement
      de la page.
    </p>
    <div class="settings-layout">
      <nav class="settings-nav" aria-label="Panneaux de configuration">
        <button
          v-for="section in sections"
          :key="section.id"
          type="button"
          :aria-pressed="active === section.id"
          :class="{ selected: active === section.id }"
          :disabled="loading || saving"
          @click="active = section.id"
        >
          {{ section.title
          }}<span
            v-if="isDirty(section)"
            class="dirty-indicator"
            aria-label="Modifications non enregistrées"
            >•</span
          >
        </button>
      </nav>
      <section
        class="pannel settings-panel"
        aria-labelledby="settings-panel-title"
      >
        <header class="panel-header">
          <h2 id="settings-panel-title">{{ current.title }}</h2>
          <p>{{ current.description }}</p>
        </header>
        <p v-if="loading" role="status">Chargement des préférences…</p>
        <p
          v-if="notice"
          class="notice"
          :class="{ failure }"
          :role="failure ? 'alert' : 'status'"
        >
          {{ notice }}
        </p>
        <button
          v-if="!ready && !loading"
          type="button"
          class="secondary-button retry-button"
          @click="load"
        >
          Réessayer le chargement
        </button>
        <form v-if="current.fields.length" @submit.prevent="save">
          <fieldset :disabled="!ready || saving">
            <legend class="sr-only">Réglages {{ current.title }}</legend>
            <div
              v-for="field in current.fields"
              :key="field.key"
              class="setting-row"
              :class="{ 'checkbox-row': field.type === 'checkbox' }"
            >
              <div class="setting-description">
                <label :for="'setting-' + field.key">{{ field.label }}</label>
                <p v-if="field.help" :id="'help-' + field.key">
                  {{ field.help }}
                </p>
                <p v-if="ready && !settings.editable(field.key)">
                  Réglage partagé. Les droits de configuration du serveur sont
                  nécessaires pour le modifier.
                </p>
              </div>
              <input
                v-if="field.type === 'checkbox'"
                :id="'setting-' + field.key"
                v-model="values[field.key]"
                type="checkbox"
                :disabled="!ready || !settings.editable(field.key)"
                :aria-describedby="field.help ? 'help-' + field.key : undefined"
              />
              <select
                v-else-if="field.type === 'select'"
                :id="'setting-' + field.key"
                v-model="values[field.key]"
                :disabled="!ready || !settings.editable(field.key)"
              >
                <option
                  v-for="option in field.options"
                  :key="option.value"
                  :value="option.value"
                >
                  {{ option.label }}
                </option>
              </select>
              <input
                v-else-if="field.type === 'number'"
                :id="'setting-' + field.key"
                v-model.number="values[field.key]"
                type="number"
                :disabled="!ready || !settings.editable(field.key)"
                :min="field.min"
                :max="field.max"
                step="1"
                required
                :aria-describedby="field.help ? 'help-' + field.key : undefined"
              />
              <input
                v-else-if="field.type === 'color'"
                :id="'setting-' + field.key"
                v-model="values[field.key]"
                type="color"
                :disabled="!ready || !settings.editable(field.key)"
                :aria-describedby="field.help ? 'help-' + field.key : undefined"
              />
              <input
                v-else
                :id="'setting-' + field.key"
                v-model="values[field.key]"
                type="text"
                :disabled="!ready || !settings.editable(field.key)"
                maxlength="100"
                :required="field.key === 'instanceName'"
                :aria-describedby="field.help ? 'help-' + field.key : undefined"
              />
            </div>
            <footer class="form-actions">
              <span>{{
                isDirty(current)
                  ? 'Modifications non enregistrées'
                  : 'Aucune modification en attente'
              }}</span>
              <div>
                <button type="button" class="secondary-button" @click="reset">
                  Valeurs par défaut</button
                ><button
                  type="submit"
                  class="save-button"
                  :disabled="!ready || saving || !isDirty(current)"
                >
                  {{ saving ? 'Enregistrement…' : 'Enregistrer' }}
                </button>
              </div>
            </footer>
          </fieldset>
        </form>
        <NasSettings
          v-else-if="active === 'nas' && ready && auth.can('settings.manage')"
        />
        <div v-else-if="active === 'security'" class="info-content">
          <p v-if="presentation.enabled">
            Ce compte est fictif. Aucun mot de passe n’est nécessaire pour la
            présentation.
          </p>
          <AccountSecurity v-else-if="ready" />
          <p>
            Les identifiants SSH sont saisis lors de la connexion au terminal et
            ne sont pas enregistrés dans ces préférences.
          </p>
          <NuxtLink
            v-if="ready && auth.can('terminal.connect')"
            to="/terminal"
            class="inline-link"
            >Ouvrir le terminal SSH →</NuxtLink
          >
          <h3>Réglages du serveur</h3>
          <p>
            Le backend applique les limites de scan et les délais d’inactivité
            définis dans les panneaux Réseau et Terminal.
          </p>
        </div>
        <AdminUsersPanel
          v-else-if="
            active === 'administration' && ready && auth.can('users.manage')
          "
        />
        <dl v-else class="about-list">
          <div>
            <dt>Application</dt>
            <dd>Atlas — supervision d’infrastructure</dd>
          </div>
          <div>
            <dt>Interface</dt>
            <dd>Nuxt · Vue · TypeScript</dd>
          </div>
          <div>
            <dt>API configurée</dt>
            <dd>
              {{
                presentation.enabled
                  ? 'Simulation locale, sans backend'
                  : config.public.apiBase
              }}
            </dd>
          </div>
          <div>
            <dt>Enregistrement</dt>
            <dd>
              {{
                presentation.enabled
                  ? 'Données fictives en mémoire'
                  : 'SQLite sur le serveur · préférences par compte'
              }}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  </div>
</template>

<style scoped>
.settings-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  flex-wrap: wrap;
}
.settings-header h1 {
  margin: 8px 0;
}
.settings-header p,
.panel-header p,
.scope-note,
.setting-description p,
.info-content p,
.about-list dt {
  color: #a6b0bd;
  line-height: 1.65;
}
.eyebrow {
  font-size: 11px;
  letter-spacing: 2px;
}
.local-badge {
  border: 1px solid color-mix(in srgb, var(--atlas-accent) 20%, transparent);
  background: color-mix(in srgb, var(--atlas-accent) 4%, transparent);
  color: var(--atlas-accent);
  border-radius: 20px;
  padding: 8px 14px;
  font-size: 12px;
}
.scope-note {
  border-left: 3px solid
    color-mix(in srgb, var(--atlas-accent) 40%, transparent);
  padding: 12px 18px;
  background: #ffffff04;
  font-size: 14px;
  margin: 24px 0;
}
.settings-layout {
  margin-top: 24px;
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr);
  gap: 24px;
  align-items: start;
}
.settings-nav {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.settings-nav button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  text-align: left;
  padding: 14px 16px;
  border: 1px solid transparent;
  border-radius: 12px;
  background: var(--color-link);
  color: #a6b0bd;
  font: inherit;
  cursor: pointer;
}
.settings-nav button:hover {
  background: var(--color-link-hover);
}
.settings-nav button.selected {
  background: var(--color-link-hover);
  border-color: color-mix(in srgb, var(--atlas-accent) 20%, transparent);
  color: var(--atlas-accent);
}
.dirty-indicator {
  color: #fbbf24;
  margin-left: 8px;
}
.settings-panel {
  margin: 0;
  min-height: 420px;
  min-width: 0;
  padding: 28px;
}
.panel-header h2 {
  margin: 0;
  font-size: 23px;
}
.panel-header p {
  margin: 10px 0 24px;
  font-size: 14px;
}
fieldset {
  border: 0;
  margin: 0;
  padding: 0;
  min-width: 0;
}
.setting-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(140px, 250px);
  gap: 20px;
  align-items: center;
  padding: 20px 0;
  border-bottom: 1px solid #ffffff0d;
}
.setting-description label {
  color: var(--color-text);
  font-size: 14px;
}
.setting-description p {
  font-size: 12px;
  margin: 6px 0 0;
}
input:not([type='checkbox']),
select {
  width: 100%;
  min-width: 0;
  padding: 11px 12px;
  border: 1px solid #ffffff26;
  border-radius: 10px;
  background: var(--color-link);
  color: var(--color-text);
  font: inherit;
  box-sizing: border-box;
}
input[type='color'] {
  height: 46px;
  padding: 4px;
  cursor: pointer;
}
input[type='checkbox'] {
  justify-self: end;
  width: 22px;
  height: 22px;
  accent-color: var(--atlas-accent);
  cursor: pointer;
}
.form-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  margin-top: 28px;
}
.form-actions > span {
  font-size: 12px;
  color: #a6b0bd;
}
.form-actions > div {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}
.form-actions button,
.retry-button {
  padding: 11px 16px;
  border-radius: 10px;
  font: inherit;
  cursor: pointer;
}
.secondary-button {
  border: 1px solid #ffffff26;
  color: var(--color-text);
  background: var(--color-link);
}
.save-button {
  border: 1px solid var(--atlas-accent);
  color: var(--color-text);
  background: var(--color-link);
}
button:disabled,
input:disabled,
select:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
button:focus-visible,
input:focus-visible,
select:focus-visible,
a:focus-visible {
  outline: 2px solid var(--atlas-accent);
  outline-offset: 3px;
}
.notice {
  padding: 12px 16px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--atlas-accent) 6%, transparent);
  color: #86efac;
  line-height: 1.6;
}
.notice.failure {
  color: #ffb4a8;
  background: #ff785510;
}
.info-content h3 {
  margin-top: 28px;
  font-size: 17px;
}
.inline-link {
  color: var(--atlas-accent);
}
.about-list > div {
  padding: 18px 0;
  border-bottom: 1px solid #ffffff0d;
}
.about-list dd {
  margin: 6px 0 0;
  overflow-wrap: anywhere;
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
@media (max-width: 1100px) {
  .settings-layout {
    grid-template-columns: 1fr;
  }
  .settings-nav {
    flex-direction: row;
    overflow-x: auto;
    padding-bottom: 8px;
  }
  .settings-nav button {
    white-space: nowrap;
  }
}
@media (max-width: 600px) {
  .settings-panel {
    padding: 20px;
  }
  .setting-row {
    grid-template-columns: 1fr;
    gap: 12px;
  }
  .checkbox-row {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .form-actions > div,
  .form-actions button {
    width: 100%;
  }
}
</style>
