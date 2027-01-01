import { describe, it, expect } from "vitest";
import { DefaultExecutor } from "../../open-sse/executors/default.js";
import { translateRequest } from "../../open-sse/translator/index.js";
import { FORMATS } from "../../open-sse/translator/formats.js";
import { CLAUDE_SYSTEM_PROMPT } from "../../open-sse/config/appConstants.js";

// Anthropic bills a request as Claude Code when it carries the claude-code beta or the
// Claude Code identity prompt. Plan API credits do not cover that, so an API-key request
// with either marker fails with 400 "Your credit balance is too low".
const MODEL = "claude-opus-5-6";
const CC_BETA = "claude-code-20250219";
const API_KEY = { apiKey: "sk-ant-api03-test" };

const headersFor = (provider, credentials) =>
  new DefaultExecutor(provider).buildHeaders(credentials, true, undefined, MODEL, {});
const betaOf = (headers) => headers["Anthropic-Beta"].split(",");
const translate = (source, provider, messages, credentials = API_KEY, extra = {}) =>
  translateRequest(source, FORMATS.CLAUDE, MODEL, { model: MODEL, max_tokens: 16, messages, ...extra }, false, { ...credentials }, provider);
const systemTexts = (body) => (body.system || []).map((block) => block.text);
const USER = { role: "user", content: "hi" };

describe("anthropic API-key requests are not labelled as Claude Code", () => {
  it("does not send the claude-code beta by default", () => {
    const headers = headersFor("anthropic", API_KEY);
    expect(betaOf(headers)).toEqual(["interleaved-thinking-2025-05-14"]);
    expect(headers["x-api-key"]).toBe(API_KEY.apiKey);
  });

  it("forwards the claude-code beta when the client sent it", () => {
    const headers = headersFor("anthropic", { ...API_KEY, rawHeaders: { "anthropic-beta": CC_BETA } });
    expect(betaOf(headers)).toContain(CC_BETA);
  });

  it("omits system when an OpenAI request has none", () => {
    expect(translate(FORMATS.OPENAI, "anthropic", [USER]).system).toBeUndefined();
  });

  it("keeps only the client's system prompt", () => {
    const body = translate(FORMATS.OPENAI, "anthropic", [{ role: "system", content: "Be terse." }, USER]);
    expect(systemTexts(body)).toEqual(["Be terse."]);
  });

  it("keeps an identity prompt the client sent itself", () => {
    const fromOpenAI = translate(FORMATS.OPENAI, "anthropic", [{ role: "system", content: CLAUDE_SYSTEM_PROMPT }, USER]);
    const native = translate(FORMATS.CLAUDE, "anthropic", [USER], API_KEY, { system: [{ type: "text", text: CLAUDE_SYSTEM_PROMPT }] });
    expect(systemTexts(fromOpenAI)).toEqual([CLAUDE_SYSTEM_PROMPT]);
    expect(systemTexts(native)).toEqual([CLAUDE_SYSTEM_PROMPT]);
  });

  it("leaves the claude subscription provider unchanged", () => {
    const oauth = { accessToken: "sk-ant-oat01-test" };
    expect(betaOf(headersFor("claude", oauth))).toContain(CC_BETA);
    expect(systemTexts(translate(FORMATS.OPENAI, "claude", [USER], oauth))).toContain(CLAUDE_SYSTEM_PROMPT);
  });
});
