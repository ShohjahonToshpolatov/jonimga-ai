import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "path";
import fs from "fs";
import multer from "multer";
// @ts-ignore
import pdf from "pdf-parse/lib/pdf-parse.js";
import mammoth from "mammoth";

dotenv.config();

const app = express();
const port = Number(process.env.PORT || 3001);
app.use(cors({ origin: process.env.CLIENT_ORIGIN?.split(",") || true }));
app.use(express.json({ limit: "20mb" }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024, files: 5 }
});

type Msg = { role: "user" | "assistant"; content: string };
type Attachment = { name: string; mimeType: string; data: string };

const providerOrder = (process.env.PROVIDER_ORDER || "gemini,openrouter,groq")
  .split(",").map(s => s.trim().toLowerCase()).filter(Boolean);

const configs = {
  gemini: {
    key: () => process.env.GEMINI_API_KEY,
    model: () => process.env.GEMINI_MODEL || "gemini-2.5-flash"
  },
  openrouter: {
    key: () => process.env.OPENROUTER_API_KEY,
    model: () => process.env.OPENROUTER_MODEL || "openai/gpt-4o-mini"
  },
  groq: {
    key: () => process.env.GROQ_API_KEY,
    model: () => process.env.GROQ_MODEL || "llama-3.3-70b-versatile"
  }
};

function shouldFallback(status: number, message: string) {
  const m = message.toLowerCase();
  if ([401, 403].includes(status) || m.includes("invalid api key") || m.includes("unauthorized")) return false;
  return [408, 413, 429, 500, 502, 503, 504].includes(status) ||
    /quota|rate.?limit|overloaded|temporar|capacity|timeout|resource_exhausted/.test(m);
}

async function callGemini(messages: Msg[], attachments: Attachment[]) {
  const key = configs.gemini.key();
  if (!key) throw Object.assign(new Error("Gemini API key sozlanmagan."), { status: 401 });
  const system = "You are Jonimga AI, a helpful assistant. Reply in the user's language, usually Uzbek. Be clear and accurate.";
  const contents: any[] = messages.map(m => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }]
  }));
  const last = contents[contents.length - 1];
  if (attachments.length && last) {
    for (const a of attachments) {
      if (a.mimeType.startsWith("image/")) {
        last.parts.push({ inline_data: { mime_type: a.mimeType, data: a.data } });
      } else if (a.mimeType === "text/plain") {
        last.parts.push({ text: `\n\n[File: ${a.name}]\n${Buffer.from(a.data, "base64").toString("utf8")}` });
      }
    }
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${configs.gemini.model()}:generateContent?key=${key}`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: system }] },
      contents,
      generationConfig: { temperature: 0.7, maxOutputTokens: 2048 }
    })
  });
  const data: any = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error?.message || `Gemini error ${response.status}`), { status: response.status });
  const answer = data.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("").trim();
  if (!answer) throw Object.assign(new Error("Gemini javob qaytarmadi."), { status: 503 });
  return answer;
}

async function callOpenAICompatible(provider: "openrouter" | "groq", messages: Msg[], attachments: Attachment[]) {
  const cfg = configs[provider];
  const key = cfg.key();
  if (!key) throw Object.assign(new Error(`${provider} API key sozlanmagan.`), { status: 401 });
  const endpoint = provider === "openrouter"
    ? "https://openrouter.ai/api/v1/chat/completions"
    : "https://api.groq.com/openai/v1/chat/completions";

  const formatted: any[] = [
    { role: "system", content: "You are Jonimga AI. Reply in the user's language, usually Uzbek. Be clear and accurate." },
    ...messages.map((m, i) => {
      if (m.role === "user" && i === messages.length - 1 && attachments.length) {
        const parts: any[] = [{ type: "text", text: m.content }];
        for (const a of attachments) {
          if (a.mimeType.startsWith("image/")) {
            parts.push({ type: "image_url", image_url: { url: `data:${a.mimeType};base64,${a.data}` } });
          } else if (a.mimeType === "text/plain") {
            parts[0].text += `\n\n[File: ${a.name}]\n${Buffer.from(a.data, "base64").toString("utf8")}`;
          }
        }
        return { role: m.role, content: parts };
      }
      return { role: m.role, content: m.content };
    })
  ];

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${key}`
  };
  if (provider === "openrouter") {
    headers["HTTP-Referer"] = process.env.APP_URL || "http://localhost:5173";
    headers["X-Title"] = "Jonimga AI";
  }
  const response = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: cfg.model(),
      messages: formatted,
      temperature: 0.7,
      max_tokens: 2048
    })
  });
  const data: any = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error?.message || `${provider} error ${response.status}`), { status: response.status });
  const answer = data.choices?.[0]?.message?.content;
  if (typeof answer !== "string" || !answer.trim()) throw Object.assign(new Error(`${provider} javob qaytarmadi.`), { status: 503 });
  return answer.trim();
}

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    providers: {
      gemini: Boolean(configs.gemini.key()),
      openrouter: Boolean(configs.openrouter.key()),
      groq: Boolean(configs.groq.key())
    }
  });
});

app.post("/api/chat", upload.array("files", 5), async (req, res) => {
  try {
    const messages = JSON.parse(String(req.body.messages || "[]")) as Msg[];
    if (!Array.isArray(messages) || !messages.length) return res.status(400).json({ error: "Xabar topilmadi." });
    if (messages.length > 30) return res.status(400).json({ error: "Suhbat juda uzun. Yangi chat oching." });

    const files = (req.files as Express.Multer.File[] || []);
    const attachments: Attachment[] = [];
    for (const f of files) {
      if (f.mimetype.startsWith("image/")) {
        attachments.push({ name: f.originalname, mimeType: f.mimetype, data: f.buffer.toString("base64") });
      } else if (f.mimetype === "application/pdf") {
        // pdf-parse (pdf.js v1.10.100) mishandles pooled Buffers with a non-zero
        // byteOffset — once the http server is loaded (i.e. in the real app),
        // multer's small-file buffers come from the pool and pdf.js reads them
        // at the wrong offset ("bad XRef entry"). A fresh Uint8Array copy has
        // byteOffset 0 and parses correctly.
        const parsed = await pdf(new Uint8Array(f.buffer));
        attachments.push({ name: f.originalname, mimeType: "text/plain", data: Buffer.from(parsed.text.slice(0, 45000)).toString("base64") });
      } else if (f.mimetype.includes("wordprocessingml")) {
        const parsed = await mammoth.extractRawText({ buffer: f.buffer });
        attachments.push({ name: f.originalname, mimeType: "text/plain", data: Buffer.from(parsed.value.slice(0, 45000)).toString("base64") });
      } else if (f.mimetype === "text/plain" || /\.(txt|md|csv)$/i.test(f.originalname)) {
        attachments.push({ name: f.originalname, mimeType: "text/plain", data: Buffer.from(f.buffer.toString("utf8").slice(0, 45000)).toString("base64") });
      } else {
        return res.status(415).json({ error: `${f.originalname}: bu fayl turi qo'llab-quvvatlanmaydi.` });
      }
    }

    const available = providerOrder.filter((p): p is "gemini" | "openrouter" | "groq" =>
      ["gemini", "openrouter", "groq"].includes(p) && Boolean(configs[p as keyof typeof configs].key())
    );
    if (!available.length) return res.status(503).json({ error: "API key topilmadi. server/.env faylini sozlang." });

    const errors: string[] = [];
    for (const provider of available) {
      try {
        const answer = provider === "gemini"
          ? await callGemini(messages, attachments)
          : await callOpenAICompatible(provider, messages, attachments);
        return res.json({ answer, provider });
      } catch (e: any) {
        const status = Number(e.status || 500);
        errors.push(`${provider}: ${e.message}`);
        if (!shouldFallback(status, e.message) && !(attachments.some(a => a.mimeType.startsWith("image/")) && status === 400)) {
          return res.status(status >= 400 && status < 600 ? status : 500).json({ error: e.message, provider });
        }
      }
    }
    return res.status(503).json({ error: "Barcha sozlangan AI provayderlar vaqtincha ishlamadi. " + errors.join(" | ") });
  } catch (e: any) {
    console.error("Chat request error:", e?.message || e);
    return res.status(500).json({ error: "Serverda xatolik yuz berdi. Fayl hajmi yoki formatini tekshiring." });
  }
});

const distPath = path.resolve(process.cwd(), "dist");
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get("*", (_req, res) => res.sendFile(path.join(distPath, "index.html")));
}

// On Vercel the app is exported as a serverless function (see api/index.ts),
// so don't start a listening server there. Locally (npm run dev / npm run start)
// everything works exactly as before.
if (!process.env.VERCEL) {
  app.listen(port, () => console.log(`Jonimga AI server: http://localhost:${port}`));
}

export default app;
