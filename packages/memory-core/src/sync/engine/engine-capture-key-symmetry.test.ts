import { afterEach, expect, test } from "bun:test"

import { type Device, GIT_TEST_TIMEOUT, makeDevice } from "./engine-harness.test-support"
import { FakeSyncServer } from "./fake-server.test-support"
import { sealedItems } from "./received-keys.test-support"

const devices: Device[] = []
afterEach(async () => {
  for (const d of devices.splice(0)) await d.dispose()
}, GIT_TEST_TIMEOUT)

const ACCEPTED = [
  "ARCHIVE.md",
  "café.md",
  "notes.txt",
  "people/김영규/card.md",
  "skills/x/scripts/run.sh",
  "templates/setup.sh",
  "Mixed/Case.MD",
  "$notes.md",
  "~/inside.md",
  "dir.with.dots/v1.2.md",
]
const REFUSED_ON_CAPTURE = ["con.md", "a:b.md", "trail./x.md", "q?.md", "git.cmd", "bad\u200c.md", "space /y.md"]
/** Windows cannot create these names at all, so capture is never handed one there to refuse; the same spellings are still proven dropped on every OS by the receive side in engine-received-key-liveness.test.ts. */
const UNHOLDABLE_ON_WIN32 = ["con.md", "a:b.md", "trail./x.md", "q?.md", "space /y.md"]
const REFUSED_ON_CAPTURE_HERE =
  process.platform === "win32"
    ? REFUSED_ON_CAPTURE.filter((key) => !UNHOLDABLE_ON_WIN32.includes(key))
    : REFUSED_ON_CAPTURE
const NFD_NAME = "re\u0301sume\u0301.md"

test(
  "capture never sends a key that receive refuses, and every accepted key round-trips byte-identical",
  async () => {
    // Step timings, printed once whatever the outcome, so a slow hosted leg shows which step took the time (#15784).
    const started = performance.now()
    const steps: string[] = []
    const step = (name: string) => steps.push(`${name}=${Math.round(performance.now() - started)}ms`)
    try {
      const server = new FakeSyncServer()
      const lines: string[] = []
      const events: string[] = []
      const at = () => Math.round(performance.now() - started)
      const ev = (what: string) => events.push(`${at()} ${what}`)
      const a = await makeDevice(server, "a", (point) => ev(`point:${point}`), {
        log: (line) => {
          lines.push(line)
          ev(`log:${line.slice(0, 60)}`)
        },
      })
      const timed = (owner: Record<string, unknown>, label: string, names: readonly string[]) => {
        for (const name of names) {
          const original = owner[name]
          if (typeof original !== "function") continue
          owner[name] = (...args: unknown[]) => {
            const t0 = at()
            const result: unknown = original.apply(owner, args)
            if (!(result instanceof Promise)) return result
            return result.finally(() => {
              const took = at() - t0
              if (took >= 100) ev(`${label}.${name} took=${took} from=${t0}`)
            })
          }
        }
      }
      const repoOwner: Record<string, unknown> = a.repo as unknown as Record<string, unknown>
      timed(repoOwner, "repo", Object.keys(repoOwner))
      const storeOwner: Record<string, unknown> = a.store as unknown as Record<string, unknown>
      timed(storeOwner, "store", Object.getOwnPropertyNames(Object.getPrototypeOf(a.store)).filter((n) => n !== "constructor"))
      process.on("exit", () => undefined)
      ;(globalThis as Record<string, unknown>).__diag15784 = events
      const b = await makeDevice(server, "b")
      devices.push(a, b)
      step("devices")
      for (const key of [...ACCEPTED, ...REFUSED_ON_CAPTURE_HERE, NFD_NAME])
        await a.write(key, `${key.normalize("NFC")}\n`)
      step("writes")
      expect(await a.engine.runCycle()).toMatchObject({ pushed: true })
      step("a-cycle")
      const nfc = NFD_NAME.normalize("NFC")
      expect(
        sealedItems(server, 1)
          .map((i) => i.key)
          .sort(),
      ).toEqual([...ACCEPTED, nfc].sort())
      const receipts = lines.filter((line) => line.startsWith("sync.item.rejected"))
      expect(receipts.length).toBeGreaterThanOrEqual(REFUSED_ON_CAPTURE_HERE.length)
      for (const key of REFUSED_ON_CAPTURE_HERE)
        for (const receipt of receipts) expect(receipt.includes(key)).toBe(false)
      expect(await b.engine.runCycle()).toMatchObject({ applied: 1, rejectedItems: 0 })
      step("b-cycle")
      expect(await b.workingFiles()).toEqual([".gitkeep", ...ACCEPTED, nfc].sort())
      for (const key of [...ACCEPTED, nfc]) expect(await b.read(key)).toBe(`${key}\n`)
      for (const key of REFUSED_ON_CAPTURE_HERE) expect(await a.read(key)).toBe(`${key}\n`)
      step("reads")
    } finally {
      console.log(`capture-key-symmetry steps: ${steps.join(" ")}`)
      const diag = (globalThis as Record<string, unknown>).__diag15784
      if (Array.isArray(diag)) console.log(`DIAG15784 ${diag.join(" | ")}`)
    }
  },
  GIT_TEST_TIMEOUT,
)
