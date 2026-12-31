export type Category = "phone" | "laptop" | "headphones";
export interface Constraints {
  category: Category;
  budget: number | null;
  brand: string | null;
  features: string[];
  payment: string;
}
export interface Product {
  id: string;
  name: string;
  brand: string;
  category: Category;
  variant: string;
  features: string[];
  description: string;
  color: string;
}
export interface Offer {
  id: string;
  productId: string;
  store: string;
  variant: string;
  price: number | null;
  shipping: number | null;
  inStock: boolean;
  coupon: number;
  couponMin: number;
  couponExpiry: string;
  cardDiscount: number;
  card: string;
  cashback: number;
  source: string;
  updatedAt: string;
}
export interface Price {
  payable: number;
  effective: number;
  coupon: number;
  cardDiscount: number;
  cashback: number;
}
export interface Recommendation {
  product: Product;
  offer: Offer;
  price: Price;
  explanation: string;
}
export interface Trace {
  tool: string;
  detail: string;
  elapsed: number;
}
export interface ToolActivity {
  tool: string;
  status: "running" | "success" | "error";
  detail: string;
  elapsed: number;
}
export interface Run {
  constraints: Constraints;
  results: Recommendation[];
  rejected: { offer: Offer; reasons: string[] }[];
  trace: Trace[];
  clarification: string | null;
  elapsed: number;
}
export interface ToolSchema {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}
export interface Message {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  toolCallId?: string;
  toolCalls?: ModelResponse["toolCalls"];
}
export interface ModelResponse {
  status: "not_configured" | "ok";
  message: string;
  toolCalls: { id: string; name: string; arguments: Record<string, unknown> }[];
}
export interface LLMProvider {
  complete(messages: Message[], tools: ToolSchema[]): Promise<ModelResponse>;
}
export class UnconfiguredModel implements LLMProvider {
  async complete(): Promise<ModelResponse> {
    return { status: "not_configured", message: "Model not configured", toolCalls: [] };
  }
}
export type ExecutionMode = "demo" | "agent" | "live" | "live-agent";

export interface LiveListing {
  id: string;
  title: string;
  merchant: string;
  sourceUrl: string;
  fetchedAt: string;
  variant: string | null;
  price: number | null;
  currency: "INR";
  inStock: boolean | null;
  shipping: number | null;
  shippingText: string | null;
  coupon: number | null;
  couponTerms: string | null;
  thumbnail: string | null;
  provider: string;
  verificationStatus: "unverified_live";
  notes: string[];
}

export interface AgentRunMeta {
  requestedMode: ExecutionMode;
  engineUsed:
    | "ollama"
    | "ollama-live"
    | "groq-live"
    | "deterministic"
    | "deterministic-fallback"
    | "live-api"
    | "live-unavailable";
  model: string | null;
  fallbackReason: string | null;
  iterations: number;
  toolCallsCount: number;
  rejectedToolCalls: number;
  promptInjectionFlags: string[];
  warnings: string[];
  modelNote: string | null;
  modelNoteVerified: boolean;
  totalElapsedMs: number;
}

export interface AgentExecutionResult {
  run: Run;
  meta: AgentRunMeta;
  liveListings?: LiveListing[];
  liveStatus?: LiveProviderStatus;
}

export interface OllamaHealth {
  connected: boolean;
  status: "connected" | "model_missing" | "disconnected" | "error";
  baseUrl: string;
  configuredModel: string;
  installedModels: { name: string; sizeBytes: number | null; parameterSize: string | null }[];
  modelAvailable: boolean;
  loadedInVram: boolean;
  vramBytes: number | null;
  contextLength: number | null;
  expiresAt: string | null;
  message: string;
}

export interface OllamaWarmUpResult {
  ok: boolean;
  model: string;
  loadedInVram: boolean;
  durationMs: number;
  expiresAt: string | null;
  message: string;
}

export interface LiveProviderStatus {
  configured: boolean;
  provider: "serpapi-google-shopping-in";
  providerLabel: string;
  envVarName: string;
  status: "not_configured" | "configured_unverified" | "live_verified" | "error";
  freeTierNote: string;
  message: string;
  setupSteps: string[];
}

export interface ProductProvider {
  searchProducts(query: string, constraints: Constraints): Promise<Product[]>;
  getStoreOffers(productId: string): Promise<Offer[]>;
}
