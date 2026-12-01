import type { ProviderName } from "../utils/aiQueue";

export interface ExternalProviderConfig {
  providerKey: ProviderName;
  name: string;
  apiKey?: string;
  url: string;
  models: string[];
}
