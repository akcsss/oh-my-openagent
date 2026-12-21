/// <reference types="bun-types" />
import { describe, expect, it } from "bun:test"
import { resolveCategory } from "./index"
import { OPENAI_CATEGORIES, DEEP_CATEGORY_PROMPT_APPEND, DEEP_CATEGORY_PROMPT_APPEND_GPT, isGpt6Model, resolveDeepCategoryPromptAppend } from "./openai-categories"

type FakeModel = { readonly provider: string; readonly id: string }
const registry = (models: readonly FakeModel[]) => ({ getAvailable: () => models, find: (p: string, id: string) => models.find((m) => m.provider === p && m.id === id) })
const definition = (name: string) => OPENAI_CATEGORIES.find((c) => c.name === name)!

describe("OpenAI category fallback policy", () => {
  it("uses Opus as the builtin deep model with no gate", () => {
    expect(definition("deep").config).toEqual({ model: "anthropic-subscription/claude-opus-5-5", variant: "medium" })
    expect(definition("deep").requiresModel).toBeUndefined()
  })
  it("resolves deep to Opus and never Astra", () => {
    const result = resolveCategory("deep", {}, registry([{ provider: "anthropic", id: "claude-opus-5-5" }, { provider: "openai", id: "gpt-6.3-astra" }]))
    expect(result.kind).toBe("resolved")
    if (result.kind !== "resolved") throw new Error("expected resolved")
    expect(result.spec.provider).toBe("anthropic")
    expect(result.spec.modelId).toBe("claude-opus-5-5")
    expect(result.spec.modelId).not.toContain("astra")
  })
  it("keeps GPT prompt append only for an explicit GPT model", () => {
    expect(isGpt6Model("gpt-6.3-astra")).toBe(true)
    expect(resolveDeepCategoryPromptAppend("gpt-6.3-astra")).toBe(DEEP_CATEGORY_PROMPT_APPEND_GPT)
    expect(resolveDeepCategoryPromptAppend("claude-opus-5-5")).toBe(DEEP_CATEGORY_PROMPT_APPEND)
  })
  it("does not resolve deep from Astra-only or Sol-only registries", () => {
    expect(resolveCategory("deep", {}, registry([{ provider: "openai", id: "gpt-6.3-astra" }])).kind).toBe("model_unavailable")
    expect(resolveCategory("deep", {}, registry([{ provider: "openai", id: "gpt-6.2-sol" }])).kind).toBe("model_unavailable")
  })
  it("honors an explicit user model without injecting Astra", () => {
    const result = resolveCategory("deep", { categories: { deep: { model: "anthropic/claude-opus-4-7" } } }, registry([{ provider: "anthropic", id: "claude-opus-4-7" }]))
    expect(result.kind).toBe("resolved")
    if (result.kind !== "resolved") throw new Error("expected resolved")
    expect(result.modelSelection.source).toBe("user")
    expect(result.spec.modelId).toBe("claude-opus-4-7")
  })
})
