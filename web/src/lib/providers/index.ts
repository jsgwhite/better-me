// Server-only: both adapters are.
import "server-only";
import type { ProviderId } from "../model-pricing";
import type { Provider } from "./types";
import { anthropicProvider } from "./anthropic-provider";
import { googleProvider } from "./google-provider";

export type { Provider, ProviderCallOptions, ProviderResult } from "./types";

/**
 * The whole point of the abstraction, in one object: adding a provider is
 * writing an adapter that satisfies `Provider` and adding one line here.
 * `model.ts` never imports an adapter directly.
 */
const PROVIDERS: Record<ProviderId, Provider> = {
  anthropic: anthropicProvider,
  google: googleProvider,
};

export function providerFor(id: ProviderId): Provider {
  return PROVIDERS[id];
}
