import { Router } from 'express';
import { env } from '../config/env.js';
import { authRouter } from '../modules/auth/auth.routes.js';
import { devicesRouter } from '../modules/devices/device.routes.js';
import { applicationsRouter } from '../modules/applications/application.routes.js';
import { environmentsRouter } from '../modules/environments/environment.routes.js';
import { backupsRouter } from '../modules/backups/backup.routes.js';
import { restoresRouter } from '../modules/restores/restore.routes.js';
import { activitiesRouter } from '../modules/activities/activity.routes.js';
import { aiRouter } from '../modules/ai/ai.routes.js';

export const apiV1Router = Router();

apiV1Router.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'pakto-cloud-backend',
    version: '1.0.0',
    r2Configured: env.isR2Configured,
    aiConfigured: env.AI_PROVIDER !== 'disabled' && Boolean(env.AI_API_KEY),
    timestamp: new Date().toISOString(),
  });
});

apiV1Router.use('/auth', authRouter);
apiV1Router.use('/devices', devicesRouter);
apiV1Router.use('/applications', applicationsRouter);
apiV1Router.use('/environments', environmentsRouter);
apiV1Router.use('/backups', backupsRouter);
apiV1Router.use('/restores', restoresRouter);
apiV1Router.use('/activities', activitiesRouter);
apiV1Router.use('/ai', aiRouter);
