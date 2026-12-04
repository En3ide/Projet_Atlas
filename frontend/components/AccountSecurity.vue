<script setup lang="ts">
const api = useAtlasApi()
const auth = useAtlasAuth()
const current = ref('')
const password = ref('')
const confirm = ref('')
const message = ref('')
const failed = ref(false)
const busy = ref(false)
async function changePassword() {
  if (busy.value) return
  message.value = ''
  failed.value = false
  if (password.value !== confirm.value) {
    failed.value = true
    message.value = 'Les mots de passe ne correspondent pas.'
    return
  }
  busy.value = true
  try {
    await api('/auth/password', {
      method: 'POST',
      body: { currentPassword: current.value, password: password.value },
    })
    message.value = 'Mot de passe modifié. Les autres sessions ont été fermées.'
  } catch (reason) {
    failed.value = true
    message.value =
      (reason as { data?: { message?: string } }).data?.message ||
      'Modification impossible.'
  } finally {
    busy.value = false
    current.value = ''
    password.value = ''
    confirm.value = ''
  }
}
</script>
<template>
  <div>
    <h3>{{ auth.user.value?.name }}</h3>
    <p>{{ auth.user.value?.username }}</p>
    <form class="password-form" @submit.prevent="changePassword">
      <h3>Modifier le mot de passe Atlas</h3>
      <label for="current-password">Mot de passe actuel</label
      ><input
        id="current-password"
        v-model="current"
        type="password"
        required
        autocomplete="current-password"
      /><label for="new-password"
        >Nouveau mot de passe (12 caractères minimum)</label
      ><input
        id="new-password"
        v-model="password"
        type="password"
        required
        minlength="12"
        maxlength="1024"
        autocomplete="new-password"
      /><label for="confirm-password">Confirmer le nouveau mot de passe</label
      ><input
        id="confirm-password"
        v-model="confirm"
        type="password"
        required
        minlength="12"
        maxlength="1024"
        autocomplete="new-password"
      />
      <p v-if="message" :role="failed ? 'alert' : 'status'">{{ message }}</p>
      <button :disabled="busy" type="submit">Modifier mon mot de passe</button>
    </form>
  </div>
</template>
<style scoped>
.password-form {
  display: grid;
  gap: 12px;
  max-width: 440px;
}
input {
  padding: 12px;
  background: var(--color-link);
  color: var(--color-text);
  border: 1px solid #94a3b8;
  border-radius: 10px;
  font: inherit;
}
button {
  padding: 12px;
  border: 0;
  border-radius: 10px;
  background: var(--color-link);
  color: var(--color-text);
  font: inherit;
  cursor: pointer;
}
[role='alert'] {
  color: #ffb4a8;
}
</style>
