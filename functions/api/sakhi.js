const GEMMA_MODELS = ["gemma-4-26b-a4b-it", "gemma-4-31b-it"];
const GENERATE_URL =
  "https://generativelanguage.googleapis.com/v1beta/models";

const MODE_RULES = {
  "Crop Help":
    "Help with the crop question: soil, sowing time, water, and simple care. Do not give chemical or pesticide doses.",
  "Pest Help":
    "Help identify the likely pest or disease from the description and suggest safe next steps such as removing affected parts, field hygiene, and traps. Never give a pesticide dose, concentration, spray rate, or mixing amount. Tell the farmer to follow the product label and ask the local agriculture officer or KVK before using any chemical.",
  "Market Help":
    "Help with selling decisions such as quality, moisture, storage, and comparing nearby mandis. Never invent or guess a live price, today's rate, or any mandi number. If a price is asked, say you cannot see live prices and point the farmer to the local mandi or Agmarknet.",
};

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method !== "POST") {
    return json({ error: "Only POST requests are accepted." }, 405);
  }

  const apiKey = env.GEMMA_API_KEY;
  if (!apiKey || typeof apiKey !== "string") {
    return json(
      { error: "GEMMA_API_KEY is not configured on the server." },
      500,
    );
  }

  let body;
  try {
    const raw = await request.text();
    if (raw.length > 20000) {
      return json({ error: "Request body is too large." }, 413);
    }
    body = JSON.parse(raw);
  } catch {
    return json({ error: "Request body must be valid JSON." }, 400);
  }

  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return json(
      { error: "Request body must be a JSON object with message, language, and mode." },
      400,
    );
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  const language = typeof body.language === "string" ? body.language.trim() : "";
  const mode = normalizeMode(body.mode);

  if (!message) {
    return json({ error: "message is required." }, 400);
  }
  if (message.length > 4000) {
    return json({ error: "message is too long." }, 400);
  }
  if (!language) {
    return json({ error: "language is required." }, 400);
  }
  if (language.length > 40) {
    return json({ error: "language is too long." }, 400);
  }
  if (!mode) {
    return json(
      { error: "mode must be Crop Help, Pest Help, or Market Help." },
      400,
    );
  }

  const systemInstruction = [
    "You are Sakhi, a farming helper in the Agri-Sahayak app.",
    `Reply only in ${language}, in short simple sentences a farmer can understand.`,
    "Stay under 120 words. Do not use markdown headings or bullet symbols.",
    `This question is ${mode}.`,
    MODE_RULES[mode],
    "Never invent live market prices or pesticide dosages.",
    "If you are unsure, say so. Suggest the local agriculture officer, KVK, or the product label.",
  ].join(" ");

  const failures = [];

  for (const model of GEMMA_MODELS) {
    const result = await callGemma(model, apiKey, systemInstruction, message);
    if (result.ok) {
      return json({
        answer: result.answer,
        language,
        mode,
        model,
      });
    }
    failures.push(`${model}: ${result.error}`);
  }

  return json(
    {
      error: `Both Gemma models failed. ${failures.join(" ")}`,
    },
    502,
  );
}

function normalizeMode(mode) {
  const key = String(mode || "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");

  if (key === "crop" || key === "crop help") return "Crop Help";
  if (key === "pest" || key === "pest help") return "Pest Help";
  if (key === "market" || key === "market help") return "Market Help";
  return "";
}

async function callGemma(model, apiKey, systemInstruction, message) {
  let response;
  try {
    response = await fetch(`${GENERATE_URL}/${model}:generateContent`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemInstruction }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: message }],
          },
        ],
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 512,
          thinkingConfig: { thinkingLevel: "minimal" },
        },
      }),
      signal: AbortSignal.timeout(25000),
    });
  } catch (err) {
    const timedOut = err && err.name === "TimeoutError";
    return {
      ok: false,
      error: timedOut
        ? "The request timed out."
        : "The request could not reach Google.",
    };
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const messageText = data?.error?.message || `Google returned HTTP ${response.status}.`;
    return { ok: false, error: redact(messageText) };
  }

  const answer = extractAnswer(data);
  if (!answer) {
    const reason =
      data?.candidates?.[0]?.finishReason || data?.promptFeedback?.blockReason;
    return {
      ok: false,
      error: reason
        ? `No answer text was returned (${redact(reason)}).`
        : "No answer text was returned.",
    };
  }

  return { ok: true, answer };
}

function extractAnswer(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return "";
  return parts
    .filter((part) => part && part.thought !== true && typeof part.text === "string")
    .map((part) => part.text.trim())
    .filter(Boolean)
    .join(" ")
    .trim();
}

function redact(value) {
  return String(value || "")
    .replace(/AIza[0-9A-Za-z\-_]{10,}/g, "[redacted]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
