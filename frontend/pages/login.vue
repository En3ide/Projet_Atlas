<script setup lang="ts">
const api = useAtlasApi()
const presentation = useAtlasPresentation()
const auth = useAtlasAuth()
const settings = useAtlasSettings()
const router = useRouter()
const setup = ref(false)
const checked = ref(false)
const name = ref('')
const username = ref('')
const password = ref('')
const token = ref('')
const busy = ref(false)
const error = ref('')
onMounted(async () => {
  try {
    const result = await api<{ setupRequired: boolean }>('/auth/status')
    setup.value = result.setupRequired
    checked.value = true
  } catch {
    error.value = 'Impossible de joindre le backend Atlas.'
  }
})
async function submit() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    auth.user.value = await api('/auth/' + (setup.value ? 'setup' : 'login'), {
      method: 'POST',
      body: {
        name: name.value,
        username: username.value,
        password: password.value,
        ...(setup.value ? { token: token.value } : {}),
      },
    })
    password.value = ''
    token.value = ''
    await settings.load()
    await router.push('/')
  } catch (reason) {
    error.value =
      (reason as { data?: { message?: string } }).data?.message ||
      'Connexion impossible.'
  } finally {
    password.value = ''
    busy.value = false
  }
}
</script>
<template>
  <div class="login-page">
    <section class="pannel login-panel">
      <h1>{{ setup ? 'Configurer Atlas' : 'Connexion à Atlas' }}</h1>
      <p>
        {{
          setup
            ? 'Crée le premier compte administrateur de cette instance.'
            : 'Connecte-toi avec ton compte Atlas.'
        }}
      </p>
      <button
        v-if="presentation.enabled"
        type="button"
        :disabled="busy"
        @click="submit"
      >
        Ouvrir la démonstration
      </button>
      <form v-else @submit.prevent="submit">
        <template v-if="setup"
          ><label for="setup-name">Nom</label
          ><input
            id="setup-name"
            v-model="name"
            maxlength="100"
            required
            autocomplete="name"
          /><label for="setup-token">Clé d’initialisation</label
          ><input
            id="setup-token"
            v-model="token"
            type="password"
            required
            autocomplete="off"
          /><small
            >La clé se trouve dans le fichier data/initial-admin-token du
            backend.</small
          ></template
        ><label for="atlas-username">Identifiant</label
        ><input
          id="atlas-username"
          v-model="username"
          type="text"
          maxlength="64"
          required
          autocomplete="username"
        /><label for="atlas-password">Mot de passe Atlas</label
        ><input
          id="atlas-password"
          v-model="password"
          type="password"
          :minlength="setup ? 12 : undefined"
          maxlength="1024"
          required
          :autocomplete="setup ? 'new-password' : 'current-password'"
        />
        <p v-if="error" role="alert">{{ error }}</p>
        <button :disabled="busy || !checked" type="submit">
          {{
            busy
              ? 'Connexion…'
              : setup
                ? 'Créer mon compte administrateur'
                : 'Se connecter'
          }}
        </button>
      </form>
    </section>
  </div>
</template>
<style scoped>
.login-page {
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
}
.login-panel {
  width: min(100%, 480px);
  margin: 0;
}
form {
  display: grid;
  gap: 12px;
  margin-top: 24px;
}
input {
  padding: 12px;
  border: 1px solid #ffffff30;
  border-radius: 10px;
  background: #111827;
  color: white;
  font: inherit;
  min-width: 0;
}
button {
  padding: 14px;
  background: var(--atlas-accent, var(--atlas-accent, #00ff78));
  color: #07140c;
  border: 0;
  border-radius: 10px;
  cursor: pointer;
  font: inherit;
}
button:disabled {
  opacity: 0.5;
  cursor: wait;
}
small,
p {
  line-height: 1.6;
}
[role='alert'] {
  color: #ffb4a8;
}
</style>
