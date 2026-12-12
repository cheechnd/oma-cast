import QtQuick
import Quickshell.Io
import "../core/DesktopSearch.js" as DesktopSearch
import "../core/RootSearch.js" as RootSearch

Item {
  id: source
  required property var apps
  property var clients: []
  readonly property var windows: DesktopSearch.windows(clients, apps, RootSearch.windowClassKeys)
  signal refreshed()

  function refresh() {
    if (!clientsProcess.running) clientsProcess.running = true
  }

  function lookup(id) {
    var rows = source.windows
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
}
