import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IApplication extends Document {
  userId: Types.ObjectId;
  deviceId: string;
  applicationName: string;
  packageIdentifier: string;
  version: string;
  packageManager: 'apt' | 'snap' | 'flatpak' | 'appimage';
  installationSource: string;
  architecture: string;
  category: string;
  lastSyncedAt: Date;
}

const applicationSchema = new Schema<IApplication>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    deviceId: { type: String, required: true, index: true },
    applicationName: { type: String, required: true, trim: true },
    packageIdentifier: { type: String, required: true, trim: true },
    version: { type: String, default: 'unknown' },
    packageManager: { type: String, enum: ['apt', 'snap', 'flatpak', 'appimage'], required: true, index: true },
    installationSource: { type: String, default: 'repository' },
    architecture: { type: String, default: 'unknown' },
    category: { type: String, default: 'general' },
    lastSyncedAt: { type: Date, default: () => new Date() },
  },
  { timestamps: true }
);

applicationSchema.index({ userId: 1, deviceId: 1, packageManager: 1, packageIdentifier: 1 }, { unique: true });

export const ApplicationModel = mongoose.model<IApplication>('Application', applicationSchema);
