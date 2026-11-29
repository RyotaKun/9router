// Azure OpenAI TTS — model format: "deployment" or "deployment/voice"
import { Buffer } from "node:buffer";
import { proxyAwareFetch } from "../../utils/proxyFetch.js";

const DEFAULT_AZURE_TTS_API_VERSION = "2025-03-01-preview";
const DEFAULT_TTS_MODEL = "gpt-4o-mini-tts";
const DEFAULT_VOICE = "alloy";

function buildAzureTtsUrl(deployment, cfg) {
  if (!cfg.azureEndpoint) {
    throw new Error("Azure TTS connection requires azureEndpoint");
  }
  const url = new URL(cfg.azureEndpoint);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new Error("Azure TTS endpoint must be an HTTPS URL without credentials, query or fragment");
  }
  // Foundry resource host -> Azure OpenAI deployment endpoint.
  url.hostname = url.hostname.replace(/\.services\.ai\.azure\.com$/, ".cognitiveservices.azure.com");
  const path = url.pathname.replace(/\/+$/, "");
  if (path === "/openai/v1") {
    url.pathname = `${path}/audio/speech`;
  } else if (!path || path === "/") {
    url.pathname = `/openai/deployments/${encodeURIComponent(deployment)}/audio/speech`;
    url.searchParams.set("api-version", cfg.apiVersion || DEFAULT_AZURE_TTS_API_VERSION);
  } else {
    throw new Error("Azure TTS endpoint must be a resource root or /openai/v1");
  }
  return url.toString();
}

export default {
  async synthesize(text, model, credentials, responseFormat = "mp3", { language } = {}) {
    if (!credentials?.apiKey) {
      throw new Error("Azure TTS connection requires an API key");
    }
    const cfg = credentials?.providerSpecificData || {};

    let ttsModel = cfg.deployment || DEFAULT_TTS_MODEL;
    let voice = DEFAULT_VOICE;
    if (model) {
      const parts = String(model).split("/").filter(Boolean);
      if (parts.length >= 2) {
        ttsModel = cfg.deployment || parts[0];
        voice = parts.slice(1).join("/");
      } else if (parts.length === 1) {
        ttsModel = cfg.deployment || parts[0];
      }
    }

    const endpointUrl = buildAzureTtsUrl(ttsModel, cfg);
    const headers = {
      "Content-Type": "application/json",
      "api-key": credentials.apiKey,
    };
    if (cfg.organization) {
      headers["OpenAI-Organization"] = cfg.organization;
    }

    const upstreamFormat = responseFormat === "json" ? "mp3" : (responseFormat || "mp3");
    const requestBody = {
      model: ttsModel,
      voice,
      input: text,
      response_format: upstreamFormat,
    };
    if (language && ttsModel.includes("gpt-4o-mini-tts")) {
      requestBody.instructions = `Speak in ${language}.`;
    }
    const res = await proxyAwareFetch(endpointUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(requestBody),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err?.error?.message || `Azure TTS failed: ${res.status}`);
    }

    const buf = await res.arrayBuffer();
    return { base64: Buffer.from(buf).toString("base64"), format: upstreamFormat };
  },
};
