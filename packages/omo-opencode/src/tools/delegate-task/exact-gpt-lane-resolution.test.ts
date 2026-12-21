import { afterEach, describe, expect, spyOn, test } from "bun:test"
import { resolveCategoryExecution } from "./category-resolver"
import type { ExecutorContext } from "./executor-types"
import * as connectedProvidersCache from "../../shared/connected-providers-cache"
import { unsafeTestValue } from "../../../../../test-support/unsafe-test-value"

// Deep must stay on its Opus lane and never select Astra as an automatic fallback.
const SYSTEM_DEFAULT = "anthropic/claude-sonnet-5"

const LANES = [{ category: "deep", model: "claude-opus-5-5", variant: "medium" }] as const

const spies: Array<{ mockRestore(): void }> = []

function stubRegistry(models: Record<string, string[]>): void {
  const connected = Object.keys(models)
  spies.push(
    spyOn(connectedProvidersCache, "readProviderModelsCache").mockReturnValue({
      models,
      connected,
      updatedAt: "2026-11-20T00:00:00.000Z",
    }),
    spyOn(connectedProvidersCache, "readConnectedProvidersCache").mockReturnValue(connected),
    spyOn(connectedProvidersCache, "hasConnectedProvidersCache").mockReturnValue(true),
    spyOn(connectedProvidersCache, "hasProviderModelsCache").mockReturnValue(true),
  )
}

function context(
  userCategories: ExecutorContext["userCategories"] = {},
  sisyphusJuniorModel?: string,
): ExecutorContext {
  return {
    client: unsafeTestValue({}),
    manager: unsafeTestValue({}),
    directory: "/tmp/test",
    userCategories,
    sisyphusJuniorModel,
  }
}

function delegate(category: string, executorContext: ExecutorContext) {
  return resolveCategoryExecution(
    {
      category,
      prompt: "probe",
      description: "probe",
      run_in_background: false,
      load_skills: [],
      blockedBy: undefined,
      enableSkillTools: false,
    },
    executorContext,
    undefined,
    SYSTEM_DEFAULT,
  )
}

afterEach(() => {
  for (const spy of spies.splice(0)) spy.mockRestore()
})

describe("deep Opus lane on the OpenCode delegate path", () => {
  test("selects Opus when an allowed Opus provider is available", async () => {
    stubRegistry({ anthropic: ["claude-opus-5-5"], "anthropic-subscription": ["claude-opus-5-5"] })
    const result = await delegate("deep", context())
    expect(result.error).toBeUndefined()
    expect(result.actualModel).toBe("anthropic/claude-opus-5-5")
    expect(result.categoryModel?.variant).toBe("medium")
  })

  test("never selects Astra even when an Astra model is present", async () => {
    stubRegistry({ anthropic: ["claude-opus-5-5"], openai: ["gpt-6.3-astra"] })
    const result = await delegate("deep", context())
    expect(result.actualModel).toBe("anthropic/claude-opus-5-5")
    expect(result.actualModel).not.toContain("astra")
  })

  test("honors explicit user model without adding Astra fallback", async () => {
    stubRegistry({ anthropic: ["claude-opus-4-7"], openai: ["gpt-6.3-astra"] })
    const result = await delegate("deep", context({ deep: { model: "anthropic/claude-opus-4-7" } }))
    expect(result.actualModel).toBe("anthropic/claude-opus-4-7")
    expect(result.categoryModel?.fallback_models ?? []).not.toContainEqual(expect.objectContaining({ model_id: expect.stringContaining("astra") }))
  })
})
