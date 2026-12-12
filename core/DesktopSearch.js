// Live results never enter the app index, learned terms or search history.
function prefix(query) {
  var match = /^\s*(win)\s+/i.exec(query)
  return match ? match[1].toLowerCase() : ""
}

function windows(clients, apps, classKeys) {
  var byClass = Object.create(null)
  apps.forEach(function(app) {
    if (app.windowKeys) app.windowKeys.forEach(function(k) { byClass[k] = app })
  })
  var rows = []
  clients.forEach(function(c) {
    if (!c || c.mapped === false || typeof c.address !== "string" || !/^0x[0-9a-f]+$/i.test(c.address)) return
    var cls = c.class || c.initialClass || ""
    var keys = classKeys(cls).concat(classKeys(c.initialClass))
    var app
    for (var i = 0; i < keys.length && !app; i++) app = byClass[keys[i]]
    var name = app ? app.title : cls
    var title = c.title || name || c.initialTitle
    if (!title) return
    var ws = c.workspace || {}
    var space = ws.name || ws.id
    var minimized = space === "special:minimized"
    rows.push({
      id: "window:" + c.address, kind: "window", address: c.address, minimized: minimized,
      title: title, subtitle: title === name ? "" : name,
      typeLabel: minimized ? "Minimized" : space ? "Workspace " + space : "Window",
      iconName: (app && app.iconName) || cls.toLowerCase() || "application-x-executable",
      fields: [title, cls, c.initialClass || "", name].map(normalize),
      recency: c.focusHistoryID >= 0 && typeof c.focusHistoryID === "number" ? c.focusHistoryID : Infinity
    })
  })
  return rows.sort(function(a, b) { return a.recency - b.recency })
}

function normalize(text) {
  return text.toLowerCase().replace(/\+/g, " ").replace(/\s+/g, " ").trim()
}

// Keep focus order among equally relevant matches, including class matches.
function matches(items, q, limit) {
  if (!q) return items.slice(0, limit)
  var words = q.split(" "), exact = [], phrase = [], partial = []
  items.forEach(function(item) {
    var fields = item.fields
    if (fields.indexOf(q) >= 0) exact.push(item)
    else if (fields.some(function(s) { return s.indexOf(q) >= 0 })) phrase.push(item)
    else if (words.every(function(w) { return fields.some(function(s) { return s.indexOf(w) >= 0 }) })) partial.push(item)
  })
  return exact.concat(phrase, partial).slice(0, limit)
}

function merge(sections, query, windows) {
  var mode = prefix(query)
  var q = normalize(mode ? query.replace(/^\s*\w+\s+/, "") : query)
  if (!mode && !q) return sections
  var live = []
  function add(id, title, items) {
    var hits = matches(items, q, mode ? items.length : 4)
    if (hits.length) live.push({ id: id, title: title, rows: hits.map(function(c) { return { candidate: c } }) })
  }
  add("windows", "Windows", windows)
  if (mode) return live
  if (!live.length) return sections

  // Keep the calculator and leading ranked hits first, ahead of live matches.
  var result = []
  sections.forEach(function(s) {
    if (s.id === "results" && s.rows.length > 4) {
      result.push({ id: s.id, title: s.title, rows: s.rows.slice(0, 4) })
      result = result.concat(live)
      live = []
      result.push({ id: "more", title: "More Results", rows: s.rows.slice(4) })
    } else {
      if (s.id === "fallback-commands") { result = result.concat(live); live = [] }
      result.push(s)
    }
  })
  return result.concat(live)
}

if (typeof module !== "undefined") module.exports = { prefix, windows, merge }
