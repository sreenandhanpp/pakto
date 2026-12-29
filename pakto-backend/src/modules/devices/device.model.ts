import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IDevice extends Document {
  userId: Types.ObjectId;
  deviceId: string;
  deviceName: string;
  distribution: string;
  distributionVersion: string;
  kernelVersion: string;
  architecture: string;
  hostname?: string;
  lastSeen: Date;
  lastBackup?: Date;
  status: 'online' | 'offline' | 'disconnected';
  createdAt: Date;
  updatedAt: Date;
}

const deviceSchema = new Schema<IDevice>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    deviceId: { type: String, required: true, trim: true },
    deviceName: { type: String, required: true, trim: true, maxlength: 100 },
    distribution: { type: String, required: true, trim: true },
    distributionVersion: { type: String, default: '' },
    kernelVersion: { type: String, default: '' },
    architecture: { type: String, required: true, trim: true },
    hostname: { type: String, default: undefined },
    lastSeen: { type: Date, default: () => new Date() },
    lastBackup: { type: Date, default: undefined },
    status: { type: String, enum: ['online', 'offline', 'disconnected'], default: 'online' },
  },
  { timestamps: true }
);

deviceSchema.index({ userId: 1, deviceId: 1 }, { unique: true });

export const DeviceModel = mongoose.model<IDevice>('Device', deviceSchema);
