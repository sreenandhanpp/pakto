import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IActivityLog extends Document {
  userId: Types.ObjectId;
  deviceId?: string;
  operationType: string;
  description: string;
  status: 'success' | 'warning' | 'failure' | 'in_progress';
  metadata: Record<string, unknown>;
  timestamp: Date;
}

const activitySchema = new Schema<IActivityLog>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  deviceId: { type: String, index: true },
  operationType: { type: String, required: true, index: true },
  description: { type: String, required: true, maxlength: 1000 },
  status: { type: String, enum: ['success', 'warning', 'failure', 'in_progress'], required: true, index: true },
  metadata: { type: Schema.Types.Mixed, default: {} },
  timestamp: { type: Date, default: () => new Date() },
});

// Retain activity logs for 180 days automatically
activitySchema.index({ timestamp: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60 });

export const ActivityLogModel = mongoose.model<IActivityLog>('ActivityLog', activitySchema);
