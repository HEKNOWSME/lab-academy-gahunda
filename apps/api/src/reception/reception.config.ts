import { createGoogle } from '@ai-sdk/google';
import { createGroq } from '@ai-sdk/groq';
import type { AiModelDefinition, AiModuleOptions } from '@nestjs/ai';
import type { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';

/** The most one answer may use over all its model calls. */
export const ANSWER_TOKENS = 8_000;

const keys = (config: ConfigService<Env, true>) => ({ gemini: config.get('GEMINI_API_KEY', { infer: true }), groq: config.get('GROQ_API_KEY', { infer: true }) });
export const hasModel = (config: ConfigService<Env, true>): boolean => Object.values(keys(config)).some(Boolean);

export function aiOptions(config: ConfigService<Env, true>): AiModuleOptions {
  const { gemini, groq } = keys(config);
  const models: AiModelDefinition[] = [];
  if (gemini) models.push({ model: createGoogle({ apiKey: gemini })('gemini-flash-lite-latest') });
  if (groq) models.push({ model: createGroq({ apiKey: groq })('openai/gpt-oss-120b') });
  // The package wants a model even when we have none. `hasModel` keeps this one from ever being called.
  const [first = { model: createGoogle({ apiKey: 'none' })('none') }, second] = models;
  return {
    models: second ? { default: { ...first, fallback: 'backup' }, backup: second } : { default: first },
    defaults: {
      // Somebody is waiting: asking another model beats asking the same one again, and after both the rules answer.
      timeout: '8s',
      retry: false,
      maxSteps: 5,
      maxOutputTokens: 1_000,
      temperature: 0.2,
      budget: { maxTokens: ANSWER_TOKENS },
    },
  };
}
