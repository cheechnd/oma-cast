const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const os = require("node:os")
const net = require("node:net")
const { spawn, execFileSync } = require("node:child_process")
const { once } = require("node:events")
const Worker = require("../chrome/worker.js")
const Desktop = require("../core/DesktopSearch.js")
const Root = require("../core/RootSearch.js")

const groups = new Map([[5, "Planning"]])
const tab = { title: "Quarterly report", id: 3, groupId: 5, windowId: 2, lastAccessed: 17,
  url: "https://user:password@example.org/doc?secret=1#private" }
const snapshot = [Worker.describe(tab, groups),
  Worker.describe({ ...tab, id: 4, title: "Inbox", active: true, lastAccessed: 21 }, groups)]
const tabs = Desktop.browserTabs(snapshot, 1)

test("Chrome excludes incognito and passes only display metadata and switching IDs", () => {
  assert.equal(Worker.describe({ ...tab, incognito: true }, groups), null)
  assert.equal(snapshot[0].domain, "example.org")
  assert.doesNotMatch(JSON.stringify(snapshot), /password|secret|private|doc/)
  assert.equal(require("../chrome/manifest.json").incognito, "not_allowed")
  assert.deepEqual(Desktop.browserTabs([{ ...tab, incognito: true }, null, {}], 1), [])
})

test("search tabs by title, group and domain, including win and mixed results", () => {
  const windows = Desktop.windows([{ title: "Inbox - Google Chrome", class: "google-chrome", address: "0x1" }], [], Root.windowClassKeys)
  const search = q => require("./desktop-fixture")(q, { windows, tabs }).filter(s => s.id !== "fallback-commands")
  const titles = q => search(q).flatMap(s => s.rows.map(r => r.candidate.title))
  assert.deepEqual(titles("tab "), ["Inbox", "Quarterly report"])
  assert.deepEqual(titles("tab example.org"), ["Inbox", "Quarterly report"])
  assert.deepEqual(titles("win planning"), ["Inbox", "Quarterly report"])
  assert.deepEqual(titles("report"), ["Quarterly report"])
  assert.deepEqual(titles("win inbox"), ["Inbox - Google Chrome"])
  assert.deepEqual(titles("keys inbox"), [])
  assert.deepEqual(titles(""), [])
  assert.deepEqual(Root.actionsFor(tabs[0]).map(a => a.title), ["Switch to Tab", "Copy Title", "Add to Favorites", "Set Alias", "Hide Tab"])
  assert.notEqual(tabs[0].id, Desktop.browserTabs(snapshot, 2)[0].id)
  assert.equal(Desktop.browserWindow([...windows, ...windows], "Inbox"), null)
  const chromium = Desktop.windows([{ title: "Inbox - Chromium", class: "chromium-browser", address: "0x2" }], [], Root.windowClassKeys)
  assert.equal(Desktop.browserWindow(chromium, "Inbox").address, "0x2")
})

test("activate expands a collapsed group before switching the exact tab and window", async () => {
  const actions = []
  const api = {
    tabs: { get: async () => tab, update: async (id, options) => { actions.push([id, options]); return tab } },
    tabGroups: { get: async id => ({ id, collapsed: true }), update: async (...args) => actions.push(args) },
    windows: { update: async (...args) => actions.push(args) }
  }
  await Worker.activate(api, 3)
  assert.deepEqual(actions, [[5, { collapsed: false }], [3, { active: true }], [2, { focused: true }]])
  api.tabs.get = async () => ({ ...tab, incognito: true })
  await assert.rejects(Worker.activate(api, 3))
  assert.equal(actions.length, 3)
})

test("native bridge round-trips framed messages and removes its registration", { timeout: 5000 }, async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omacast-tabs-"))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const env = { ...process.env, XDG_CONFIG_HOME: dir, XDG_RUNTIME_DIR: dir }
  const host = path.resolve(__dirname, "../bin/omacast-tabs")
  execFileSync(host, ["install"], { env })
  const file = path.join(dir, "google-chrome/NativeMessagingHosts/dev.omacast.tabs.json")
  const config = JSON.parse(fs.readFileSync(file))
  assert.match(config.allowed_origins[0], /^chrome-extension:\/\/[a-p]{32}\/$/)
  fs.mkdirSync(path.join(dir, "omacast"))
  const server = net.createServer()
  t.after(() => server.close())
  server.listen(path.join(dir, "omacast/tabs.sock"))
  await once(server, "listening")
  const child = spawn(host, config.allowed_origins, { env })
  t.after(() => child.kill())
  const [socket] = await once(server, "connection")
  t.after(() => socket.destroy())
  const message = { tabs: [{ title: "Español 🚀\nNext" }] }
  const payload = Buffer.from(JSON.stringify(message))
  const header = Buffer.alloc(4)
  header.writeUInt32LE(payload.length)
  child.stdin.write(Buffer.concat([header, payload]))
  const [line] = await once(socket, "data")
  assert.deepEqual(JSON.parse(line), message)
  socket.write('{"activate":3}\n')
  const [frame] = await once(child.stdout, "data")
  assert.equal(frame.readUInt32LE(), frame.length - 4)
  assert.deepEqual(JSON.parse(frame.subarray(4)), { activate: 3 })
  child.stdin.end()
  await once(child, "exit")
  execFileSync(host, ["remove"], { env })
  assert.equal(fs.existsSync(file), false)
})
