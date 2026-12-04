<script setup lang="ts">
import {
  rolePermissions,
  userPermissions,
  userRoles,
} from '~/utils/admin-users'
import type { ManagedUser, UserRole } from '~/utils/admin-users'
const api = useAtlasApi()
const auth = useAtlasAuth()
const presentation = useAtlasPresentation()
const userPassword = ref('')
const users = ref<ManagedUser[]>([])
const ready = ref(false)
const search = ref('')
const notice = ref('')
const failure = ref(false)
const dialog = ref<HTMLDialogElement | null>(null)
const removalDialog = ref<HTMLDialogElement | null>(null)
const removing = ref<ManagedUser | null>(null)
const editorError = ref('')
const editingId = ref<string | null>(null)
const draft = reactive({
  name: '',
  username: '',
  role: 'viewer' as UserRole,
  active: true,
  permissions: rolePermissions('viewer'),
})
const filteredUsers = computed(() => {
  const term = search.value.trim().toLocaleLowerCase('fr-FR')
  return users.value.filter((user) =>
    `${user.name} ${user.username}`.toLocaleLowerCase('fr-FR').includes(term),
  )
})
async function loadUsers() {
  users.value = await api<ManagedUser[]>('/users')
}
onMounted(async () => {
  try {
    await loadUsers()
  } catch {
    failure.value = true
    notice.value = 'Impossible de charger les utilisateurs.'
  } finally {
    ready.value = true
  }
})
function apiError(error: unknown) {
  return (
    (error as { data?: { message?: string } }).data?.message ||
    'Enregistrement impossible.'
  )
}
async function toggleUser(user: ManagedUser) {
  try {
    await api('/users/' + user.id, {
      method: 'PATCH',
      body: {
        name: user.name,
        username: user.username,
        role: user.role,
        permissions: user.permissions,
        active: !user.active,
      },
    })
    await loadUsers()
    failure.value = false
    notice.value = 'État du compte mis à jour.'
  } catch (error) {
    failure.value = true
    notice.value = apiError(error)
  }
}
function openEditor(user?: ManagedUser) {
  editingId.value = user?.id ?? null
  userPassword.value = ''
  editorError.value = ''
  Object.assign(
    draft,
    user
      ? { ...user, permissions: [...user.permissions] }
      : {
          name: '',
          username: '',
          role: 'viewer',
          active: true,
          permissions: rolePermissions('viewer'),
        },
  )
  dialog.value?.showModal()
}
function changeRole() {
  draft.permissions = rolePermissions(draft.role)
}
async function saveUser() {
  editorError.value = ''
  const name = draft.name.trim()
  const username = draft.username.trim().toLowerCase()
  if (!name || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(username)) {
    editorError.value = 'Renseigne un nom et un identifiant valide.'
    return
  }
  if (
    users.value.some(
      (user) =>
        user.id !== editingId.value && user.username.toLowerCase() === username,
    )
  ) {
    editorError.value = 'Cet identifiant est déjà utilisé dans la liste.'
    return
  }
  const body = {
    name,
    username,
    role: draft.role,
    active: draft.active,
    permissions: [...draft.permissions],
    ...(!editingId.value || userPassword.value
      ? { password: userPassword.value }
      : {}),
  }
  try {
    await api(editingId.value ? '/users/' + editingId.value : '/users', {
      method: editingId.value ? 'PATCH' : 'POST',
      body,
    })
    if (editingId.value === auth.user.value?.id) await auth.load()
    await loadUsers()
    failure.value = false
    notice.value = presentation.enabled
      ? 'Profil modifié pour cette présentation.'
      : 'Utilisateur enregistré dans la base de données.'
    userPassword.value = ''
    dialog.value?.close()
  } catch (error) {
    editorError.value = apiError(error)
    userPassword.value = ''
  }
}

function askRemove(user: ManagedUser) {
  removing.value = user
  removalDialog.value?.showModal()
}
async function removeUser() {
  if (!removing.value) return
  try {
    await api('/users/' + removing.value.id, { method: 'DELETE' })
    await loadUsers()
    failure.value = false
    notice.value = 'Utilisateur supprimé.'
    removalDialog.value?.close()
  } catch (error) {
    failure.value = true
    notice.value = apiError(error)
  }
}
function roleLabel(role: UserRole) {
  return userRoles.find((item) => item.value === role)?.label
}
</script>

<template>
  <div class="admin-users">
    <p v-if="presentation.enabled" class="admin-scope">
      Ces profils sont fictifs. Tu peux modifier leurs droits pour explorer
      l’interface ; les changements restent dans la démonstration.
    </p>
    <p v-else class="admin-scope">
      Les comptes et leurs droits sont enregistrés dans SQLite et vérifiés par
      le backend. Les modifications de droits ou de mot de passe révoquent les
      sessions de l’utilisateur concerné.
    </p>
    <div class="users-toolbar">
      <label class="search-label" for="user-search"
        >Rechercher un utilisateur<input
          id="user-search"
          v-model="search"
          type="search"
          placeholder="Nom ou identifiant" /></label
      ><button
        class="primary"
        type="button"
        :disabled="!ready"
        @click="openEditor()"
      >
        Ajouter un utilisateur
      </button>
    </div>
    <p
      v-if="notice"
      class="notice"
      :class="{ failure }"
      :role="failure ? 'alert' : 'status'"
    >
      {{ notice }}
    </p>
    <p v-if="!ready" role="status">Chargement des utilisateurs…</p>
    <p v-else-if="!users.length" class="empty">
      Aucun utilisateur dans la liste.
    </p>
    <p v-else-if="!filteredUsers.length" class="empty">
      Aucun utilisateur ne correspond à la recherche.
    </p>
    <div
      v-else
      class="table-scroll"
      tabindex="0"
      role="region"
      aria-label="Liste des utilisateurs"
    >
      <table>
        <caption class="sr-only">
          Comptes utilisateurs
        </caption>
        <thead>
          <tr>
            <th scope="col">Utilisateur</th>
            <th scope="col">Rôle</th>
            <th scope="col">État</th>
            <th scope="col">Droits</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="user in filteredUsers" :key="user.id">
            <td>
              <strong>{{ user.name }}</strong
              ><span class="user-username">{{ user.username }}</span>
            </td>
            <td>{{ roleLabel(user.role) }}</td>
            <td>
              <span :class="user.active ? 'active-state' : 'inactive-state'">{{
                user.active ? 'Actif' : 'Désactivé'
              }}</span>
            </td>
            <td>
              {{ user.permissions.length }} / {{ userPermissions.length }}
            </td>
            <td>
              <div class="row-actions">
                <button
                  type="button"
                  :aria-label="`Modifier ${user.name}`"
                  @click="openEditor(user)"
                >
                  Modifier</button
                ><button
                  type="button"
                  :aria-label="`${user.active ? 'Désactiver' : 'Activer'} ${user.name}`"
                  @click="toggleUser(user)"
                >
                  {{ user.active ? 'Désactiver' : 'Activer' }}</button
                ><button
                  type="button"
                  class="danger"
                  :aria-label="`Supprimer ${user.name}`"
                  @click="askRemove(user)"
                >
                  Supprimer
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <dialog
      ref="dialog"
      @close="userPassword = ''"
      class="user-dialog"
      aria-labelledby="user-editor-title"
    >
      <form @submit.prevent="saveUser">
        <header class="dialog-header">
          <h3 id="user-editor-title">
            {{
              editingId ? 'Modifier l’utilisateur' : 'Ajouter un utilisateur'
            }}
          </h3>
          <button
            type="button"
            aria-label="Fermer le formulaire utilisateur"
            @click="dialog?.close()"
          >
            ×
          </button>
        </header>
        <p class="draft-note">
          Les droits sont appliqués par le serveur après enregistrement.
        </p>
        <label for="user-name">Nom de l’utilisateur</label
        ><input
          id="user-name"
          v-model="draft.name"
          maxlength="100"
          required
          autofocus
        />
        <label for="user-username">Identifiant</label
        ><input
          id="user-username"
          v-model="draft.username"
          type="text"
          maxlength="64"
          required
        />
        <label for="user-account-password">{{
          editingId
            ? 'Nouveau mot de passe (facultatif)'
            : 'Mot de passe initial'
        }}</label>
        <input
          id="user-account-password"
          v-model="userPassword"
          type="password"
          minlength="12"
          maxlength="1024"
          :required="!editingId"
          autocomplete="new-password"
        />
        <label for="user-role">Rôle</label
        ><select id="user-role" v-model="draft.role" @change="changeRole">
          <option
            v-for="role in userRoles"
            :key="role.value"
            :value="role.value"
          >
            {{ role.label }}
          </option>
        </select>
        <label class="check-label"
          ><input v-model="draft.active" type="checkbox" />Compte actif</label
        >
        <fieldset>
          <legend>Droits de l’utilisateur</legend>
          <label
            v-for="permission in userPermissions"
            :key="permission.id"
            class="check-label"
            ><input
              v-model="draft.permissions"
              type="checkbox"
              :value="permission.id"
              @change="draft.role = 'custom'"
            />{{ permission.label }}</label
          >
        </fieldset>
        <p v-if="editorError" class="editor-error" role="alert">
          {{ editorError }}
        </p>
        <footer class="dialog-actions">
          <button type="button" @click="dialog?.close()">Annuler</button
          ><button type="submit" class="primary">Enregistrer le profil</button>
        </footer>
      </form>
    </dialog>
    <dialog
      ref="removalDialog"
      class="user-dialog"
      aria-labelledby="remove-user-title"
      @close="removing = null"
    >
      <h3 id="remove-user-title">Supprimer l’utilisateur ?</h3>
      <p>
        Le compte de {{ removing?.name }} et ses sessions seront supprimés de la
        base de données.
      </p>
      <p v-if="failure" class="editor-error" role="alert">{{ notice }}</p>
      <div class="dialog-actions">
        <button type="button" @click="removalDialog?.close()">Annuler</button
        ><button type="button" class="danger" @click="removeUser">
          Confirmer la suppression
        </button>
      </div>
    </dialog>
  </div>
</template>

<style scoped>
.admin-scope,
.draft-note,
.empty {
  color: #a6b0bd;
  line-height: 1.7;
  font-size: 13px;
}
.admin-scope {
  border-left: 3px solid #fbbf2455;
  padding: 10px 14px;
  background: #fbbf2407;
}
.users-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  justify-content: space-between;
  gap: 16px;
  margin: 24px 0;
}
.search-label {
  display: grid;
  gap: 8px;
  flex: 1 1 220px;
  max-width: 380px;
  font-size: 13px;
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
button {
  padding: 10px 12px;
  border: 1px solid #ffffff26;
  border-radius: 9px;
  color: var(--color-text);
  background: var(--color-link);
  font: inherit;
  cursor: pointer;
}
button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
button.primary {
  color: var(--color-text);
  border-color: var(--atlas-accent, #00ff78);
  background: var(--color-link);
}
button.danger {
  color: #ffb4a8;
  border-color: #ff785540;
}
button:focus-visible,
input:focus-visible,
select:focus-visible,
.table-scroll:focus-visible {
  outline: 2px solid var(--atlas-accent, #00ff78);
  outline-offset: 3px;
}
.table-scroll {
  overflow-x: auto;
  max-width: 100%;
}
table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
  font-size: 13px;
}
th,
td {
  padding: 16px 10px;
  border-bottom: 1px solid #ffffff10;
}
th {
  color: #a6b0bd;
}
.user-username {
  display: block;
  color: #a6b0bd;
  font-size: 12px;
  margin-top: 6px;
}
.row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 150px;
}
.active-state {
  color: #86efac;
}
.inactive-state {
  color: #fbbf24;
}
.notice {
  padding: 12px;
  color: #86efac;
  background: color-mix(in srgb, var(--atlas-accent, #00ff78) 6%, transparent);
  border-radius: 10px;
}
.failure,
.editor-error {
  color: #ffb4a8;
}
.user-dialog {
  width: min(580px, calc(100vw - 32px));
  max-height: calc(100dvh - 32px);
  padding: 24px;
  border: 1px solid #ffffff26;
  border-radius: 18px;
  background: var(--color-panel);
  color: var(--color-text);
  box-sizing: border-box;
  overflow-y: auto;
}
.user-dialog::backdrop {
  background: #000b;
}
.user-dialog form {
  display: grid;
  gap: 12px;
}
.dialog-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.dialog-header h3 {
  margin: 0;
}
.dialog-header button {
  border: 0;
  font-size: 24px;
}
.dialog-actions {
  display: flex;
  justify-content: end;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 16px;
}
fieldset {
  border: 1px solid #ffffff20;
  border-radius: 12px;
  padding: 14px;
  margin: 10px 0 0;
  min-width: 0;
}
.check-label {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 0;
  font-size: 14px;
}
input[type='checkbox'] {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  accent-color: var(--atlas-accent, #00ff78);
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
  .user-dialog {
    padding: 18px;
  }
  .users-toolbar > button {
    width: 100%;
  }
}
</style>
