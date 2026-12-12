import QtQuick
import Quickshell.Io
import Quickshell.Hyprland
import "../core/DesktopSearch.js" as DesktopSearch
import "../core/RootSearch.js" as RootSearch

Item {
  id: source
  required property var apps
  required property var menuTree
  readonly property var shortcuts: DesktopSearch.commandShortcuts(records.text, menuTree)
  property var clients: []
  readonly property var windows: DesktopSearch.windows(clients, apps, RootSearch.windowClassKeys)
  property var bindings: []
  property bool bindingsDirty: true
  signal refreshed()
  onShortcutsChanged: source.refreshed()

  function refresh() {
    if (!clientsProcess.running) clientsProcess.running = true
    if (source.bindingsDirty && !bindsProcess.running) {
      source.bindingsDirty = false
      bindsProcess.running = true
      recordsProcess.running = true
    }
  }

  function lookup(id) {
    var rows = id.startsWith("window:") ? source.windows : source.bindings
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
    stdout: StdioCollector { id: records }
  }

  Process {
    id: bindsProcess
    command: ["hyprctl", "-j", "binds"]
    stdout: StdioCollector {
      onStreamFinished: {
        source.bindings = DesktopSearch.bindings(source.parse(text))
        if (!source.bindings.length) source.bindingsDirty = true
        source.refreshed()
      }
    }
  }
}
