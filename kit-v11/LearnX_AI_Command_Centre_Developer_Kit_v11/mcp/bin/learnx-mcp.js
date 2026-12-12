#!/usr/bin/env node
// LearnX AI Command Centre — MCP server over stdio.
//   LEARNX_USER=admin|principal|priya|rao|parent|visitor   (in production: the LearnX session / OAuth token)
//   LEARNX_AUDIENCE=staff|visitor
//   LEARNX_APPROVAL_PORT=8787  → also serve the LearnX approval pages (+ Canvas + API) from this process
//   LEARNX_APPROVAL_BASE=https://erp.school.example  → where approval links point
import { createApp } from '../../engine/src/app.js';
import { createServer } from '../../engine/src/server.js';
import { createMcpServer } from '../src/mcp-server.js';
import { serveStdio } from '../src/stdio.js';

const app = createApp({ start: '2026-11-17T04:50:00Z', liveClock: true });
let base = process.env.LEARNX_APPROVAL_BASE ?? 'http://localhost:8787';
if (process.env.LEARNX_APPROVAL_PORT) {
  const port = Number(process.env.LEARNX_APPROVAL_PORT);
  createServer(app).listen(port, () => process.stderr.write(`LearnX approval pages + Canvas on http://localhost:${port}\n`));
  base = process.env.LEARNX_APPROVAL_BASE ?? `http://localhost:${port}`;
}
const audience = process.env.LEARNX_AUDIENCE ?? (process.env.LEARNX_USER === 'visitor' ? 'visitor' : 'staff');
const mcp = createMcpServer({ app, userKey: process.env.LEARNX_USER ?? (audience === 'visitor' ? 'visitor' : 'admin'), audience, approvalBaseUrl: base });
serveStdio(mcp);
process.stderr.write(`LearnX MCP server (stdio) ready · user ${process.env.LEARNX_USER ?? 'admin'} · ${audience}\n`);
