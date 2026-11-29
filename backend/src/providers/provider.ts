export type ProviderMessageRole = "system" | "user" | "model";

export interface ProviderMessage {
  role: ProviderMessageRole;
  content: string;
}

export interface LLMProvider {
  generateStream(
    messages: ProviderMessage[],
    onDelta: (delta: string) => void,
    signal: AbortSignal
  ): Promise<string>;
}
