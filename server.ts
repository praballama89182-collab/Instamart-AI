import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_VOICES = new Set(['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir']);

// Live API (BidiGenerateContent) requires v1beta on @google/genai >= 3.0.0.
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const VOICE_TOOLS: FunctionDeclaration[] = [
  {
    name: 'switch_tab',
    description:
      'Switch the active dashboard tab and optionally a specific sub-view inside that tab.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        tab: {
          type: Type.STRING,
          enum: ['overview', 'product', 'insights', 'mom', 'trends', 'inventory', 'growth'],
          description:
            'Target dashboard tab: overview, product (Product Analysis), insights (Campaigns Insights), mom (MoM Analytics), trends (Trends), inventory (Inventory), or growth (Growth Matrix).',
        },
        subView: {
          type: Type.STRING,
          description:
            'Optional sub-view inside the target tab. product: PRODUCT_CATEGORY | PRODUCT_SUBTYPE | PRODUCT_NAME | L2_CATEGORY | AREA. insights: campaigns | adTypes | hierarchy | cannibalization. mom: PRODUCT_CATEGORY | PRODUCT_SUBTYPE | PRODUCT_NAME | CAMPAIGN_NAME | Ad Type Combined | L1_CATEGORY | L2_CATEGORY | CITY. trends: daily | mtd | weekly | dow. inventory: forecastSku | forecastCategory | forecastSubType | forecastCity | forecastZone | atRisk | facility | l1 | l2 | storage. growth: PRODUCT_CATEGORY | PRODUCT_SUBTYPE | PRODUCT_NAME | CAMPAIGN_NAME | CITY.',
        },
      },
      required: ['tab'],
    },
  },
  {
    name: 'query_workspace_data',
    description:
      'Look up exact metrics for ANY product, SKU, keyword, campaign, ad property/match type, city, zone, trend date, MoM delta, or inventory item in the uploaded Instamart reports. Call this whenever the user asks a specific metric question not already fully shown in the summary context.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        domain: {
          type: Type.STRING,
          enum: [
            'overview',
            'products',
            'campaigns',
            'keywords',
            'mom',
            'trends',
            'inventory',
            'growth',
          ],
          description: 'Which analytics domain to search.',
        },
        search: {
          type: Type.STRING,
          description:
            'Optional filter term such as a product name, keyword, campaign name, ad property (e.g. Guaranteed Top Slot), city, zone, or SKU code.',
        },
        month: {
          type: Type.STRING,
          description: 'Optional month filter such as "ALL", "2026-11", or month name.',
        },
        limit: {
          type: Type.INTEGER,
          description: 'Max rows to return (default 10, max 20).',
        },
      },
      required: ['domain'],
    },
  },
  {
    name: 'set_filters',
    description:
      'Change the global month filter or attribution mode (total, 7d, 14d) across the dashboard.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        month: {
          type: Type.STRING,
          description:
            'Target month such as "ALL", "2026-03", or a month name like "March".',
        },
        attributionMode: {
          type: Type.STRING,
          enum: ['total', '7d', '14d'],
          description: 'Ad attribution window.',
        },
      },
    },
  },
  {
    name: 'download_report',
    description:
      'Download a formatted Excel (.xlsx) workbook for the Consolidated Master report, a specific tab, or the currently open tab.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        report: {
          type: Type.STRING,
          enum: [
            'master',
            'overview',
            'product',
            'insights',
            'mom',
            'trends',
            'inventory',
            'growth',
            'current',
          ],
          description:
            'Which Excel workbook to download: master (Consolidated Master), overview, product, insights, mom, trends, inventory, growth, or current (active tab).',
        },
      },
      required: ['report'],
    },
  },
  {
    name: 'trigger_upload_action',
    description:
      'Load sample Instamart CSVs or open the Ad, Sales, or Inventory file upload picker/drawer (useful before upload or when adding more reports).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          enum: [
            'load_sample',
            'open_ad_upload',
            'open_sales_upload',
            'open_inventory_upload',
            'toggle_upload_drawer',
          ],
          description: 'The upload or onboarding action to trigger in the UI.',
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'control_trend_hover_voice',
    description:
      'Enable or disable spoken voice readout while the user hovers across bars and points in the Trends charts.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        enabled: {
          type: Type.BOOLEAN,
          description: 'True to speak trend metrics on hover, false to mute hover narration.',
        },
      },
      required: ['enabled'],
    },
  },
];

function buildSystemInstruction(contextSummary?: string, hoverSummary?: string): string {
  const base = [
    'You are the live voice analyst for Instamart AI Merger, a Swiggy Instamart analytics platform.',
    'Keep spoken answers crisp, natural, concise (1 to 3 sentences unless asked for detail), and grounded strictly in the live workspace data provided below.',
    'Before files are uploaded, guide the user warmly: explain they can upload up to 5 Ad Campaign reports (CSV/Excel), 5 Overall Sales reports (first tab of .xlsx), and 1 Inventory snapshot, or ask you to load the built-in sample dataset or open any upload picker.',
    'Use your function tools immediately whenever the user asks to query specific metrics (query_workspace_data), shift tabs or sub-views (switch_tab), change months or attribution mode (set_filters), load sample data or open uploads (trigger_upload_action), toggle trend hover narration, or download any Excel (.xlsx) report.',
    'Never invent numbers or pretend a report is downloaded if the tool returns that required data is missing.',
    'Currency is Indian Rupees (₹). Format spoken amounts clearly (e.g. "42.5 thousand rupees" or "1.8 lakh rupees") and ROAS like "3.4 x".',
  ].join(' ');

  const parts = [base];
  if (contextSummary && contextSummary.trim()) {
    parts.push(`LIVE WORKSPACE CONTEXT:\n${contextSummary.trim().slice(0, 9000)}`);
  }
  if (hoverSummary && hoverSummary.trim()) {
    parts.push(`CURRENTLY HOVERED TREND POINT:\n${hoverSummary.trim().slice(0, 800)}`);
  }
  return parts.join('\n\n');
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    const key = process.env.GEMINI_API_KEY?.trim() || '';
    res.json({
      ok: true,
      hasApiKey: Boolean(key && key !== 'MY_GEMINI_API_KEY'),
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/api/live',
    maxPayload: 2 * 1024 * 1024,
  });

  wss.on('connection', (clientWs, req) => {
    const origin = req.headers.origin;
    if (origin) {
      try {
        const originHost = new URL(origin).host;
        const expectedHost = String(
          req.headers['x-forwarded-host'] || req.headers.host || ''
        )
          .split(',')[0]
          .trim();
        const isLocal =
          originHost.startsWith('localhost:') ||
          originHost.startsWith('127.0.0.1:');
        if (expectedHost && originHost !== expectedHost && !isLocal) {
          clientWs.close(1008, 'Origin not allowed');
          return;
        }
      } catch {
        clientWs.close(1008, 'Invalid origin');
        return;
      }
    }

    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let isConnecting = false;
    let isClosed = false;
    let currentContext = '';
    let currentHover = '';

    const closeAll = () => {
      isClosed = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // Ignore close errors
        }
        liveSession = null;
      }
    };

    const connectToGeminiLive = async (voiceName: string, initialContext: string) => {
      if (isClosed || isConnecting || liveSession) return;
      const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
        sendJson(clientWs, {
          type: 'error',
          message:
            'GEMINI_API_KEY is missing. Please add your Gemini API key in Settings > Secrets.',
        });
        return;
      }

      isConnecting = true;
      currentContext = initialContext;
      const chosenVoice = ALLOWED_VOICES.has(voiceName) ? voiceName : 'Zephyr';

      try {
        const session = await liveAi.live.connect({
          model: 'gemini-4-live',
          config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: chosenVoice },
              },
            },
            tools: [{ functionDeclarations: VOICE_TOOLS }],
            systemInstruction: buildSystemInstruction(currentContext, currentHover),
          },
          callbacks: {
            onopen: () => {
              sendJson(clientWs, { type: 'ready', voiceName: chosenVoice });
            },
            onmessage: (message: LiveServerMessage) => {
              if (isClosed) return;
              const sc = message.serverContent;
              if (sc?.inputTranscription?.text) {
                sendJson(clientWs, {
                  type: 'input_transcript',
                  text: sc.inputTranscription.text,
                });
              }
              if (sc?.outputTranscription?.text) {
                sendJson(clientWs, {
                  type: 'output_transcript',
                  text: sc.outputTranscription.text,
                });
              }
              for (const part of sc?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  sendJson(clientWs, {
                    type: 'audio',
                    data: part.inlineData.data,
                  });
                }
              }
              if (sc?.interrupted) {
                sendJson(clientWs, { type: 'interrupted' });
              }
              if (sc?.turnComplete) {
                sendJson(clientWs, { type: 'turn_complete' });
              }
              const calls = message.toolCall?.functionCalls;
              if (calls && calls.length > 0) {
                sendJson(clientWs, {
                  type: 'tool_call',
                  calls: calls.map((c) => ({
                    id: c.id || '',
                    name: c.name || '',
                    args: c.args || {},
                  })),
                });
              }
            },
            onerror: (err: unknown) => {
              const msg =
                err instanceof Error
                  ? err.message
                  : typeof err === 'object' && err !== null && 'message' in err
                  ? String((err as { message: unknown }).message)
                  : 'Gemini Live session encountered an error.';
              sendJson(clientWs, { type: 'error', message: msg });
            },
            onclose: (evt: unknown) => {
              const reason =
                typeof evt === 'object' && evt !== null && 'reason' in evt
                  ? String((evt as { reason: unknown }).reason || '')
                  : '';
              if (!isClosed) {
                sendJson(clientWs, { type: 'session_closed', reason });
              }
              liveSession = null;
            },
          },
        });

        if (isClosed) {
          session.close();
          return;
        }
        liveSession = session;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to connect to Gemini Live API.';
        sendJson(clientWs, { type: 'error', message: msg });
      } finally {
        isConnecting = false;
      }
    };

    clientWs.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        const text = typeof raw === 'string' ? raw : raw.toString('utf8');
        msg = JSON.parse(text) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'init') {
        const voiceName = typeof msg.voiceName === 'string' ? msg.voiceName : 'Zephyr';
        const contextSummary =
          typeof msg.contextSummary === 'string' ? msg.contextSummary : '';
        void connectToGeminiLive(voiceName, contextSummary);
        return;
      }

      if (!liveSession) return;

      if (type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
        liveSession.sendRealtimeInput({
          audio: {
            data: msg.data,
            mimeType: 'audio/pcm;rate=16000',
          },
        });
        return;
      }

      if (type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
        liveSession.sendRealtimeInput({
          text: msg.text.trim().slice(0, 2000),
        });
        return;
      }

      if (type === 'context_update' && typeof msg.contextSummary === 'string') {
        currentContext = msg.contextSummary;
        liveSession.sendContextUpdate({
          systemInstruction: buildSystemInstruction(currentContext, currentHover),
        });
        return;
      }

      if (type === 'hover_trend' && typeof msg.pointSummary === 'string') {
        currentHover = msg.pointSummary;
        liveSession.sendContextUpdate({
          systemInstruction: buildSystemInstruction(currentContext, currentHover),
        });
        if (msg.narrate === true && currentHover.trim()) {
          liveSession.sendRealtimeInput({
            text: `The user hovered over this trend data point: ${currentHover.trim()}. Read out the key numbers concisely in one natural spoken sentence (under 18 words).`,
          });
        }
        return;
      }

      if (type === 'tool_result' && Array.isArray(msg.responses)) {
        const functionResponses = msg.responses
          .filter(
            (r): r is { id: string; name: string; response: Record<string, unknown> } =>
              typeof r === 'object' &&
              r !== null &&
              typeof (r as { name?: unknown }).name === 'string'
          )
          .map((r) => ({
            id: String(r.id || ''),
            name: r.name,
            response: r.response || { ok: true },
          }));
        if (functionResponses.length > 0) {
          liveSession.sendToolResponse({ functionResponses });
        }
      }
    });

    clientWs.on('close', closeAll);
    clientWs.on('error', closeAll);
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Instamart AI Merger server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
