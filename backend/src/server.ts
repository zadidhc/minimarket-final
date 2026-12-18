import { createApp } from './app.js';
import { env } from './config/env.js';
import { disconnectPrismaClient } from './shared/infrastructure/prisma/prismaClient.js';

const app = createApp();

const server = app.listen(env.port, '0.0.0.0', () => {
  console.log(`[${env.serviceName}] escuchando en http://0.0.0.0:${env.port} (${env.nodeEnv})`);
});

const shutdown = (signal: string): void => {
  console.log(`Recibida señal ${signal}, cerrando servidor HTTP...`);
  server.close((err) => {
    void disconnectPrismaClient().finally(() => {
      if (err) {
        console.error('Error al cerrar el servidor HTTP:', err);
        process.exit(1);
      }
      process.exit(0);
    });
  });
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
