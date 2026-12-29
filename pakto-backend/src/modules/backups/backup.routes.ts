import { Router } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { r2Service } from '../../integrations/cloudflare-r2/r2.service.js';
import { requireAuth } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { Errors } from '../../utils/errors.js';
import { asyncHandler, parsePagination } from '../../utils/http.js';
import { buildR2BackupObjectKey, generateOpaqueToken, sha256Hex } from '../../utils/security.js';
import { DeviceModel } from '../devices/device.model.js';
import { BackupModel } from './backup.model.js';

const createBackupSchema = z.object({
  deviceId: z.string().min(1).max(128),
  backupName: z.string().min(2).max(120),
  backupType: z
    .enum(['full_environment', 'selected_applications', 'development_environment', 'configuration'])
    .default('full_environment'),
  manifest: z.record(z.unknown()).default({}),
  manifestChecksum: z.string().min(32).max(128).optional(),
  hasArchive: z.boolean().default(false),
  applicationCount: z.number().int().min(0).default(0),
  environmentCount: z.number().int().min(0).default(0),
  configurationCount: z.number().int().min(0).default(0),
  operatingSystem: z.string().min(1).max(120).default('Linux'),
  architecture: z.string().min(2).max(32).default('x86_64'),
});

const renameBackupSchema = z.object({
  backupName: z.string().min(2).max(120),
});

const uploadSessionSchema = z.object({
  filename: z.string().min(1).max(128),
  contentType: z.string().min(1).max(128).default('application/octet-stream'),
  sizeBytes: z.number().int().positive(),
  multipart: z.boolean().default(false),
});

const partUrlSchema = z.object({
  partNumber: z.number().int().min(1).max(10000),
});

const uploadCompleteSchema = z.object({
  expectedSizeBytes: z.number().int().positive().optional(),
  parts: z
    .array(z.object({ partNumber: z.number().int().min(1), etag: z.string().min(1) }))
    .optional(),
});

const compareSchema = z.object({
  compareWithBackupId: z.string().min(1),
});

function extractAppIds(manifest: Record<string, unknown>): Set<string> {
  const apps = Array.isArray(manifest.applications) ? manifest.applications : [];
  return new Set(
    apps.map((a) => {
      const obj = a as Record<string, unknown>;
      return `${obj.packageManager || 'apt'}:${obj.packageIdentifier || obj.name || ''}`;
    })
  );
}

export const backupsRouter = Router();
backupsRouter.use(requireAuth);

backupsRouter.post(
  '/',
  validateBody(createBackupSchema),
  asyncHandler(async (req, res) => {
    const userId = req.auth!.userId;
    const { manifest, manifestChecksum, hasArchive, ...rest } = req.body;

    // Enforce reasonable MongoDB document limit (~4MB for manifest JSON)
    const manifestJson = JSON.stringify(manifest);
    if (Buffer.byteLength(manifestJson, 'utf8') > 4 * 1024 * 1024) {
      throw Errors.payloadTooLarge('Backup manifest exceeds 4 MB limit. Upload large bundles to R2.');
    }

    const latest = await BackupModel.findOne({ userId, deviceId: rest.deviceId }).sort({ backupVersion: -1 });
    const backupVersion = latest ? latest.backupVersion + 1 : 1;
    const checksum = manifestChecksum || sha256Hex(manifestJson);

    const backup = await BackupModel.create({
      ...rest,
      userId,
      backupVersion,
      manifest,
      manifestChecksum: checksum,
      status: hasArchive ? 'pending_upload' : 'completed',
    });

    if (!hasArchive) {
      await DeviceModel.findOneAndUpdate(
        { userId, deviceId: rest.deviceId },
        { $set: { lastBackup: new Date() } }
      );
    }

    res.status(201).json(backup);
  })
);

backupsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
    const filter: Record<string, unknown> = { userId: req.auth!.userId };
    if (typeof req.query.deviceId === 'string') filter.deviceId = req.query.deviceId;
    if (typeof req.query.status === 'string') filter.status = req.query.status;
    if (typeof req.query.backupType === 'string') filter.backupType = req.query.backupType;

    const [items, total] = await Promise.all([
      BackupModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      BackupModel.countDocuments(filter),
    ]);
    res.json({ items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
  })
);

backupsRouter.get(
  '/:backupId',
  asyncHandler(async (req, res) => {
    const backup = await BackupModel.findOne({ _id: req.params.backupId, userId: req.auth!.userId });
    if (!backup) throw Errors.notFound('Backup not found');
    res.json(backup);
  })
);

backupsRouter.patch(
  '/:backupId',
  validateBody(renameBackupSchema),
  asyncHandler(async (req, res) => {
    const backup = await BackupModel.findOneAndUpdate(
      { _id: req.params.backupId, userId: req.auth!.userId },
      { $set: { backupName: req.body.backupName } },
      { new: true, runValidators: true }
    );
    if (!backup) throw Errors.notFound('Backup not found');
    res.json(backup);
  })
);

backupsRouter.delete(
  '/:backupId',
  asyncHandler(async (req, res) => {
    const backup = await BackupModel.findOneAndDelete({
      _id: req.params.backupId,
      userId: req.auth!.userId,
    });
    if (!backup) throw Errors.notFound('Backup not found');
    if (backup.archiveStorageKey && env.isR2Configured) {
      await r2Service.deleteObject(backup.archiveStorageKey).catch(() => undefined);
    }
    res.json({ deleted: true, backupId: req.params.backupId });
  })
);

backupsRouter.post(
  '/:backupId/upload-session',
  validateBody(uploadSessionSchema),
  asyncHandler(async (req, res) => {
    const userId = req.auth!.userId;
    const backup = await BackupModel.findOne({ _id: req.params.backupId, userId });
    if (!backup) throw Errors.notFound('Backup not found');

    if (req.body.sizeBytes > env.MAX_ARCHIVE_SIZE_BYTES) {
      throw Errors.payloadTooLarge(`Archive exceeds configured limit of ${env.MAX_ARCHIVE_SIZE_BYTES} bytes`);
    }

    // Never trust a client-provided object key — generate strictly server-side
    const safeExt = req.body.filename.endsWith('.enc') ? 'archive.tar.gz.enc' : 'archive.tar.gz';
    const objectId = `${generateOpaqueToken(8)}_${safeExt}`;
    const objectKey = buildR2BackupObjectKey(userId, backup.deviceId, String(backup._id), objectId);

    backup.archiveStorageKey = objectKey;
    backup.archiveSize = req.body.sizeBytes;
    backup.archiveContentType = req.body.contentType;
    backup.status = 'uploading';

    if (req.body.multipart) {
      const { uploadId } = await r2Service.createMultipartUpload(objectKey, req.body.contentType);
      backup.multipartUploadId = uploadId;
      await backup.save();
      res.json({ mode: 'multipart', uploadId, objectKey, backupId: String(backup._id) });
      return;
    }

    const signed = await r2Service.createUploadUrl(objectKey, req.body.contentType, req.body.sizeBytes);
    await backup.save();
    res.json({
      mode: 'single',
      uploadUrl: signed.uploadUrl,
      expiresIn: signed.expiresIn,
      objectKey,
      backupId: String(backup._id),
    });
  })
);

backupsRouter.post(
  '/:backupId/multipart-part-url',
  validateBody(partUrlSchema),
  asyncHandler(async (req, res) => {
    const backup = await BackupModel.findOne({ _id: req.params.backupId, userId: req.auth!.userId }).select(
      '+multipartUploadId'
    );
    if (!backup || !backup.archiveStorageKey || !backup.multipartUploadId) {
      throw Errors.badRequest('No active multipart upload session for this backup');
    }
    const signed = await r2Service.signMultipartPart(
      backup.archiveStorageKey,
      backup.multipartUploadId,
      req.body.partNumber
    );
    res.json({ partNumber: req.body.partNumber, ...signed });
  })
);

backupsRouter.post(
  '/:backupId/multipart-abort',
  asyncHandler(async (req, res) => {
    const backup = await BackupModel.findOne({ _id: req.params.backupId, userId: req.auth!.userId }).select(
      '+multipartUploadId'
    );
    if (!backup || !backup.archiveStorageKey || !backup.multipartUploadId) {
      throw Errors.badRequest('No active multipart upload session');
    }
    await r2Service.abortMultipartUpload(backup.archiveStorageKey, backup.multipartUploadId);
    backup.multipartUploadId = undefined;
    backup.status = 'failed';
    await backup.save();
    res.json({ aborted: true });
  })
);

backupsRouter.post(
  '/:backupId/upload-complete',
  validateBody(uploadCompleteSchema),
  asyncHandler(async (req, res) => {
    const backup = await BackupModel.findOne({ _id: req.params.backupId, userId: req.auth!.userId }).select(
      '+multipartUploadId'
    );
    if (!backup || !backup.archiveStorageKey) {
      throw Errors.badRequest('Upload session not initialized for this backup');
    }

    if (backup.multipartUploadId && Array.isArray(req.body.parts) && req.body.parts.length > 0) {
      await r2Service.completeMultipartUpload(
        backup.archiveStorageKey,
        backup.multipartUploadId,
        req.body.parts
      );
      backup.multipartUploadId = undefined;
    }

    const head = await r2Service.headObject(backup.archiveStorageKey);
    if (!head.exists) {
      backup.status = 'failed';
      await backup.save();
      throw Errors.badRequest('Uploaded object was not found in Cloudflare R2 storage');
    }
    if (
      req.body.expectedSizeBytes !== undefined &&
      head.contentLength !== undefined &&
      head.contentLength !== req.body.expectedSizeBytes
    ) {
      backup.status = 'failed';
      await backup.save();
      throw Errors.badRequest('Uploaded archive size mismatch');
    }

    backup.archiveSize = head.contentLength ?? backup.archiveSize;
    backup.status = 'completed';
    await backup.save();
    await DeviceModel.findOneAndUpdate(
      { userId: req.auth!.userId, deviceId: backup.deviceId },
      { $set: { lastBackup: new Date() } }
    );
    res.json({ verified: true, backup });
  })
);

backupsRouter.post(
  '/:backupId/download-url',
  asyncHandler(async (req, res) => {
    const backup = await BackupModel.findOne({ _id: req.params.backupId, userId: req.auth!.userId });
    if (!backup) throw Errors.notFound('Backup not found');
    if (!backup.archiveStorageKey) {
      throw Errors.badRequest('This backup has no encrypted archive stored in R2');
    }
    const signed = await r2Service.createDownloadUrl(backup.archiveStorageKey);
    res.json({ backupId: String(backup._id), ...signed });
  })
);

backupsRouter.post(
  '/:backupId/compare',
  validateBody(compareSchema),
  asyncHandler(async (req, res) => {
    const userId = req.auth!.userId;
    const [base, other] = await Promise.all([
      BackupModel.findOne({ _id: req.params.backupId, userId }),
      BackupModel.findOne({ _id: req.body.compareWithBackupId, userId }),
    ]);
    if (!base || !other) throw Errors.notFound('One or both backups were not found');

    const baseApps = extractAppIds(base.manifest);
    const otherApps = extractAppIds(other.manifest);
    const added = [...otherApps].filter((x) => !baseApps.has(x));
    const removed = [...baseApps].filter((x) => !otherApps.has(x));
    const unchanged = [...baseApps].filter((x) => otherApps.has(x));

    res.json({
      baseBackupId: String(base._id),
      compareWithBackupId: String(other._id),
      addedApplications: added,
      removedApplications: removed,
      unchangedCount: unchanged.length,
      environmentDelta: other.environmentCount - base.environmentCount,
      sizeDeltaBytes: other.archiveSize - base.archiveSize,
    });
  })
);
