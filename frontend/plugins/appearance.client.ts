import { fontStacks } from '~/utils/settings'
export default defineNuxtPlugin(() => {
  const { values } = useAtlasSettings()
  const media = matchMedia('(prefers-color-scheme: dark)')
  function apply() {
    const root = document.documentElement
    const theme =
      values.value.theme === 'system'
        ? media.matches
          ? 'dark'
          : 'light'
        : String(values.value.theme)
    root.dataset.atlasTheme = theme
    root.dataset.atlasCompact = String(values.value.compact)
    root.style.setProperty('--atlas-accent', String(values.value.accent))
    const hex = String(values.value.accent).slice(1)
    const channels = [0, 2, 4]
      .map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255)
      .map((value) =>
        value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
      )
    const luminance =
      channels[0]! * 0.2126 + channels[1]! * 0.7152 + channels[2]! * 0.0722
    root.style.setProperty(
      '--atlas-on-accent',
      luminance > 0.179 ? '#000000' : '#ffffff',
    )
    root.style.setProperty(
      '--atlas-title-font',
      fontStacks[String(values.value.titleFont)] || fontStacks.system!,
    )
    root.style.setProperty(
      '--atlas-body-font',
      fontStacks[String(values.value.bodyFont)] || fontStacks.system!,
    )
  }
  watch(values, apply, { deep: true, immediate: true })
  media.addEventListener('change', apply)
  return {}
})
