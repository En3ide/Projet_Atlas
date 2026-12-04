<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Terminal } from '@xterm/xterm'
import type { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'

const config = useRuntimeConfig()
const preferences = useAtlasSettings().values
const terminalRef = ref<HTMLDivElement | null>(null)
const username = ref('')
const password = ref('')
const terminalReady = ref(false)
const connectionState = ref<
  'idle' | 'connecting' | 'connected' | 'disconnected'
>('idle')
const errorMessage = ref('')

let term: Terminal | null = null
let fitAddon: FitAddon | null = null
let socket: WebSocket | null = null
let resizeObserver: ResizeObserver | null = null
let connectionTimer: ReturnType<typeof setTimeout> | null = null
let pendingCredentials: { username: string; password: string } | null = null
let disposed = false

useHead({
  link: [
    {
      rel: 'stylesheet',
      href: 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;700&display=swap',
    },
  ],
})

const isBusy = computed(
  () =>
    connectionState.value === 'connecting' ||
    connectionState.value === 'connected',
)
const statusMessage = computed(() => {
  if (!terminalReady.value) return 'Initialisation du terminal…'
  if (connectionState.value === 'connecting') return 'Connexion SSH en cours…'
  if (connectionState.value === 'connected') return 'Session SSH connectée'
  if (connectionState.value === 'disconnected') return 'Session SSH fermée'
  return 'Connecte-vous avec le compte SSH du serveur qui exécute Atlas'
})

onMounted(async () => {
  try {
    //on charge le terminal uniquement dans le navigateur
    const [{ Terminal: Xterm }, { FitAddon: XtermFit }] = await Promise.all([
      import('@xterm/xterm'),
      import('@xterm/addon-fit'),
    ])
    if (disposed || !terminalRef.value) return

    term = new Xterm({
      cursorBlink: Boolean(preferences.value.terminalCursor),
      disableStdin: true,
      fontSize: Number(preferences.value.terminalFontSize),
      fontFamily: '"JetBrains Mono", monospace',
      theme: {
        background: '#0a0a0a',
        foreground: '#ffffff',
        cursor: '#00ff9c',
        black: '#000000',
        red: '#ff5f56',
        green: '#27c93f',
        yellow: '#ffbd2e',
        blue: '#4da3ff',
        magenta: '#c678dd',
        cyan: '#00ffff',
        white: '#ffffff',
      },
    })
    fitAddon = new XtermFit()
    term.loadAddon(fitAddon)
    term.open(terminalRef.value)
    resizeTerminal()

    //on laisse le serveur gérer les commandes et leur affichage
    term.onData((data) => {
      if (connectionState.value !== 'connected') return
      for (let offset = 0; offset < data.length;) {
        let end = Math.min(offset + 2048, data.length)
        if (end < data.length && /[\uD800-\uDBFF]/.test(data[end - 1] ?? ''))
          end--
        if (!sendMessage({ type: 'input', data: data.slice(offset, end) }))
          return
        offset = end
      }
    })
    term.onResize(({ cols, rows }) => {
      if (connectionState.value === 'connected') {
        sendMessage({ type: 'resize', ...terminalDimensions(cols, rows) })
      }
    })
    resizeObserver = new ResizeObserver(resizeTerminal)
    resizeObserver.observe(terminalRef.value)
    terminalReady.value = true
    void document.fonts.ready.then(() => {
      if (!disposed) resizeTerminal()
    })
  } catch {
    errorMessage.value = 'Impossible de charger le terminal.'
  }
})

function terminalDimensions(cols = term?.cols ?? 80, rows = term?.rows ?? 24) {
  return {
    cols: Math.max(2, Math.min(500, cols)),
    rows: Math.max(2, Math.min(200, rows)),
  }
}

function resizeTerminal() {
  if (
    disposed ||
    !terminalRef.value?.clientWidth ||
    !terminalRef.value.clientHeight
  )
    return
  fitAddon?.fit()
}

/**
 * Cette fonction ouvre la connexion WebSocket et transmet les identifiants SSH
 */
function connect() {
  if (!term || !terminalReady.value || isBusy.value) return
  errorMessage.value = ''
  if (!username.value.trim() || !password.value) {
    errorMessage.value =
      'Renseigne ton nom utilisateur et ton mot de passe SSH.'
    return
  }

  try {
    const url = new URL(config.public.wsBase, window.location.href)
    if (url.protocol === 'https:') url.protocol = 'wss:'
    if (url.protocol === 'http:') url.protocol = 'ws:'
    if (!['ws:', 'wss:'].includes(url.protocol))
      throw new Error('Invalid WebSocket URL')
    const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(
      url.hostname,
    )
    if (
      url.protocol !== 'wss:' &&
      (window.location.protocol === 'https:' || !isLoopback)
    ) {
      errorMessage.value =
        'Configure une connexion sécurisée au terminal avec wss://.'
      return
    }
    url.pathname = '/api/terminal'
    url.search = ''
    url.hash = ''

    connectionState.value = 'connecting'
    pendingCredentials = {
      username: username.value.trim(),
      password: password.value,
    }
    term.reset()
    term.options.disableStdin = true
    const currentSocket = new WebSocket(url)
    socket = currentSocket

    connectionTimer = setTimeout(() => {
      if (socket !== currentSocket) return
      errorMessage.value = 'La connexion SSH a dépassé le délai autorisé.'
      disconnect()
    }, 20_000)

    currentSocket.onopen = () => {
      if (socket !== currentSocket || !pendingCredentials) return
      const credentials = pendingCredentials
      pendingCredentials = null
      sendMessage({ type: 'connect', ...credentials, ...terminalDimensions() })
      password.value = ''
      credentials.password = ''
      currentSocket.onopen = null
    }
    currentSocket.onmessage = (event) => {
      if (socket !== currentSocket || disposed) return
      try {
        const message: unknown = JSON.parse(event.data)
        if (!message || typeof message !== 'object' || !('type' in message))
          throw new Error('Invalid message')
        if (
          message.type === 'data' &&
          'data' in message &&
          typeof message.data === 'string'
        ) {
          term?.write(message.data)
        } else if (message.type === 'status' && 'status' in message) {
          if (message.status === 'connected') {
            clearConnectionTimer()
            connectionState.value = 'connected'
            if (term) {
              term.options.disableStdin = false
              resizeTerminal()
              sendMessage({ type: 'resize', ...terminalDimensions() })
              term.focus()
            }
          } else if (message.status === 'disconnected') {
            disconnect()
          }
        } else if (
          message.type === 'error' &&
          'message' in message &&
          typeof message.message === 'string'
        ) {
          errorMessage.value = message.message
          disconnect()
        } else {
          throw new Error('Invalid message')
        }
      } catch {
        errorMessage.value =
          'Le serveur a renvoyé une réponse terminal invalide.'
        disconnect()
      }
    }
    currentSocket.onerror = () => {
      if (socket !== currentSocket) return
      errorMessage.value = 'Impossible de joindre le terminal du serveur.'
      disconnect()
    }
    currentSocket.onclose = () => {
      if (socket !== currentSocket) return
      if (isBusy.value && !errorMessage.value) {
        errorMessage.value = 'La connexion SSH a été interrompue.'
      }
      disconnect()
    }
  } catch {
    errorMessage.value = 'Impossible d’ouvrir la connexion au terminal.'
    disconnect()
  }
}

function sendMessage(message: object) {
  if (!socket || socket.readyState !== WebSocket.OPEN) return false
  if (socket.bufferedAmount > 256 * 1024) {
    errorMessage.value =
      'La connexion ne suit plus le rythme des données. Reconnecte-toi.'
    disconnect()
    return false
  }
  try {
    socket.send(JSON.stringify(message))
    return true
  } catch {
    errorMessage.value = 'La connexion au terminal a été interrompue.'
    disconnect()
    return false
  }
}

function clearConnectionTimer() {
  if (connectionTimer) clearTimeout(connectionTimer)
  connectionTimer = null
}

//on ferme aussi la session SSH quand on quitte la page
function disconnect() {
  clearConnectionTimer()
  password.value = ''
  pendingCredentials = null
  const currentSocket = socket
  socket = null
  if (currentSocket) {
    currentSocket.onopen = null
    currentSocket.onmessage = null
    currentSocket.onerror = null
    currentSocket.onclose = null
    currentSocket.close()
  }
  connectionState.value = 'disconnected'
  if (term) term.options.disableStdin = true
}

onBeforeUnmount(() => {
  disposed = true
  disconnect()
  resizeObserver?.disconnect()
  term?.dispose()
  term = null
  fitAddon = null
})
</script>

<template>
  <section class="terminal-session" aria-label="Terminal SSH du serveur">
    <div class="terminal-toolbar">
      <p role="status">{{ statusMessage }}</p>
      <button v-if="isBusy" type="button" @click="disconnect">
        Déconnexion
      </button>
    </div>

    <form
      v-if="connectionState !== 'connected'"
      class="ssh-login"
      @submit.prevent="connect"
    >
      <label for="ssh-username">Utilisateur SSH</label>
      <input
        id="ssh-username"
        v-model="username"
        name="username"
        autocomplete="username"
        maxlength="128"
        :disabled="isBusy"
        required
      />
      <label for="ssh-password">Mot de passe SSH</label>
      <input
        id="ssh-password"
        v-model="password"
        name="password"
        type="password"
        autocomplete="off"
        maxlength="1024"
        :disabled="isBusy"
        required
      />
      <button type="submit" :disabled="!terminalReady || isBusy">
        {{ connectionState === 'disconnected' ? 'Reconnecter' : 'Connecter' }}
      </button>
    </form>

    <p v-if="errorMessage" class="terminal-error" role="alert">
      {{ errorMessage }}
    </p>
    <div ref="terminalRef" class="ssh-terminal"></div>
  </section>
</template>

<style scoped>
.terminal-session {
  padding: 12px;
}

.terminal-toolbar,
.ssh-login {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}

.terminal-toolbar {
  justify-content: space-between;
  margin-bottom: 12px;
}

.ssh-login {
  margin-bottom: 16px;
}

.ssh-login input,
.terminal-session button {
  border: 1px solid
    color-mix(in srgb, var(--atlas-accent, #00ff78) 25%, transparent);
  border-radius: 8px;
  padding: 8px 12px;
  background-color: var(--color-link);
  color: var(--color-text);
  font: inherit;
}

.terminal-session button {
  cursor: pointer;
}

.ssh-login input:focus-visible,
.terminal-session button:focus-visible {
  outline: 2px solid #00ff9c;
  outline-offset: 3px;
}

.terminal-session button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.terminal-error {
  margin-bottom: 12px;
  color: #ff7b72;
}

.ssh-terminal {
  font-family: 'Franklin Gothic Medium', 'Arial Narrow', Arial, sans-serif;
  width: 100%;
  max-width: 100%;
  height: 65vh;
  min-height: 350px;
  background-color: #0a0a0a;
  border-radius: 18px;
  overflow: hidden;
  padding: 12px;
  box-sizing: border-box;
}
</style>
