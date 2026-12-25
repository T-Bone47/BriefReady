import 'dotenv/config';
import { createApp } from './app.js';

const rawPort = Number(process.env.PORT);
const port = Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 3001;

const server = createApp().listen(port, '0.0.0.0', () => {
  console.log(`BriefReady API listening on port ${port}`);
});

function shutdown(signal: string) {
  console.log(`Received ${signal}; shutting down BriefReady API cleanly.`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
