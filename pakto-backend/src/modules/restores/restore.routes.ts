import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { Errors } from '../../utils/errors.js';
import { asyncHandler } from '../../utils/http.js';
import { BackupModel } from '../backups/backup.model.js';
import { RestoreJobModel } from './restore.model.js';

const planRestoreSchema = z.object({
  deviceId: z.string().min(1).max(128),
  backupId: z.string().min(1),
  restorationPlan: z.record(z.unknown()).default({}),
  totalOperations: z.number().int().min(0).default(0),
});

const progressSchema = z.object({
  completedOperations: z.number().int().min(0).optional(),
  failedOperations: z.number().int().min(0).optional(),
  progress: z.number().min(0).max(100),
  currentStage: z.string().min(1).max(120),
});

const finishSchema = z.object({
  resultSummary: z.record(z.unknown()).default({}),
  completedOperations: z.number().int().min(0).optional(),
  failedOperations: z.number().int().min(0).optional(),
});

export const restoresRouter = Router();
restoresRouter.use(requireAuth);

// Stores restoration plan metadata; actual execution stays strictly in the local Python engine.
restoresRouter.post(
  '/plan',
  validateBody(planRestoreSchema),
  asyncHandler(async (req, res) => {
    const backup = await BackupModel.findOne({ _id: req.body.backupId, userId: req.auth!.userId });
    if (!backup) throw Errors.notFound('Backup not found');

    const job = await RestoreJobModel.create({
      userId: req.auth!.userId,
      deviceId: req.body.deviceId,
      backupId: backup._id,
      restorationPlan: req.body.restorationPlan,
      totalOperations: req.body.totalOperations,
      status: 'planned',
      currentStage: 'planned',
    });
    res.status(201).json(job);
  })
);

restoresRouter.post(
  '/',
  validateBody(planRestoreSchema),
  asyncHandler(async (req, res) => {
    const backup = await BackupModel.findOne({ _id: req.body.backupId, userId: req.auth!.userId });
    if (!backup) throw Errors.notFound('Backup not found');

    const job = await RestoreJobModel.create({
      userId: req.auth!.userId,
      deviceId: req.body.deviceId,
      backupId: backup._id,
      restorationPlan: req.body.restorationPlan,
      totalOperations: req.body.totalOperations,
      status: 'running',
      currentStage: 'stage_1_system_preparation',
      startedAt: new Date(),
    });
    res.status(201).json(job);
  })
);

restoresRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter: Record<string, unknown> = { userId: req.auth!.userId };
    if (typeof req.query.deviceId === 'string') filter.deviceId = req.query.deviceId;
    const jobs = await RestoreJobModel.find(filter).sort({ createdAt: -1 }).limit(100);
    res.json({ items: jobs });
  })
);

restoresRouter.get(
  '/:restoreId',
  asyncHandler(async (req, res) => {
    const job = await RestoreJobModel.findOne({ _id: req.params.restoreId, userId: req.auth!.userId });
    if (!job) throw Errors.notFound('Restore job not found');
    res.json(job);
  })
);

restoresRouter.patch(
  '/:restoreId/progress',
  validateBody(progressSchema),
  asyncHandler(async (req, res) => {
    const job = await RestoreJobModel.findOneAndUpdate(
      { _id: req.params.restoreId, userId: req.auth!.userId },
      {
        $set: {
          ...req.body,
          status: 'running',
        },
      },
      { new: true }
    );
    if (!job) throw Errors.notFound('Restore job not found');
    res.json(job);
  })
);

restoresRouter.post(
  '/:restoreId/complete',
  validateBody(finishSchema),
  asyncHandler(async (req, res) => {
    const failedCount = req.body.failedOperations ?? 0;
    const job = await RestoreJobModel.findOneAndUpdate(
      { _id: req.params.restoreId, userId: req.auth!.userId },
      {
        $set: {
          status: failedCount > 0 ? 'partial' : 'completed',
          progress: 100,
          currentStage: 'completed',
          completedAt: new Date(),
          resultSummary: req.body.resultSummary,
          ...(req.body.completedOperations !== undefined ? { completedOperations: req.body.completedOperations } : {}),
          ...(req.body.failedOperations !== undefined ? { failedOperations: req.body.failedOperations } : {}),
        },
      },
      { new: true }
    );
    if (!job) throw Errors.notFound('Restore job not found');
    res.json(job);
  })
);

restoresRouter.post(
  '/:restoreId/fail',
  validateBody(finishSchema),
  asyncHandler(async (req, res) => {
    const job = await RestoreJobModel.findOneAndUpdate(
      { _id: req.params.restoreId, userId: req.auth!.userId },
      {
        $set: {
          status: 'failed',
          currentStage: 'failed',
          completedAt: new Date(),
          resultSummary: req.body.resultSummary,
        },
      },
      { new: true }
    );
    if (!job) throw Errors.notFound('Restore job not found');
    res.json(job);
  })
);
