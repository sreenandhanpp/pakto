import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IEnvironment extends Document {
  userId: Types.ObjectId;
  deviceId: string;
  environmentName: string;
  environmentType: string;
  runtime: 'node' | 'python' | 'java' | 'other';
  runtimeVersion: string;
  installationPath: string;
  projectName?: string;
  manifest: Record<string, unknown>;
  configurationMetadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const environmentSchema = new Schema<IEnvironment>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    deviceId: { type: String, required: true, index: true },
    environmentName: { type: String, required: true, trim: true },
    environmentType: { type: String, required: true, trim: true },
    runtime: { type: String, enum: ['node', 'python', 'java', 'other'], required: true, index: true },
    runtimeVersion: { type: String, required: true },
    installationPath: { type: String, default: '' },
    projectName: { type: String, default: undefined },
    manifest: { type: Schema.Types.Mixed, default: {} },
    configurationMetadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

environmentSchema.index({ userId: 1, deviceId: 1, runtime: 1, environmentName: 1 }, { unique: true });

export const EnvironmentModel = mongoose.model<IEnvironment>('Environment', environmentSchema);
