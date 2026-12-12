// Only send display metadata. URLs, paths and query strings stay in Chrome.
function describe(tab, groups) {
  if (tab.incognito || !Number.isInteger(tab.id) || tab.id < 0) return null
  let domain = ""
  try { domain = new URL(tab.url).hostname } catch {}
  return {
    id: tab.id, windowId: tab.windowId, active: tab.active,
    title: (tab.title || domain || "New Tab").slice(0, 1024),
    domain, group: (groups.get(tab.groupId) || "").slice(0, 128),
    lastAccessed: tab.lastAccessed || 0
  }
}

async function activate(api, id) {
  const tab = await api.tabs.get(id)
  if (tab.incognito) throw new Error("Private tab")
  if (tab.groupId >= 0) {
    const group = await api.tabGroups.get(tab.groupId)
    if (group.collapsed) await api.tabGroups.update(group.id, { collapsed: false })
  }
  const selected = await api.tabs.update(id, { active: true })
  await api.windows.update(selected.windowId, { focused: true })
}

function start(api) {
  let port, timer, revision = 0
  async function publish() {
    const current = port, version = ++revision
    if (!current) return
    try {
      const [tabs, groups] = await Promise.all([
        api.tabs.query({ windowType: "normal" }), api.tabGroups.query({})
      ])
      if (version !== revision || port !== current) return
      const names = new Map(groups.map(g => [g.id, g.title]))
      current.postMessage({ tabs: tabs.map(t => describe(t, names)).filter(Boolean) })
    } catch { schedule() }
  }
  function schedule() {
    if (!port || timer) return
    timer = setTimeout(() => { timer = null; publish() }, 100)
  }
  function connect() {
    if (port) return
    port = api.runtime.connectNative("dev.omacast.tabs")
    port.onDisconnect.addListener(() => {
      void api.runtime.lastError
      port = null
      api.alarms.create("reconnect", { delayInMinutes: 0.5 })
    })
    port.onMessage.addListener(async message => {
      const current = port
      if (Number.isInteger(message.activate)) {
        try {
          await activate(api, message.activate)
          if (current === port) current.postMessage({ activated: message.activate })
        } catch {
          if (current === port) current.postMessage({ failed: message.activate })
        }
      }
      publish()
    })
    publish()
  }
  for (const event of [api.tabs.onCreated, api.tabs.onRemoved, api.tabs.onActivated,
    api.tabs.onAttached, api.tabs.onDetached, api.tabs.onReplaced, api.tabGroups.onUpdated,
    api.tabGroups.onCreated, api.tabGroups.onRemoved, api.windows.onFocusChanged]) event.addListener(schedule)
  api.tabs.onUpdated.addListener((id, change) => {
    if (["title", "url", "groupId", "status"].some(key => key in change)) schedule()
  })
  api.runtime.onStartup.addListener(connect)
  api.runtime.onInstalled.addListener(connect)
  api.alarms.onAlarm.addListener(a => { if (a.name === "reconnect") connect() })
  connect()
}

if (typeof module !== "undefined") module.exports = { describe, activate, start }
else start(chrome)
