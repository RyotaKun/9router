import { describe, it, expect } from "vitest";
import { AzureExecutor } from "../../open-sse/executors/azure.js";
import { getTargetFormat } from "../../open-sse/services/provider.js";
import { isAzureAnthropicEndpoint } from "../../open-sse/providers/shared.js";

const claude = { apiKey: "test-secret", providerSpecificData: {
  azureEndpoint: "https://sample.services.ai.azure.com/anthropic", deployment: "claude-haiku-5-5",
} };
const claudeSlash = { apiKey: "test-secret", providerSpecificData: {
  azureEndpoint: "https://sample.services.ai.azure.com/anthropic/", deployment: "claude-haiku-5-5",
} };
const foundry = { apiKey: "test-secret", providerSpecificData: {
  azureEndpoint: "https://sample.services.ai.azure.com", deployment: "gpt-6-luna", apiVersion: "2024-10-01-preview",
} };
const aoai = { apiKey: "test-secret", providerSpecificData: {
  azureEndpoint: "https://sample.openai.azure.com", deployment: "gpt-6-luna",
} };
const v1 = { apiKey: "test-secret", providerSpecificData: {
  azureEndpoint: "https://sample.openai.azure.com/openai/v1", deployment: "gpt-6-luna",
} };

describe("Azure Claude (/anthropic) deployments", () => {
  const exec = new AzureExecutor();

  it("detects only an /anthropic endpoint path", () => {
    expect(isAzureAnthropicEndpoint(claude)).toBe(true);
    expect(isAzureAnthropicEndpoint(claudeSlash)).toBe(true);
    for (const c of [foundry, aoai, v1, null, undefined, {}, { providerSpecificData: { azureEndpoint: "not a url" } }]) {
      expect(isAzureAnthropicEndpoint(c)).toBe(false);
    }
    // "anthropic" in the host or a longer segment must not match
    expect(isAzureAnthropicEndpoint({ providerSpecificData: { azureEndpoint: "https://anthropic.example.com/models" } })).toBe(false);
    expect(isAzureAnthropicEndpoint({ providerSpecificData: { azureEndpoint: "https://x.ai.azure.com/not-anthropic-x" } })).toBe(false);
  });

  it("resolves claude target format", () => {
    expect(getTargetFormat("azure", claude)).toBe("claude");
    expect(getTargetFormat("azure", claudeSlash)).toBe("claude");
  });

  it("posts to /v1/messages without an api-version query", () => {
    expect(exec.buildUrl("azure/claude-haiku-5-5", false, 0, claude)).toBe("https://sample.services.ai.azure.com/anthropic/v1/messages");
    expect(exec.buildUrl("azure/claude-haiku-5-5", false, 0, claudeSlash)).toBe("https://sample.services.ai.azure.com/anthropic/v1/messages");
  });

  it("authenticates with x-api-key and anthropic-version only", () => {
    expect(exec.buildHeaders(claude, false)).toEqual({
      "Content-Type": "application/json", "x-api-key": "test-secret", "anthropic-version": "2023-06-01",
    });
    expect(exec.buildHeaders(claude, true).Accept).toBe("text/event-stream");
    const h = exec.buildHeaders(claude, false);
    expect(h.Authorization).toBeUndefined();
    expect(h["api-key"]).toBeUndefined();
  });

  it("keeps the Claude body: max_tokens, tools, thinking untouched; sets deployment as model", () => {
    const body = { model: "azure/claude-haiku-5-5", max_tokens: 20, messages: [{ role: "user", content: "hi" }],
      tools: Array.from({ length: 3 }, (_, i) => ({ name: `t${i}`, input_schema: { type: "object" } })),
      thinking: { type: "enabled", budget_tokens: 1024 } };
    const out = exec.transformRequest("azure/claude-haiku-5-5", body, false, claude);
    expect(out.model).toBe("claude-haiku-5-5");
    expect(out.max_tokens).toBe(20);
    expect(out.max_completion_tokens).toBeUndefined();
    expect(out.reasoning_effort).toBeUndefined();
    expect(out.thinking).toEqual({ type: "enabled", budget_tokens: 1024 });
    expect(out.tools).toHaveLength(3);
  });
});

describe("Azure OpenAI-style deployments are unchanged", () => {
  const exec = new AzureExecutor();

  it("still resolves openai target format", () => {
    for (const c of [foundry, aoai, v1]) expect(getTargetFormat("azure", c)).toBe("openai");
    expect(getTargetFormat("azure")).toBe("openai");
  });

  it("keeps the existing URLs", () => {
    expect(exec.buildUrl("azure/gpt-6-luna", false, 0, foundry)).toBe("https://sample.services.ai.azure.com/chat/completions?api-version=2024-10-01-preview");
    expect(exec.buildUrl("azure/gpt-6-luna", false, 0, aoai)).toBe("https://sample.openai.azure.com/openai/deployments/gpt-6-luna/chat/completions?api-version=2024-10-01-preview");
    expect(exec.buildUrl("azure/gpt-6-luna", false, 0, v1)).toBe("https://sample.openai.azure.com/openai/v1/chat/completions");
  });

  it("keeps api-key + Bearer headers and OpenAI body rewrites", () => {
    const h = exec.buildHeaders(foundry, false);
    expect(h["api-key"]).toBe("test-secret");
    expect(h.Authorization).toBe("Bearer test-secret");
    expect(h["x-api-key"]).toBeUndefined();
    const out = exec.transformRequest("azure/gpt-6-luna", { max_tokens: 20, thinking: { type: "enabled" }, tools: [{ type: "function" }] }, false, foundry);
    expect(out.max_completion_tokens).toBe(20);
    expect(out.max_tokens).toBeUndefined();
    expect(out.thinking).toBeUndefined();
    expect(out.reasoning_effort).toBe("none");
  });
});
