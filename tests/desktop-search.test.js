const test = require("node:test")
const assert = require("node:assert/strict")
const Desktop = require("../core/DesktopSearch.js")
const Root = require("../core/RootSearch.js")

const editor = Root.appCandidate({ id: "org.editor", name: "Editor", startupClass: "Code", icon: "editor-icon" })
const clients = [
  { address: "0x11", title: "Notes", class: "Code", focusHistoryID: 4, workspace: { name: "dev" } },
  { address: "0x22", title: "Notes", class: "Code", focusHistoryID: 0, workspace: { id: 2 } },
  { address: "0x33", title: "Other", class: "Terminal", initialClass: "foot", workspace: { name: "special:minimized" } }
]
const windows = Desktop.windows(clients, [editor], Root.windowClassKeys)
const fallback = { id: "fallback-commands", rows: [] }
const search = q => Desktop.merge([fallback], q, windows)
const ids = q => search(q)[0].rows.map(r => r.candidate.id)

test("win requires a space and searches titles and classes in focus order", () => {
  assert.equal(Desktop.prefix("win"), "")
  assert.equal(Desktop.prefix("windows "), "")
  assert.deepEqual(ids("WIN "), ["window:0x22", "window:0x11", "window:0x33"])
  assert.deepEqual(ids("win code notes"), ["window:0x22", "window:0x11"])
  assert.deepEqual(ids("win foot"), ["window:0x33"])
  assert.deepEqual(search("win dictation"), [])
  assert.deepEqual(ids("notes"), ids("win notes"))
})

test("window rows preserve identity, icon, workspace and restore state", () => {
  assert.equal(windows[0].iconName, "editor-icon")
  assert.equal(windows[0].typeLabel, "Workspace 2")
  assert.equal(windows[1].typeLabel, "Workspace dev")
  assert.equal(windows[2].minimized, true)
  assert.deepEqual(Desktop.windows([null, {}, { ...clients[0], mapped: false },
    { ...clients[0], address: "0x1;bad" }], [], Root.windowClassKeys), [])
  assert.deepEqual(Root.actionsFor(windows[0]).map(a => a.title), ["Focus Window"])
  assert.equal(Root.actionsFor(editor)[1].id, "open-new")
})
