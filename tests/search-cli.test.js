const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")
const { spawnSync } = require("node:child_process")

test("the CLI joins large results and never prints a partial search", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omacast-search-"))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.writeFileSync(path.join(dir, "omarchy-shell"), `#!/bin/bash
case "$2" in
  search) echo 'more:token:{"ok":true,"data":["a:' ;;
  continueSearch)
    [[ $3 == token ]] || exit 1
    if [[ $EXPIRE == yes ]]; then echo expired; else echo 'end: b🔎"]}'; fi ;;
  *) exit 1 ;;
esac
`, { mode: 0o755 })
  const run = expire => spawnSync(path.join(__dirname, "../bin/omacast"), ["call", "rootSearch.search", "{}"], {
    encoding: "utf8", env: { ...process.env, PATH: dir + ":" + process.env.PATH, EXPIRE: expire }
  })
  const complete = run("no")
  assert.equal(complete.status, 0)
  assert.deepEqual(JSON.parse(complete.stdout), { ok: true, data: ["a: b🔎"] })
  const expired = run("yes")
  assert.notEqual(expired.status, 0)
  assert.equal(expired.stdout, "")
})
