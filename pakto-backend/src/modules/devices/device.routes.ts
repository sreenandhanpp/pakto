import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { Errors } from '../../utils/errors.js';
import { asyncHandler } from '../../utils/http.js';
import { generateOpaqueToken } from '../../utils/security.js';
import { DeviceModel } from './device.model.js';

const registerDeviceSchema = z.object({
  deviceId: z.string().min(3).max(128).optional(),
  deviceName: z.string().min(2).max(100),
  distribution: z.string().min(1).max(100),
  distributionVersion: z.string().max(50).optional().default(''),
  kernelVersion: z.string().max(100).optional().default(''),
  architecture: z.string().min(2).max(32),
  hostname: z.string().max(128).optional(),
});

const updateDeviceSchema = z.object({
  deviceName: z.string().min(2).max(100).optional(),
  distributionVersion: z.string().max(50).optional(),
  kernelVersion: z.string().max(100).optional(),
  status: z.enum(['online', 'offline', 'disconnected']).optional(),
});

export const devicesRouter = Router();
devicesRouter.use(requireAuth);

devicesRouter.post(
  '/register',
  validateBody(registerDeviceSchema),
  asyncHandler(async (req, res) => {
    const userId = req.auth!.userId;
    const deviceId = req.body.deviceId || `dev_${generateOpaqueToken(8)}`;
    const device = await DeviceModel.findOneAndUpdate(
      { userId, deviceId },
      {
        $set: {
          ...req.body,
          deviceId,
          userId,
          lastSeen: new Date(),
          status: 'online',
        },
      },
      { upsert: true, new: true, runValidators: true }
    );
    res.status(201).json(device);
  })
);

devicesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const devices = await DeviceModel.find({ userId: req.auth!.userId }).sort({ lastSeen: -1 });
    res.json({ devices });
  })
);

devicesRouter.get(
  '/:deviceId',
  asyncHandler(async (req, res) => {
    const device = await DeviceModel.findOne({ userId: req.auth!.userId, deviceId: req.params.deviceId });
    if (!device) throw Errors.notFound('Device not found');
    res.json(device);
  })
);

devicesRouter.patch(
  '/:deviceId',
  validateBody(updateDeviceSchema),
  asyncHandler(async (req, res) => {
    const device = await DeviceModel.findOneAndUpdate(
      { userId: req.auth!.userId, deviceId: req.params.deviceId },
      { $set: req.body },
      { new: true, runValidators: true }
    );
    if (!device) throw Errors.notFound('Device not found');
    res.json(device);
  })
);

devicesRouter.delete(
  '/:deviceId',
  asyncHandler(async (req, res) => {
    const deleted = await DeviceModel.findOneAndDelete({
      userId: req.auth!.userId,
      deviceId: req.params.deviceId,
    });
    if (!deleted) throw Errors.notFound('Device not found');
    res.json({ deleted: true, deviceId: req.params.deviceId });
  })
);

devicesRouter.post(
  '/:deviceId/heartbeat',
  asyncHandler(async (req, res) => {
    const device = await DeviceModel.findOneAndUpdate(
      { userId: req.auth!.userId, deviceId: req.params.deviceId },
      { $set: { lastSeen: new Date(), status: 'online' } },
      { new: true }
    );
    if (!device) throw Errors.notFound('Device not found');
    res.json({ ok: true, lastSeen: device.lastSeen, status: device.status });
  })
);
