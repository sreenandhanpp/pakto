import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../../config/env.js';
import { Errors } from '../../utils/errors.js';

let clientInstance: S3Client | null = null;

function getClient(): S3Client {
  if (!env.isR2Configured) {
    throw Errors.serviceUnavailable(
      'Cloudflare R2 storage is not configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME.'
    );
  }
  if (!clientInstance) {
    clientInstance = new S3Client({
      region: 'auto',
      endpoint: env.r2Endpoint,
      credentials: {
        accessKeyId: env.R2_ACCESS_KEY_ID,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      },
    });
  }
  return clientInstance;
}

export interface R2StorageService {
  createUploadUrl(key: string, contentType: string, contentLength?: number): Promise<{ uploadUrl: string; expiresIn: number }>;
  createDownloadUrl(key: string): Promise<{ downloadUrl: string; expiresIn: number }>;
  headObject(key: string): Promise<{ exists: boolean; contentLength?: number; etag?: string; contentType?: string }>;
  deleteObject(key: string): Promise<void>;
  createMultipartUpload(key: string, contentType: string): Promise<{ uploadId: string }>;
  signMultipartPart(key: string, uploadId: string, partNumber: number): Promise<{ uploadUrl: string; expiresIn: number }>;
  completeMultipartUpload(key: string, uploadId: string, parts: Array<{ partNumber: number; etag: string }>): Promise<void>;
  abortMultipartUpload(key: string, uploadId: string): Promise<void>;
}

export const r2Service: R2StorageService = {
  async createUploadUrl(key, contentType, contentLength) {
    const client = getClient();
    const command = new PutObjectCommand({
      Bucket: env.R2_BUCKET_NAME,
      Key: key,
      ContentType: contentType,
      ...(contentLength !== undefined ? { ContentLength: contentLength } : {}),
    });
    const uploadUrl = await getSignedUrl(client, command, { expiresIn: env.PRESIGNED_URL_TTL_SECONDS });
    return { uploadUrl, expiresIn: env.PRESIGNED_URL_TTL_SECONDS };
  },

  async createDownloadUrl(key) {
    const client = getClient();
    const command = new GetObjectCommand({
      Bucket: env.R2_BUCKET_NAME,
      Key: key,
    });
    const downloadUrl = await getSignedUrl(client, command, { expiresIn: env.PRESIGNED_URL_TTL_SECONDS });
    return { downloadUrl, expiresIn: env.PRESIGNED_URL_TTL_SECONDS };
  },

  async headObject(key) {
    const client = getClient();
    try {
      const res = await client.send(new HeadObjectCommand({ Bucket: env.R2_BUCKET_NAME, Key: key }));
      return {
        exists: true,
        contentLength: res.ContentLength,
        etag: res.ETag?.replace(/"/g, ''),
        contentType: res.ContentType,
      };
    } catch (err) {
      const status = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
      if (status === 404) return { exists: false };
      throw err;
    }
  },

  async deleteObject(key) {
    const client = getClient();
    await client.send(new DeleteObjectCommand({ Bucket: env.R2_BUCKET_NAME, Key: key }));
  },

  async createMultipartUpload(key, contentType) {
    const client = getClient();
    const res = await client.send(
      new CreateMultipartUploadCommand({
        Bucket: env.R2_BUCKET_NAME,
        Key: key,
        ContentType: contentType,
      })
    );
    if (!res.UploadId) {
      throw Errors.serviceUnavailable('Failed to initiate multipart upload on Cloudflare R2');
    }
    return { uploadId: res.UploadId };
  },

  async signMultipartPart(key, uploadId, partNumber) {
    const client = getClient();
    const cmd = new UploadPartCommand({
      Bucket: env.R2_BUCKET_NAME,
      Key: key,
      UploadId: uploadId,
      PartNumber: partNumber,
    });
    const uploadUrl = await getSignedUrl(client, cmd, { expiresIn: env.PRESIGNED_URL_TTL_SECONDS });
    return { uploadUrl, expiresIn: env.PRESIGNED_URL_TTL_SECONDS };
  },

  async completeMultipartUpload(key, uploadId, parts) {
    const client = getClient();
    await client.send(
      new CompleteMultipartUploadCommand({
        Bucket: env.R2_BUCKET_NAME,
        Key: key,
        UploadId: uploadId,
        MultipartUpload: {
          Parts: parts.map((p) => ({ PartNumber: p.partNumber, ETag: p.etag })),
        },
      })
    );
  },

  async abortMultipartUpload(key, uploadId) {
    const client = getClient();
    await client.send(
      new AbortMultipartUploadCommand({
        Bucket: env.R2_BUCKET_NAME,
        Key: key,
        UploadId: uploadId,
      })
    );
  },
};
