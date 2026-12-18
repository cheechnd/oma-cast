const Desktop = require("../core/DesktopSearch.js")
const Root = require("../core/RootSearch.js")
const Ranker = require("../core/Ranker.js")
const Frecency = require("../core/Frecency.js")

module.exports = function search(query, { windows = [], bindings = [], tabs = [], items = [], shortcuts = {}, filter, ...options }) {
  const scoped = Root.resolveQuery(query, filter, true)
  const ctx = { commands: {}, frecency: {}, nowMs: 100000, ...options, filter: scoped.id }
  const candidates = items.concat(Desktop.candidates(windows, bindings, tabs))
  const sections = Root.rootSections(candidates, scoped.query, ctx, { Ranker, Frecency, DesktopSearch: Desktop })
  return Desktop.deduplicate(sections, scoped.id, shortcuts)
}
