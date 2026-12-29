import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { Errors } from '../../utils/errors.js';
import { asyncHandler, parsePagination } from '../../utils/http.js';
import { ActivityLogModel } from './activity.model.js';

const createActivitySchema = z.object({
  deviceId: z.string().max(128).optional(),
  operationType: z.string().min(1).max(64),
  description: z.string().min(1).max(1000),
  status: z.enum(['success', 'warning', 'failure', 'in_progress']),
  metadata: z.record(z.unknown()).default({}),
  timestamp: z.string().datetime().optional(),
});

export const activitiesRouter = Router();
activitiesRouter.use(requireAuth);

activitiesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
    const filter: Record<string, unknown> = { userId: req.auth!.userId };
    if (typeof req.query.deviceId === 'string') filter.deviceId = req.query.deviceId;
    if (typeof req.query.category === 'string') filter.operationType = req.query.category;
    if (typeof req.query.status === 'string') filter.status = req.query.status;
    if (typeof req.query.from === 'string' || typeof req.query.to === 'string') {
      const range: Record<string, Date> = {};
      if (typeof req.query.from === 'string') range.$gte = new Date(req.query.from);
      if (typeof req.query.to === 'string') range.$lte = new Date(req.query.to);
      filter.timestamp = range;
    }

    const [items, total] = await Promise.all([
      ActivityLogModel.find(filter).sort({ timestamp: -1 }).skip(skip).limit(limit),
      ActivityLogModel.countDocuments(filter),
    ]);
    res.json({ items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
  })
);

activitiesRouter.post(
  '/',
  validateBody(createActivitySchema),
  asyncHandler(async (req, res) => {
    const doc = await ActivityLogModel.create({
      ...req.body,
      userId: req.auth!.userId,
      timestamp: req.body.timestamp ? new Date(req.body.timestamp) : new Date(),
    });
    res.status(201).json(doc);
  })
);

activitiesRouter.get(
  '/:activityId',
  asyncHandler(async (req, res) => {
    const doc = await ActivityLogModel.findOne({ _id: req.params.activityId, userId: req.auth!.userId });
    if (!doc) throw Errors.notFound('Activity entry not found');
    res.json(doc);
  })
);
