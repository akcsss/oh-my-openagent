import { describe, expect, test } from "bun:test"
import { resolveCategory } from "./index"
const registry = (models: { provider: string; id: string }[]) => ({ getAvailable: () => models, find: (p: string, id: string) => models.find((m) => m.provider === p && m.id === id) })
describe("automatic fallback lane policy", () => {
  test("deep uses Opus when available and never Astra", () => {
    const result = resolveCategory("deep", {}, registry([{ provider: "anthropic-subscription", id: "claude-opus-5-5" }, { provider: "openai", id: "gpt-6.3-astra" }]))
    expect(result.kind).toBe("resolved")
    if (result.kind !== "resolved") throw new Error("expected resolved")
    expect(result.spec.modelId).toBe("claude-opus-5-5")
    expect(result.spec.modelId).not.toContain("astra")
  })
  test("Astra-only registry leaves deep unavailable", () => {
    expect(resolveCategory("deep", {}, registry([{ provider: "openai", id: "gpt-6.3-astra" }])).kind).toBe("model_unavailable")
  })
})
