export const DESKTOP_NATIVE_LOCALES = ["en"] as const

export type DesktopNativeLocale = (typeof DESKTOP_NATIVE_LOCALES)[number]

/** DiskLizard's beta ships English only. Additional locales return English until complete catalogs exist. */
export const DISKLIZARD_RELEASE_LOCALES = ["en"] as const
export type DiskLizardReleaseLocale =
  (typeof DISKLIZARD_RELEASE_LOCALES)[number]
export const DISKLIZARD_RELEASE_LOCALE: DiskLizardReleaseLocale = "en"

export function resolveDiskLizardReleaseLocale(
  _languages: readonly string[] = []
): DiskLizardReleaseLocale {
  return DISKLIZARD_RELEASE_LOCALE
}

export const DESKTOP_NATIVE_LOCALE_TAGS: Record<DesktopNativeLocale, string> = {
  en: "en",
}

export function detectDesktopNativeLocale(
  _languages: readonly string[]
): DesktopNativeLocale {
  return "en"
}

export function desktopNativePluralCategories(locale: DesktopNativeLocale) {
  return new Intl.PluralRules(
    DESKTOP_NATIVE_LOCALE_TAGS[locale]
  ).resolvedOptions().pluralCategories
}

export const DESKTOP_NATIVE_ENGLISH = {
  "desktop.review.detail":
    "Only still-eligible items will be selected. Nothing will move to Trash.",
  "desktop.review.scan": "Scan and review",
  "desktop.review.cancel": "Cancel",
  "desktop.review.ask": "Scan this folder for a DiskLizard review?",
  "desktop.menu.app": "DiskLizard",
  "desktop.menu.file": "File",
  "desktop.menu.edit": "Edit",
  "desktop.menu.view": "View",
  "desktop.menu.window": "Window",
  "desktop.menu.help": "Help",
  "desktop.menu.github": "DiskLizard on GitHub",
  "desktop.menu.checkForUpdates": "Check for Updates...",
  "desktop.menu.reloadWebview": "Reload Webview",
  "desktop.menu.restart": "Restart",
  "desktop.menu.exportLogs": "Export Logs...",
  "desktop.menu.closeWindow": "Close Window",
  "desktop.menu.undo": "Undo",
  "desktop.menu.redo": "Redo",
  "desktop.menu.cut": "Cut",
  "desktop.menu.copy": "Copy",
  "desktop.menu.paste": "Paste",
  "desktop.menu.selectAll": "Select All",
  "desktop.menu.reload": "Reload",
  "disk.common.rescan": "Rescan",
  "desktop.menu.toggleDeveloperTools": "Toggle Developer Tools",
  "desktop.menu.actualSize": "Actual Size",
  "desktop.menu.zoomIn": "Zoom In",
  "desktop.menu.zoomOut": "Zoom Out",
  "desktop.menu.toggleFullScreen": "Toggle Full Screen",
  "desktop.menu.minimize": "Minimize",
  "desktop.menu.maximize": "Maximize",

  "desktop.updater.dialog.checkFailed.message": "Update check failed.",
  "desktop.updater.dialog.checkFailed.title": "Update Error",
  "desktop.updater.dialog.installFailed.message":
    "DiskLizard couldn't start the update installation. Try again, or install it later.",
  "desktop.updater.dialog.installFailed.title": "Couldn't Install Update",
  "desktop.updater.dialog.upToDate.message": "You're up to date.",
  "desktop.updater.dialog.upToDate.title": "No Updates",
  "desktop.updater.dialog.ready.message":
    "Update {{version}} downloaded. Restart now?",
  "desktop.updater.dialog.ready.title": "Update Ready",
  "desktop.updater.dialog.restart": "Restart",
  "desktop.updater.dialog.retry": "Retry",
  "desktop.updater.dialog.later": "Later",

  "desktop.recovery.action.relaunch": "Relaunch",
  "desktop.recovery.action.exportLogs": "Export Logs",
  "desktop.recovery.action.keepWaiting": "Keep Waiting",
  "desktop.recovery.action.quit": "Quit",
  "desktop.recovery.loadFailed": "DiskLizard failed to load",
  "desktop.recovery.terminated": "DiskLizard window terminated unexpectedly",
  "desktop.recovery.unresponsive": "DiskLizard is not responding",
  "desktop.recovery.unresponsive.detail":
    "You can relaunch the app, open the logs, or keep waiting.",
  "desktop.recovery.loadFailed.detail":
    "Window: {{window}}\nURL: {{url}}\nError: {{code}} {{description}}",
  "desktop.recovery.terminated.detail":
    "Window: {{window}}\nReason: {{reason}}\nCode: {{code}}",
  "desktop.recovery.unknown": "<unknown>",

  "desktop.dialog.chooseFolder": "Scan Folder...",
} as const

export type DesktopNativeKey = keyof typeof DESKTOP_NATIVE_ENGLISH
export type DesktopNativeMessages = Record<DesktopNativeKey, string>
export type DesktopNativeBundle = {
  locale: DesktopNativeLocale
  messages: DesktopNativeMessages
}

export const DESKTOP_NATIVE_KEYS = Object.keys(
  DESKTOP_NATIVE_ENGLISH
) as DesktopNativeKey[]
export const DESKTOP_NATIVE_MAX_PAYLOAD_BYTES = 64 * 1024

export function createDesktopNativeBundle(
  locale: DesktopNativeLocale,
  translate: (key: DesktopNativeKey) => string
): DesktopNativeBundle {
  return {
    locale,
    messages: Object.fromEntries(
      DESKTOP_NATIVE_KEYS.map((key) => [key, translate(key)])
    ) as DesktopNativeMessages,
  }
}

export function parseDesktopNativeBundle(
  value: unknown
): DesktopNativeBundle | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return undefined
  try {
    if (
      new TextEncoder().encode(JSON.stringify(value)).byteLength >
      DESKTOP_NATIVE_MAX_PAYLOAD_BYTES
    )
      return undefined
  } catch {
    return undefined
  }
  const bundle = value as { locale?: unknown; messages?: unknown }
  if (!DESKTOP_NATIVE_LOCALES.some((locale) => locale === bundle.locale))
    return undefined
  if (
    !bundle.messages ||
    typeof bundle.messages !== "object" ||
    Array.isArray(bundle.messages)
  )
    return undefined
  const messages = bundle.messages as Record<string, unknown>
  const keys = Object.keys(messages)
  if (keys.length !== DESKTOP_NATIVE_KEYS.length) return undefined
  if (!DESKTOP_NATIVE_KEYS.every((key) => typeof messages[key] === "string"))
    return undefined
  if (!keys.every((key) => key in DESKTOP_NATIVE_ENGLISH)) return undefined
  return bundle as DesktopNativeBundle
}

export function formatDesktopNativeMessage(
  message: string,
  params?: Record<string, string | number>
) {
  if (!params) return message
  return message.replace(/\{\{([^{}]+)\}\}/g, (match, key: string) => {
    const value = params[key]
    return value === undefined ? match : String(value)
  })
}
