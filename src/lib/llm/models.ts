// Single source of truth for model ids and which model each task uses.
// Cost first: Haiku for scout / scoring / captions, Sonnet for research and long writing.

export const MODELS = {
  haiku: "claude-haiku-5-5",
  sonnet: "claude-sonnet-5-5",
} as const;

export type ModelKey = keyof typeof MODELS;
export type ModelId = (typeof MODELS)[ModelKey];

export const TASK_MODEL = {
  scout: "haiku",
  scoring: "haiku",
  caption: "haiku",
  research: "sonnet",
  article: "sonnet",
} as const satisfies Record<string, ModelKey>;

export type LlmTask = keyof typeof TASK_MODEL;

export const modelForTask = (task: LlmTask): ModelId => MODELS[TASK_MODEL[task]];
