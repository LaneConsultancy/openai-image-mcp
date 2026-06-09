#!/usr/bin/env node
/*
 * openai-image-mcp — zero-dependency MCP stdio server
 * Exposes one tool, `generate_image`, that calls OpenAI's image API
 * (gpt-image-2 by default), saves the PNG to the workspace, and returns
 * both the saved file path and the image inline.
 *
 * Auth: reads OPENAI_API_KEY from the environment. No key is stored in this file.
 * Requires Node 18+ (uses global fetch). No npm install needed.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const API_KEY = process.env.OPENAI_API_KEY || '';
const MODEL = process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2';
const API_URL = 'https://api.openai.com/v1/images/generations';

function log(...a) { process.stderr.write('[openai-image-mcp] ' + a.join(' ') + '\n'); }
function send(msg) { process.stdout.write(JSON.stringify(msg) + '\n'); }
function ok(id, result) { send({ jsonrpc: '2.0', id, result }); }
function err(id, code, message) { send({ jsonrpc: '2.0', id, error: { code, message } }); }

const TOOLS = [{
  name: 'generate_image',
  description: 'Generate an image from a text prompt using OpenAI (gpt-image-2). Saves a PNG into the workspace (./generated-images/ by default) and returns the file path plus the image inline. Use for hero images, illustrations, mockups, social graphics, etc.',
  inputSchema: {
    type: 'object',
    properties: {
      prompt: { type: 'string', description: 'Detailed text description of the image to generate.' },
      size: { type: 'string', enum: ['1024x1024', '1536x1024', '1024x1536', 'auto'], description: 'Image dimensions. 1536x1024 = landscape, 1024x1536 = portrait. Default 1024x1024.' },
      quality: { type: 'string', enum: ['low', 'medium', 'high', 'auto'], description: 'Render quality. Default high.' },
      output_path: { type: 'string', description: 'Optional path to save the PNG (e.g. ./public/hero.png). Defaults to ./generated-images/image-<timestamp>.png' },
      n: { type: 'integer', minimum: 1, maximum: 4, description: 'Number of images to generate (default 1).' }
    },
    required: ['prompt']
  }
}];

async function generateImage(args) {
  if (!API_KEY) throw new Error('OPENAI_API_KEY is not set in the environment. Add it to the cloud environment’s Environment variables.');
  const prompt = (args.prompt || '').trim();
  if (!prompt) throw new Error('prompt is required.');

  const body = {
    model: MODEL,
    prompt,
    n: Math.min(Math.max(parseInt(args.n, 10) || 1, 1), 4),
    size: args.size || '1024x1024',
    quality: args.quality || 'high'
  };

  const resp = await fetch(API_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  if (!resp.ok) {
    const t = await resp.text().catch(() => '');
    throw new Error(`OpenAI API error ${resp.status}: ${t.slice(0, 600)}`);
  }

  const data = await resp.json();
  const items = Array.isArray(data.data) ? data.data : [];
  if (!items.length) throw new Error('OpenAI returned no image data.');

  const single = items.length === 1 && args.output_path;
  const outDir = args.output_path
    ? path.dirname(path.resolve(args.output_path))
    : path.resolve(process.cwd(), 'generated-images');
  fs.mkdirSync(outDir, { recursive: true });

  const saved = [];
  const content = [];
  let idx = 0;
  for (const it of items) {
    const b64 = it.b64_json;
    if (!b64) continue;
    let file;
    if (single) {
      file = path.resolve(args.output_path);
    } else {
      const base = args.output_path
        ? path.basename(args.output_path).replace(/\.png$/i, '')
        : 'image';
      file = path.join(outDir, `${base}-${Date.now()}-${idx}.png`);
    }
    fs.writeFileSync(file, Buffer.from(b64, 'base64'));
    saved.push(file);
    content.push({ type: 'image', data: b64, mimeType: 'image/png' });
    idx++;
  }

  content.unshift({ type: 'text', text: `Generated ${saved.length} image(s) with ${MODEL}.\nSaved to:\n${saved.join('\n')}` });
  return { content };
}

async function handle(msg) {
  const { id, method, params } = msg;
  switch (method) {
    case 'initialize':
      ok(id, {
        protocolVersion: (params && params.protocolVersion) || '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'openai-image', version: '1.0.0' }
      });
      break;
    case 'notifications/initialized':
    case 'initialized':
      break; // notification, no response
    case 'ping':
      ok(id, {});
      break;
    case 'tools/list':
      ok(id, { tools: TOOLS });
      break;
    case 'tools/call': {
      const name = params && params.name;
      const args = (params && params.arguments) || {};
      if (name !== 'generate_image') { err(id, -32602, `Unknown tool: ${name}`); break; }
      try {
        ok(id, await generateImage(args));
      } catch (e) {
        // Surface tool errors to the model rather than crashing the transport.
        ok(id, { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true });
      }
      break;
    }
    default:
      if (id !== undefined && id !== null) err(id, -32601, `Method not found: ${method}`);
  }
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buf += chunk;
  let nl;
  while ((nl = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, nl).trim();
    buf = buf.slice(nl + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch (e) { log('parse error:', e.message); continue; }
    handle(msg).catch((e) => log('handle error:', e.message));
  }
});
process.stdin.on('end', () => process.exit(0));

log(`ready (model=${MODEL}, key=${API_KEY ? 'set' : 'MISSING'})`);
