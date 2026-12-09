export const proactiveSearchStages = ['proactive-search', 'automation'] as const;
export type ProactiveSearchStage = typeof proactiveSearchStages[number];

/** Restrict the request diagnostic to a fixed phase label; never expose thrown messages. */
export function safeProactiveSearchStage(value: unknown): ProactiveSearchStage | null {
  return typeof value === 'string' && (proactiveSearchStages as readonly string[]).includes(value)
    ? value as ProactiveSearchStage
    : null;
}
