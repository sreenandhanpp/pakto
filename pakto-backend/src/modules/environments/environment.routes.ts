import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { Errors } from '../../utils/errors.js';
import { asyncHandler } from '../../utils/http.js';
import { EnvironmentModel } from './environment.model.js';

const syncEnvsSchema = z.object({
  deviceId: z.string().min(1).max(128),
  environments: z.array(
    z.object({
      environmentName: z.string().min(1).max(150),
      environmentType: z.string().min(1).max(64),
      runtime: z.enum(['node', 'python', 'java', 'other']),
      runtimeVersion: z.string().min(1).max(64),
      installationPath: z.string().max(512).default(''),
      projectName: z.string().max(150).optional(),
      manifest: z.record(z.unknown()).default({}),
      configurationMetadata: z.record(z.unknown()).default({}),
    })
  ).max(500),
});

export const environmentsRouter = Router();
environmentsRouter.use(requireAuth);

environmentsRouter.post(
  '/sync',
  validateBody(syncEnvsSchema),
  asyncHandler(async (req, res) => {
    const userId = req.auth!.userId;
    const { deviceId, environments } = req.body;

    const ops = environments.map((envItem: Record<string, unknown>) => ({
      updateOne: {
        filter: {
          userId,
          deviceId,
          runtime: envItem.runtime,
          environmentName: envItem.environmentName,
        },
        update: { $set: { ...envItem, userId, deviceId } },
        upsert: true,
      },
    }));

    if (ops.length > 0) {
      await EnvironmentModel.bulkWrite(ops, { ordered: false });
    }
    res.json({ syncedCount: environments.length, deviceId });
  })
);

environmentsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter: Record<string, unknown> = { userId: req.auth!.userId };
    if (typeof req.query.deviceId === 'string') filter.deviceId = req.query.deviceId;
    if (typeof req.query.runtime === 'string') filter.runtime = req.query.runtime;
    const items = await EnvironmentModel.find(filter).sort({ runtime: 1, environmentName: 1 });
    res.json({ items });
  })
);

// Route ordering: differentiate environmentId vs deviceId cleanly via lookup
environmentsRouter.get(
  '/:idOrDevice',
  asyncHandler(async (req, res) => {
    const userId = req.auth!.userId;
    const param = req.params.idOrDevice;
    if (/^[0-9a-fA-F]{24}$/.test(param)) {
      const envDoc = await EnvironmentModel.findOne({ _id: param, userId });
      if (!envDoc) throw Errors.notFound('Environment not found');
      res.json(envDoc);
      return;
    }
    const items = await EnvironmentModel.find({ userId, deviceId: param }).sort({ runtime: 1 });
    res.json({ deviceId: param, items });
  })
);

environmentsRouter.delete(
  '/:environmentId',
  asyncHandler(async (req, res) => {
    const deleted = await EnvironmentModel.findOneAndDelete({
      _id: req.params.environmentId,
      userId: req.auth!.userId,
    });
    if (!deleted) throw Errors.notFound('Environment not found');
    res.json({ deleted: true, id: req.params.environmentId });
  })
);
