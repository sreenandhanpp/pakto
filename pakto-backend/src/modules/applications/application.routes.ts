import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { asyncHandler, parsePagination } from '../../utils/http.js';
import { ApplicationModel } from './application.model.js';

const syncSchema = z.object({
  deviceId: z.string().min(1).max(128),
  applications: z.array(
    z.object({
      applicationName: z.string().min(1).max(200),
      packageIdentifier: z.string().min(1).max(256),
      version: z.string().max(128).default('unknown'),
      packageManager: z.enum(['apt', 'snap', 'flatpak', 'appimage']),
      installationSource: z.string().max(128).default('repository'),
      architecture: z.string().max(32).default('unknown'),
      category: z.string().max(64).default('general'),
    })
  ).max(5000),
});

export const applicationsRouter = Router();
applicationsRouter.use(requireAuth);

applicationsRouter.post(
  '/sync',
  validateBody(syncSchema),
  asyncHandler(async (req, res) => {
    const userId = req.auth!.userId;
    const { deviceId, applications } = req.body;
    const now = new Date();

    const ops = applications.map((app: Record<string, unknown>) => ({
      updateOne: {
        filter: {
          userId,
          deviceId,
          packageManager: app.packageManager,
          packageIdentifier: app.packageIdentifier,
        },
        update: { $set: { ...app, userId, deviceId, lastSyncedAt: now } },
        upsert: true,
      },
    }));

    if (ops.length > 0) {
      await ApplicationModel.bulkWrite(ops, { ordered: false });
    }
    res.json({ syncedCount: applications.length, deviceId, syncedAt: now });
  })
);

applicationsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = req.auth!.userId;
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
    const filter: Record<string, unknown> = { userId };

    if (typeof req.query.deviceId === 'string') filter.deviceId = req.query.deviceId;
    if (typeof req.query.packageManager === 'string') filter.packageManager = req.query.packageManager;
    if (typeof req.query.category === 'string') filter.category = req.query.category;
    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      const rx = new RegExp(req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ applicationName: rx }, { packageIdentifier: rx }];
    }

    const sortField = req.query.sortBy === 'packageManager' ? 'packageManager' : 'applicationName';
    const sortDir = req.query.order === 'desc' ? -1 : 1;

    const [items, total, grouped] = await Promise.all([
      ApplicationModel.find(filter).sort({ [sortField]: sortDir }).skip(skip).limit(limit),
      ApplicationModel.countDocuments(filter),
      ApplicationModel.aggregate([
        { $match: filter },
        { $group: { _id: '$packageManager', count: { $sum: 1 } } },
      ]),
    ]);

    res.json({
      items,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      byPackageManager: Object.fromEntries(grouped.map((g: { _id: string; count: number }) => [g._id, g.count])),
    });
  })
);

applicationsRouter.get(
  '/:deviceId',
  asyncHandler(async (req, res) => {
    const items = await ApplicationModel.find({
      userId: req.auth!.userId,
      deviceId: req.params.deviceId,
    }).sort({ applicationName: 1 });
    res.json({ deviceId: req.params.deviceId, items });
  })
);

applicationsRouter.delete(
  '/:deviceId',
  asyncHandler(async (req, res) => {
    const result = await ApplicationModel.deleteMany({
      userId: req.auth!.userId,
      deviceId: req.params.deviceId,
    });
    res.json({ deletedCount: result.deletedCount, deviceId: req.params.deviceId });
  })
);
