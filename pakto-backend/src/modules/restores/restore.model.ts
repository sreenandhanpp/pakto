import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IRestoreJob extends Document {
  userId: Types.ObjectId;
  deviceId: string;
  backupId: Types.ObjectId;
  restorationPlan: Record<string, unknown>;
  totalOperations: number;
  completedOperations: number;
  failedOperations: number;
  progress: number;
  currentStage: string;
  status: 'planned' | 'running' | 'completed' | 'partial' | 'failed' | 'cancelled';
  startedAt?: Date;
  completedAt?: Date;
  resultSummary?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const restoreJobSchema = new Schema<IRestoreJob>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    deviceId: { type: String, required: true, index: true },
    backupId: { type: Schema.Types.ObjectId, ref: 'Backup', required: true },
    restorationPlan: { type: Schema.Types.Mixed, default: {} },
    totalOperations: { type: Number, default: 0, min: 0 },
    completedOperations: { type: Number, default: 0, min: 0 },
    failedOperations: { type: Number, default: 0, min: 0 },
    progress: { type: Number, default: 0, min: 0, max: 100 },
    currentStage: { type: String, default: 'planned' },
    status: {
      type: String,
      enum: ['planned', 'running', 'completed', 'partial', 'failed', 'cancelled'],
      default: 'planned',
      index: true,
    },
    startedAt: { type: Date, default: undefined },
    completedAt: { type: Date, default: undefined },
    resultSummary: { type: Schema.Types.Mixed, default: undefined },
  },
  { timestamps: true }
);

export const RestoreJobModel = mongoose.model<IRestoreJob>('RestoreJob', restoreJobSchema);
