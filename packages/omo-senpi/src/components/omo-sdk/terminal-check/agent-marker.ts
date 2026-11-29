// A leaf module, so a caller that needs only the marker check (the root's people-only calls) never carries the host table.

/** The 5.1 agent session markers, by presence with any value, empty included; never a prefix match. */
const AGENT_MARKERS = ["PI_CODING_AGENT", "AI_AGENT", "CI"] as const

export const agentMarkerSet = (env: Readonly<Record<string, string | undefined>>): boolean =>
  AGENT_MARKERS.some((name) => Object.hasOwn(env, name))
