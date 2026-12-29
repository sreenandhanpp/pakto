import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type BackupType = 'full_environment' | 'selected_applications' | 'development_environment' | 'configuration';

export interface IBackup extends Document {
  userId: Types.ObjectId;
  deviceId: string;
  backupName: string;
  backupVersion: number;
  backupType: BackupType;
  manifest: Record<string, unknown>;
  manifestChecksum: string;
  archiveStorageKey?: string;
  archiveSize: number;
  archiveContentType?: string;
  multipartUploadId?: string;
  applicationCount: number;
  environmentCount: number;
  configurationCount: number;
  operatingSystem: string;
  architecture: string;
  status: 'pending_upload' | 'uploading' | 'completed' | 'failed';
  createdAt: Date;
  updatedAt: Date;
}

const backupSchema = new Schema<IBackup>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    deviceId: { type: String, required: true, index: true },
    backupName: { type: String, required: true, trim: true, maxlength: 120 },
    backupVersion: { type: Number, default: 1, min: 1 },
    backupType: {
      type: String,
      enum: ['full_environment', 'selected_applications', 'development_environment', 'configuration'],
      default: 'full_environment',
    },
    manifest: { type: Schema.Types.Mixed, default: {} },
    manifestChecksum: { type: String, required: true },
    archiveStorageKey: { type: String, default: undefined },
    archiveSize: { type: Number, default: 0, min: 0 },
    archiveContentType: { type: String, default: 'application/octet-stream' },
    multipartUploadId: { type: String, default: undefined, select: false },
    applicationCount: { type: Number, default: 0, min: 0 },
    environmentCount: { type: Number, default: 0, min: 0 },
    configurationCount: { type: Number, default: 0, min: 0 },
    operatingSystem: { type: String, default: 'Linux' },
    architecture: { type: String, default: 'x86_64' },
    status: {
      type: String,
      enum: ['pending_upload', 'uploading', 'completed', 'failed'],
      default: 'pending_upload',
      index: true,
    },
  },
  { timestamps: true }
);

backupSchema.index({ userId: 1, deviceId: 1, createdAt: -1 });

export const BackupModel = mongoose.model<IBackup>('Backup', backupSchema);
