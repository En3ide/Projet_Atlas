import { defaultSettings, readSettings } from '~/utils/settings'
import type { SettingsValues } from '~/utils/settings'
export function useAtlasSettings() {
  const presentation = useAtlasPresentation()
  const values = useState<SettingsValues>('atlas-settings', () =>
    presentation.enabled
      ? { ...presentation.initialSettings }
      : defaultSettings(),
  )
  const api = useAtlasApi()
  const { user, can } = useAtlasAuth()
  const owner = useState<string>('atlas-settings-owner', () => '')
  const globalKeys = useState<string[]>('atlas-global-settings', () => [
    'instanceName',
    'scanTimeout',
    'idleMinutes',
  ])
  async function load() {
    if (!user.value) return
    if (owner.value !== user.value.id) values.value = defaultSettings()
    const response = await api<{
      values: SettingsValues
      globalKeys: string[]
    }>('/settings')
    values.value = readSettings(response.values)
    globalKeys.value = response.globalKeys
    owner.value = user.value.id
  }
  async function save(patch: SettingsValues) {
    const response = await api<{ values: SettingsValues }>('/settings', {
      method: 'PATCH',
      body: patch,
    })
    values.value = readSettings(response.values)
    return values.value
  }
  const editable = (key: string) =>
    !globalKeys.value.includes(key) || can('settings.manage')
  function formatDate(value: string | Date) {
    const date = new Date(value)
    if (values.value.dateFormat === 'iso')
      return new Intl.DateTimeFormat('sv-SE', {
        timeZone: String(values.value.timezone),
        dateStyle: 'short',
        timeStyle: 'medium',
      }).format(date)
    return date.toLocaleString('fr-FR', {
      timeZone: String(values.value.timezone),
    })
  }
  return { values, globalKeys, editable, load, save, formatDate }
}
