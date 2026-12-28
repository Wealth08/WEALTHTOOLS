import type { Request, Response } from 'express';
import { createApp } from '../server.js';

let cachedAppPromise: ReturnType<typeof createApp> | null = null;

function getApp() {
  if (!cachedAppPromise) {
    cachedAppPromise = createApp({ mountFrontend: false }).catch((err) => {
      cachedAppPromise = null;
      throw err;
    });
  }
  return cachedAppPromise;
}

export default async function handler(req: Request, res: Response) {
  const app = await getApp();
  return app(req, res);
}