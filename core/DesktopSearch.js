// Desktop snapshots stay in memory and share the launcher ranking pipeline.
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

var modifiers = [[64, "Super"], [4, "Ctrl"], [8, "Alt"], [1, "Shift"], [128, "AltGr"]]
var physicalKeys = { 20: "-", 21: "=", 34: "[", 35: "]", 49: "`" }
var keyNames = { MINUS: "-", EQUAL: "=", BRACKETLEFT: "[", BRACKETRIGHT: "]", "~": "`",
  "LEFT MOUSE BUTTON": "Left Click", "RIGHT MOUSE BUTTON": "Right Click", RETURN: "Enter", PERIOD: ".", COMMA: ",", SLASH: "/", ESCAPE: "Esc",
  "MOUSE:272": "Left Click", "MOUSE:273": "Right Click", MOUSE_UP: "Scroll Up", MOUSE_DOWN: "Scroll Down" }

function shortcut(bind) {
  var keys = []
  var key = bind.key
  if (!key && bind.keycode) {
    // Omarchy binds workspaces by physical number-row position.
    key = bind.keycode >= 10 && bind.keycode <= 19 ? String((bind.keycode - 9) % 10) : physicalKeys[bind.keycode] || "Code " + bind.keycode
  }
  if (!key) return ""
  var side = /^(Alt|Shift|Control|Super)_([LR])$/.exec(key)
  var modifier = side && (side[1] === "Control" ? "Ctrl" : side[1])
  modifiers.forEach(function(pair) {
    if ((bind.modmask & pair[0]) && modifier !== pair[1]) keys.push(pair[1])
  })
  if (side) key = (side[2] === "R" ? "Right " : "Left ") + modifier
  else if (keyNames[key.toUpperCase()]) key = keyNames[key.toUpperCase()]
  else if (/^[A-Z]{2,}$/.test(key)) key = key[0] + key.slice(1).toLowerCase()
  keys.push(key)
  return keys.join("+")
}

function bindingId(submap, chord, description) {
  return "binding:" + JSON.stringify([submap, chord, description])
}

function bindings(binds, dispatchers) {
  var seen = Object.create(null), rows = []
  binds.forEach(function(b) {
    if (!b || !b.description || /^switch:/.test(b.key)) return
    var chord = shortcut(b)
    if (!chord) return
    var submap = b.submap || ""
    var id = bindingId(submap, chord, b.description)
    if (seen[id]) return
    seen[id] = true
    rows.push({ id: id, kind: "binding", runnable: !!(dispatchers && dispatchers[id]), title: b.description, subtitle: submap,
      typeLabel: chord, glyph: "", fields: [b.description, chord, b.key || "", submap].map(normalize) })
  })
  return rows
}

// Hyprland exposes opaque IDs for Lua bindings. Resolve only exact matches
// from Omarchy and keep dispatcher arguments out of searchable rows and RPC.
function bindingRecords(text) {
  var records = [], dispatchers = Object.create(null)
  String(text || "").split("\n").forEach(function(line) {
    var parts = line.split("\t")
    var arrow = parts[0].indexOf("→")
    if (arrow < 0 || !parts[1]) return
    var title = parts[0].slice(arrow + 1).trim()
    var arg = parts.slice(2).join("\t")
    if (!title || (!arg && ["exec", "lua", "sendshortcut"].indexOf(parts[1]) >= 0)) return
    parts[0].slice(0, arrow).trim().split(/\s+\/\s+/).forEach(function(label) {
      var split = label.split(/\s+\+\s+/)
      var mods = split.length === 2 ? split[0].split(/\s+/) : []
      var mask = 0
      for (var i = 0; i < mods.length; i++) {
        var pair = modifiers.find(function(m) { return m[1].toUpperCase() === mods[i] })
        if (!pair) return
        mask |= pair[0]
      }
      var chord = shortcut({ key: split.pop(), modmask: mask })
      if (!chord) return
      var id = bindingId("", chord, title)
      var argv = ["omarchy-menu-keybindings", "--dispatch", parts[1], arg]
      if (!(id in dispatchers)) dispatchers[id] = argv
      else if (JSON.stringify(dispatchers[id]) !== JSON.stringify(argv)) dispatchers[id] = null
      records.push({ chord: chord, dispatcher: parts[1], arg: arg })
    })
  })
  return { records: records, dispatchers: dispatchers }
}

function commandShortcuts(records, tree) {
  var result = Object.create(null)
  if (!records) return result
  var actions = Object.create(null), aliases = Object.create(null)
  tree.order.forEach(function(id) {
    var item = tree.items[id]
    if (item.action) {
      if (!actions[item.action]) actions[item.action] = []
      actions[item.action].push("omarchy:" + id)
    }
    item.aliases.forEach(function(alias) {
      var key = alias.toLowerCase().replace(/_/g, "-")
      if (!aliases[key]) aliases[key] = id
    })
  })

  function add(id, chord) {
    // Show the shortest binding inline. All alternatives remain in keys.
    if (!result[id] || result[id].length > chord.length) result[id] = chord
  }
  function action(command, chord) {
    var ids = actions[command] || []
    ids.forEach(function(id) { add(id, chord) })
  }
  records.forEach(function(record) {
    var chord = record.chord
    if (record.dispatcher === "exec") return action(record.arg, chord)
    if (record.dispatcher !== "lua") return
    var global = /^hl\.dsp\.global\("([^"]+)"\)$/.exec(record.arg)
    if (!global) return
    var target = global[1]
    if (target === "omacast:clipboard") add("builtin:clipboard-history", chord)
    else if (target === "omacast:emoji") add("builtin:emoji-picker", chord)
    else if (target === "omacast:theme") add("builtin:switch-theme", chord)
    else if (target === "omarchy:ipc.notifications.toggleDnd") action("omarchy-toggle-notification-silencing", chord)
    else if (target.startsWith("omarchy:panel.")) action("omarchy-shell shell summon " + target.slice(14), chord)
    else if (target.startsWith("omarchy:menu.")) {
      var route = target.slice(13).toLowerCase().replace(/_/g, "-")
      var id = tree.items[route] ? route : aliases[route] || route
      if (id === "root") add("builtin:omarchy-menu", chord)
      else if (id === "appearance.theme") add("builtin:switch-theme", chord)
      else add("omarchy:" + id, chord)
    }
  })
  return result
}

function normalize(text) {
  return text.toLowerCase().replace(/\+/g, " ").replace(/\s+/g, " ").trim()
}

function browserTabs(snapshot, session) {
  var rows = []
  snapshot.forEach(function(t) {
    if (!t || t.incognito || !Number.isInteger(t.id) || t.id < 0 || typeof t.title !== "string") return
    var domain = String(t.domain || ""), group = String(t.group || "")
    rows.push({
      id: "tab:" + session + ":" + t.id, session: session, tabId: t.id, windowId: t.windowId,
      kind: "tab", title: t.title, subtitle: domain, typeLabel: group || "Chrome",
      iconName: "google-chrome", active: !!t.active, recency: Number(t.lastAccessed) || 0,
      fields: [t.title, domain, group].map(normalize)
    })
  })
  return rows.sort(function(a, b) { return b.recency - a.recency })
}

// Chrome's window IDs are not compositor addresses. Only use an unambiguous
// title match for the additional Hyprland focus handoff.
function browserWindow(windows, title) {
  var found = windows.filter(function(w) {
    return /^(google-chrome(-stable)?|chromium(-browser)?)$/.test(w.fields[1]) &&
      (w.title === title || w.title === title + " - Google Chrome" || w.title === title + " - Chromium")
  })
  return found.length === 1 ? found[0] : null
}

// Preserve focus order as a tie-breaker. Only searchable fields go to the
// in-memory matcher, never dispatcher arguments or full browser URLs.
function candidates(windows, bindings, tabs) {
  function category(items, id) {
    return items.map(function(c, i) {
      return Object.assign({}, c, {
        category: id, type: c.kind, rootSearch: { when: "searching" },
        alternateTitles: c.fields.slice(1).filter(function(f) { return f && f !== normalize(c.subtitle) }),
        sortHeuristic: i
      })
    })
  }
  return category(windows, "windows").concat(category(tabs, "tabs"), category(bindings, "bindings"))
}

// Keep cross-field searches ("code notes") and punctuation in chords.
function fieldMatch(c, query) {
  var q = normalize(query)
  return q && q.split(" ").every(function(word) {
    return c.fields.some(function(field) { return field.indexOf(word) >= 0 })
  })
}

// Only collapse equivalent actions that are actually present in the results.
// An explicit alias or learned choice must survive the collapse.
function deduplicate(sections, filter, shortcuts) {
  if (filter !== "all" && filter !== "windows") return sections
  var windows = [], tabs = [], chords = Object.create(null), skip = Object.create(null)
  function preferred(row) {
    return row.candidate.favoriteOrder != null || (row.record &&
      (row.record.alias !== "unmatched" || row.record.searchTerm.kind !== "none"))
  }
  sections.forEach(function(section) {
    section.rows.forEach(function(row) {
      var c = row.candidate
      if (c.kind === "window") windows.push(c)
      if (c.kind === "tab" && c.active) tabs.push(row)
      if (shortcuts && shortcuts[c.id]) chords[shortcuts[c.id]] = true
    })
  })
  tabs.forEach(function(row) {
    var w = browserWindow(windows, row.candidate.title)
    if (w) skip[preferred(row) ? w.id : row.candidate.id] = true
  })
  return sections.map(function(section) {
    return Object.assign({}, section, { rows: section.rows.filter(function(row) {
      var c = row.candidate
      if (skip[c.id]) return false
      return c.kind !== "binding" || c.subtitle || !chords[c.typeLabel] || preferred(row)
    }) })
  }).filter(function(s) { return s.rows.length })
}

if (typeof module !== "undefined") module.exports = { windows, bindings, bindingRecords, commandShortcuts, browserTabs, browserWindow, candidates, fieldMatch, deduplicate }
