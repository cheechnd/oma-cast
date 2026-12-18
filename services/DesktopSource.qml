import QtQuick
import Quickshell.Io
import Quickshell.Hyprland
import "../core/DesktopSearch.js" as DesktopSearch
import "../core/RootSearch.js" as RootSearch

Item {
  id: source
  required property var apps
  required property string socketPath
  required property bool ready
  property var sessions: ({})
  property int serial: 0
  property var tabs: []
  property bool connected: false
  property var pendingTab: null
  signal focusRequested(string address, bool minimized)
  signal tabFailed()
  signal tabActivated(string id, string query)

  function updateTabs() {
    source.connected = Object.keys(source.sessions).length > 0
    var rows = []
    for (var id in source.sessions) rows = rows.concat(source.sessions[id].rows)
    source.tabs = rows.sort(function(a, b) { return b.recency - a.recency })
    source.refreshed()
  }

  function activate(tab, query) {
    var peer = source.sessions[tab.session]
    if (!peer || !peer.connected) throw new Error("Chrome disconnected")
    var current = peer.rows.find(function(t) { return t.windowId === tab.windowId && t.active })
    source.pendingTab = { id: tab.id, query: query, window: current && DesktopSearch.browserWindow(source.windows, current.title) }
    timeout.restart()
    peer.write(JSON.stringify({ activate: tab.tabId }) + "\n")
    peer.flush()
  }

  function finish(id, ok) {
    if (!source.pendingTab || source.pendingTab.id !== id) return
    timeout.stop()
    var pending = source.pendingTab
    source.pendingTab = null
    if (!ok) source.tabFailed()
    else {
      source.tabActivated(id, pending.query)
      if (pending.window) source.focusRequested(pending.window.address, pending.window.minimized)
    }
  }

  Timer {
    id: timeout
    interval: 2500
    onTriggered: if (source.pendingTab) source.finish(source.pendingTab.id, false)
  }

  SocketServer {
    active: source.ready
    path: source.socketPath
    handler: Socket {
      id: peer
      property int session: 0
      property var rows: []
      parser: SplitParser {
        onRead: function(line) {
          var msg
          try { msg = JSON.parse(line) } catch (e) { return }
          if (!msg) return
          if (Array.isArray(msg.tabs)) {
            if (!peer.session) {
              peer.session = ++source.serial
              source.sessions[peer.session] = peer
            }
            peer.rows = DesktopSearch.browserTabs(msg.tabs, peer.session)
            source.updateTabs()
          } else if (msg.activated !== undefined || msg.failed !== undefined) {
            var ok = msg.activated !== undefined
            source.finish("tab:" + peer.session + ":" + (ok ? msg.activated : msg.failed), ok)
          }
        }
      }
      onConnectionStateChanged: {
        if (!peer.connected && peer.session) {
          delete source.sessions[peer.session]
          source.updateTabs()
        }
      }
    }
  }

  required property var menuTree
  property var bindingIndex: DesktopSearch.bindingRecords("")
  readonly property var shortcuts: DesktopSearch.commandShortcuts(bindingIndex.records, menuTree)
  property var rawBinds: []
  readonly property var bindings: DesktopSearch.bindings(rawBinds, bindingIndex.dispatchers)
  property var clients: []
  readonly property var windows: DesktopSearch.windows(clients, apps, RootSearch.windowClassKeys)
  property bool bindingsDirty: true
  signal refreshed()
  onBindingsChanged: source.refreshed()

  function refresh() {
    if (!clientsProcess.running) clientsProcess.running = true
    if (source.bindingsDirty && !bindsProcess.running) {
      source.bindingsDirty = false
      bindsProcess.running = true
      recordsProcess.running = true
    }
  }

  function lookup(id) {
    var rows = id.startsWith("tab:") ? source.tabs : id.startsWith("window:") ? source.windows : source.bindings
    for (var i = 0; i < rows.length; i++) if (rows[i].id === id) return rows[i]
    return null
  }

  function parse(text) {
    try {
      var data = JSON.parse(text)
      if (Array.isArray(data)) return data
    } catch (e) {}
    return []
  }

  Connections {
    target: Hyprland
    function onRawEvent(event) {
      if (event.name === "configreloaded") source.bindingsDirty = true
    }
  }

  Process {
    id: clientsProcess
    command: ["hyprctl", "-j", "clients"]
    stdout: StdioCollector {
      onStreamFinished: {
        source.clients = source.parse(text)
        source.refreshed()
      }
    }
  }

  Process {
    id: recordsProcess
    command: ["omarchy-menu-keybindings", "--records"]
    stdout: StdioCollector {
      onStreamFinished: source.bindingIndex = DesktopSearch.bindingRecords(text)
    }
  }

  Process {
    id: bindsProcess
    command: ["hyprctl", "-j", "binds"]
    stdout: StdioCollector {
      onStreamFinished: {
        source.rawBinds = source.parse(text)
        if (!source.rawBinds.length) source.bindingsDirty = true
      }
    }
  }
}
