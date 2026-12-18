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
const bindings = Desktop.bindings([
  { description: "Toggle dictation", key: "SPACE", modmask: 8, arg: "private" },
  { description: "Focus editor", key: "PERIOD", modmask: 65, submap: "work" },
  { description: "Move window", keycode: 10, modmask: 68 }
])
const runSearch = require("./desktop-fixture")
const Frecency = require("../core/Frecency.js")
const search = q => runSearch(q, { windows, bindings })
const ids = q => search(q)[0].rows.map(r => r.candidate.id)

test("win requires a space and searches titles and classes in focus order", () => {
  assert.equal(Root.resolveQuery("win", "all", true).id, "all")
  assert.equal(Root.resolveQuery("windows ", "all", true).id, "all")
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
  assert.deepEqual(Root.actionsFor(windows[0]).map(a => a.title), ["Focus Window", "Copy Title", "Add to Favorites", "Set Alias", "Hide Window"])
  assert.equal(Root.actionsFor(editor)[1].id, "open-new")
})

test("binding descriptions and chords are searchable without exposing command arguments", () => {
  assert.deepEqual(ids("dictation"), ids("keys ALT+space"))
  assert.deepEqual(ids("keys super shift period"), [bindings[1].id])
  assert.equal(bindings[1].typeLabel, "Super+Shift+.")
  assert.equal(bindings[2].typeLabel, "Super+Ctrl+1")
  assert.deepEqual(search("keys notes"), [])
  assert.equal(ids("keys ").length, 3)
  assert.ok(!JSON.stringify(bindings).includes("private"))
  assert.deepEqual(Root.actionsFor(bindings[0]).map(a => a.title), ["Copy Shortcut", "Add to Favorites", "Set Alias", "Hide Keybinding"])
})

test("deduplicate shortcuts, skip hardware switches and avoid duplicate modifiers", () => {
  const alt = { description: "Push to talk", key: "Alt_R", modmask: 8 }
  const rows = Desktop.bindings([null, {}, alt, alt, { ...alt, key: "switch:on:Lid Switch" }])
  assert.deepEqual(rows.map(r => r.typeLabel), ["Right Alt"])
})

test("all matches compete in one ranked list between calculator and fallbacks", () => {
  const items = Array.from({ length: 10 }, (_, i) => Root.appCandidate({ id: "app" + i, name: "Editor " + i }))
  const opts = { items, calculation: { result: "42" } }
  const original = runSearch("editor", opts)[1].rows.map(r => r.candidate.id)
  const out = runSearch("editor", { ...opts, windows, bindings })
  assert.deepEqual(out.map(s => s.id), ["calculator", "results", "fallback-commands"])
  const rows = out[1].rows.map(r => r.candidate)
  assert.deepEqual(rows.filter(c => c.kind === "app").map(c => c.id), original)
  assert.ok(rows.some(c => c.kind === "binding"))
  assert.ok(rows.some(c => c.kind === "window"))
  assert.equal(items.length, 10)
  assert.ok(runSearch("win editor", { items, windows })[0].rows.every(r => r.candidate.kind === "window"))
})

test("command hints resolve exact actions, menu aliases and panels, never duplicate labels", () => {
  const Menu = require("../core/OmarchyMenu.js")
  const tree = Menu.buildTree(Menu.parse(JSON.stringify({
    "trigger.capture": { label: "Capture", aliases: ["capture"] },
    "trigger.capture.screenshot": { label: "Screenshot", action: "omarchy-capture-screenshot" },
    "trigger.clipboard": { label: "Clipboard", action: "omarchy-shell shell summon omarchy.clipboard" },
    "learn.keybindings": { label: "Keybindings", action: "show-keys" },
    "setup.keybindings": { label: "Keybindings", action: "edit-keys" }
  })).items)
  const shortcuts = Desktop.commandShortcuts(Desktop.bindingRecords([
    'SUPER + K  → Keybindings\tlua\thl.dsp.global("omarchy:menu.learn.keybindings")',
    'SUPER CTRL + C → Capture menu\tlua\thl.dsp.global("omarchy:menu.capture")',
    'SUPER CTRL + V → Clipboard manager\tlua\thl.dsp.global("omarchy:panel.omarchy.clipboard")',
    'SUPER CTRL ALT + C → Screenshot\texec\tomarchy-capture-screenshot',
    'PRINT → Screenshot\texec\tomarchy-capture-screenshot',
    'A → Screenshot\texec\tomarchy-capture-screenshot region',
    'SUPER + SPACE → Omarchy menu\tlua\thl.dsp.global("omarchy:menu.root")',
    'invalid'
  ].join("\n")).records, tree)
  assert.deepEqual({ ...shortcuts }, {
    "omarchy:learn.keybindings": "Super+K",
    "omarchy:trigger.capture": "Super+Ctrl+C",
    "omarchy:trigger.capture.screenshot": "Print",
    "omarchy:trigger.clipboard": "Super+Ctrl+V",
    "builtin:omarchy-menu": "Super+Space"
  })
})

test("inline shortcuts suppress duplicate binding rows only in mixed searches", () => {
  const items = [Root.appCandidate({ id: "dictate", name: "Dictation" })]
  const merge = query => runSearch(query, { items, bindings, shortcuts: { "app:dictate": "Alt+Space" } })
  assert.deepEqual(merge("dictation")[0].rows.map(r => r.candidate.id), ["app:dictate"])
  assert.equal(merge("keys dictation")[0].rows[0].candidate.typeLabel, "Alt+Space")
})

test("mixed search keeps every matching window, tab and binding beyond the fourth", () => {
  const items = Array.from({ length: 7 }, (_, i) => ({
    id: i, address: "0x" + (i + 1), title: "Report " + i, description: "Report " + i, key: "F" + (i + 1)
  }))
  const results = runSearch("report", { windows: Desktop.windows(items, [], Root.windowClassKeys),
    bindings: Desktop.bindings(items), tabs: Desktop.browserTabs(items, 1) })
  for (const kind of ["window", "binding", "tab"])
    assert.equal(results[0].rows.filter(r => r.candidate.kind === kind).length, 7)
  assert.equal(results.at(-1).id, "fallback-commands")
})

test("notification search shows all six shortcuts including the inline DND toggle", () => {
  const Menu = require("../core/OmarchyMenu.js")
  const action = "omarchy-toggle-notification-silencing"
  const tree = Menu.buildTree(Menu.parse(JSON.stringify({
    silence: { label: "Silence Notifications", action },
    restore: { label: "Notifications On", action }
  })).items)
  const shortcuts = Desktop.commandShortcuts(Desktop.bindingRecords(
    'SUPER CTRL ALT + COMMA → Toggle silencing notifications\tlua\thl.dsp.global("omarchy:ipc.notifications.toggleDnd")').records, tree)
  assert.equal(shortcuts["omarchy:silence"], "Super+Ctrl+Alt+,")
  assert.equal(shortcuts["omarchy:restore"], "Super+Ctrl+Alt+,")
  const keys = Desktop.bindings([64, 65, 68, 72, 73, 76].map(modmask => ({
    key: "comma", modmask, description: modmask === 73 ? "Open notification history" : "Notification action"
  })))
  const items = [{ id: "omarchy:silence", title: "Silence Notifications", type: "command", rootSearch: { when: "always" } }]
  const mixed = runSearch("notification", { items, bindings: keys, shortcuts })
  const chords = mixed[0].rows.filter(r => r.candidate.kind === "binding").map(row => row.candidate.typeLabel)
  assert.deepEqual(chords.sort(), keys.slice(0, 5).map(k => k.typeLabel).sort())
  assert.equal(runSearch("keys notification", { bindings: keys, shortcuts })[0].rows.length, 6)
})

test("Enter runs the resolved shortcut and Ctrl+C copies it without exposing dispatcher arguments", () => {
  const index = Desktop.bindingRecords([
    'SUPER SHIFT ALT + COMMA → Open notification history\tlua\thl.dsp.global("omarchy:ipc.notifications.showHistory")',
    'SUPER + W / SUPER + Q → Close window\tlua\thl.dsp.window.close()',
    'SUPER + A → App\texec\tapp --private\targument'
  ].join("\n"))
  const rows = Desktop.bindings([
    { key: "comma", modmask: 73, description: "Open notification history" },
    { key: "W", modmask: 64, description: "Close window" },
    { key: "Q", modmask: 64, description: "Close window" },
    { key: "A", modmask: 64, description: "App" }
  ], index.dispatchers)
  assert.ok(rows.every(r => r.runnable))
  assert.deepEqual(Root.actionsFor(rows[0]).map(a => [a.id, a.shortcut]), [["open", "↵"], ["copy-shortcut", "Ctrl C"],
    ["favorite-add", "Ctrl Shift F"], ["set-alias", ""], ["disable", "Alt Shift D"]])
  assert.deepEqual(index.dispatchers[rows[0].id], ["omarchy-menu-keybindings", "--dispatch", "lua",
    'hl.dsp.global("omarchy:ipc.notifications.showHistory")'])
  assert.deepEqual(index.dispatchers[rows[1].id], index.dispatchers[rows[2].id])
  assert.equal(index.dispatchers[rows[3].id][3], "app --private\targument")
  assert.doesNotMatch(JSON.stringify(rows), /hl\.dsp|--private/)
})

test("ambiguous, missing and mismatched dispatch records only offer copying", () => {
  const index = Desktop.bindingRecords([
    'SUPER + A → App\texec\tfirst',
    'SUPER + A → App\texec\tsecond',
    'SUPER + B → App\tlua\t',
    'SUPER + C → Other\texec\tother',
    'SUPER + D → App\texec\tdefault'
  ].join("\n"))
  const rows = Desktop.bindings(["A", "B", "C", "D"].map(key => ({
    key, modmask: 64, description: "App", submap: key === "D" ? "other" : ""
  })), index.dispatchers)
  for (const row of rows) assert.deepEqual(Root.actionsFor(row).map(a => a.id), ["copy-shortcut", "favorite-add", "set-alias", "disable"])
})

test("desktop filters browse and search the same results as their prefixes", () => {
  const tabs = Desktop.browserTabs([{ id: 8, title: "Notes", domain: "example.org" }], 1)
  const run = (query, filter) => runSearch(query, { windows, bindings, tabs, filter })
  assert.deepEqual(Root.filters(true).filter(f => f.live).map(f => f.id), ["windows", "tabs", "bindings"])
  for (const f of Root.filters(true).filter(f => f.live)) {
    for (const query of ["", "notes", "dictation", "unmatched"]) {
      const typed = f.prefix.toUpperCase() + " " + query
      assert.deepEqual(Root.resolveQuery(typed, "all", true), { id: f.id, live: true, query })
      assert.deepEqual(run(query, f.id), run(typed, "all"))
    }
  }
  assert.deepEqual(run("", "windows").map(s => s.id), ["windows", "tabs"])
  assert.deepEqual(run("", "tabs").map(s => s.id), ["tabs"])
  assert.deepEqual(run("", "bindings").map(s => s.id), ["bindings"])
})

test("each kind learns the same query and prefix without duplicating the selection", () => {
  const tabs = Desktop.browserTabs([{ id: 7, title: "cheechnd", domain: "github.com" }], 2)
  const windows = Desktop.windows([{ address: "0xf", title: "GitHub issues", class: "Browser" }], [], Root.windowClassKeys)
  const bindings = Desktop.bindings([{ description: "GitHub shortcut", modmask: 64, key: "G" }])
  const items = [Root.appCandidate({ id: "copilot", name: "GitHub Copilot" }),
    { id: "cli", type: "command", title: "GitHub", rootSearch: { when: "always" } }]
  for (const chosen of [...items, ...windows, ...tabs, ...bindings]) {
    const entry = Frecency.recordVisit(Frecency.recordVisit(null, 1000, "github"), 2000, "github")
    const opts = { items, windows, tabs, bindings, frecency: { [chosen.id]: entry } }
    for (const q of ["github", "gith"]) {
      const ids = runSearch(q, opts).flatMap(s => s.rows.map(r => r.candidate.id))
      assert.equal(ids[0], chosen.id)
      assert.equal(ids.filter(id => id === chosen.id).length, 1)
    }
    assert.equal(runSearch("", opts)[0].rows[0].candidate.id, chosen.id)
    const commands = { [chosen.id]: { alias: "ghx", favoriteOrder: 0 } }
    const home = runSearch("", { ...opts, commands })
    assert.equal(home[0].id, "favorites")
    assert.equal(home[0].rows[0].candidate.id, chosen.id)
    assert.equal(home.flatMap(s => s.rows).filter(r => r.candidate.id === chosen.id).length, 1)
    const alias = runSearch("ghx", { ...opts, commands })[0].rows[0].candidate
    assert.equal(alias.id, chosen.id)
    const actions = Root.actionsFor(alias).map(a => a.id)
    for (const a of ["favorite-remove", "favorite-up", "favorite-down", "set-alias", "remove-alias", "reset-ranking", "disable"])
      assert.ok(actions.includes(a), chosen.id + " " + a)
    const info = Object.fromEntries(Root.aboutFor(alias, 5000).map(r => [r.label, r.value]))
    assert.equal(info.Alias, "ghx")
    assert.equal(info.Favorite, "#1")
    assert.ok(info["Last Opened"] && info.Frecency)
    commands[chosen.id].enabled = false
    assert.ok(!runSearch("github", { ...opts, commands }).flatMap(s => s.rows).some(r => r.candidate.id === chosen.id))
  }
})

test("active tab keeps its learned place, but a new session does not inherit it", () => {
  const tab = { id: 2, title: "GitHub issues", domain: "github.com", active: true }
  const tabs = Desktop.browserTabs([tab], 4)
  const windows = Desktop.windows([{ address: "0x1", title: "GitHub issues - Google Chrome", class: "google-chrome" }], [], Root.windowClassKeys)
  const opts = { tabs, windows, frecency: { [tabs[0].id]: Frecency.recordVisit(null, 1000, "github") } }
  const ids = opts => runSearch("gith", opts)[0].rows.map(r => r.candidate.id)
  assert.deepEqual(ids(opts), [tabs[0].id])
  assert.deepEqual(ids({ ...opts, tabs: Desktop.browserTabs([tab], 5) }), [windows[0].id])
  assert.deepEqual(ids({ ...opts, frecency: {} }), [windows[0].id])
})

test("learned keybindings survive inline deduplication, while explicit aliases still win", () => {
  const items = [Root.appCandidate({ id: "dictate", name: "Dictation" })]
  const opts = { items, bindings, shortcuts: { "app:dictate": "Alt+Space" },
    frecency: { [bindings[0].id]: Frecency.recordVisit(null, 1000, "dictation") } }
  assert.equal(runSearch("dictation", opts)[0].rows[0].candidate.id, bindings[0].id)
  opts.commands = { "app:dictate": { alias: "dictation" } }
  assert.equal(runSearch("dictation", opts)[0].rows[0].candidate.id, "app:dictate")
})
