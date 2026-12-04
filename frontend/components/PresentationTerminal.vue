<script setup lang="ts">
const preferences = useAtlasSettings().values
const command = ref('')
const lines = ref([
  'Terminal de présentation — aucune connexion SSH.',
  'Commandes disponibles : help, ls, pwd, whoami, uptime, clear.',
])
const outputs: Record<string, string> = {
  help: 'help · ls · pwd · whoami · uptime · clear',
  ls: 'Documents/  Sauvegardes/  atlas-demo.txt',
  pwd: '/home/demo',
  whoami: 'demo',
  uptime: '12 jours, 8 heures — charge simulée : 0.42, 0.37, 0.31',
}
function submit() {
  const value = command.value.trim()
  if (!value) return
  if (value === 'clear') lines.value = []
  else
    lines.value = [
      ...lines.value,
      'demo@atlas-demo:~$ ' + value,
      outputs[value] ??
        'Commande non simulée. Tape help pour voir les commandes disponibles.',
    ].slice(-150)
  command.value = ''
}
</script>
<template>
  <section
    class="demo-terminal"
    :style="{ fontSize: Number(preferences.terminalFontSize) + 'px' }"
    aria-label="Terminal simulé"
  >
    <h1>Terminal de présentation</h1>
    <pre role="log" aria-live="polite">{{ lines.join('\n') }}</pre>
    <form @submit.prevent="submit">
      <label for="demo-command">demo@atlas-demo:~$</label
      ><input
        id="demo-command"
        v-model="command"
        type="text"
        autocomplete="off"
        spellcheck="false"
        maxlength="200"
        aria-label="Commande simulée"
      /><button type="submit">Exécuter</button>
    </form>
  </section>
</template>
<style scoped>
.demo-terminal {
  padding: 24px;
  color: #cce4d5;
  font-family: monospace;
}
h1 {
  font-size: 20px;
  margin: 0 0 24px;
}
pre {
  min-height: 340px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  line-height: 1.7;
  font: inherit;
}
form {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}
input {
  flex: 1;
  width: 100%;
  min-width: 100px;
  color: inherit;
  background: var(--color-link);
  padding: 10px;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  font: inherit;
}
button {
  padding: 10px;
  font: inherit;
  background: var(--color-link);
  color: inherit;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  cursor: pointer;
}
input:focus-visible,
button:focus-visible {
  outline: 2px solid var(--atlas-accent);
  outline-offset: 3px;
}
</style>
