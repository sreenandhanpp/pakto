export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Pakto Cloud Backend API',
    version: '1.0.0',
    description:
      'Production-oriented cloud backend for Pakto: auth, device sync, app & environment metadata, versioned backups with Cloudflare R2 pre-signed URLs, restore job tracking, activity history, and AI troubleshooting.',
  },
  servers: [{ url: '/api/v1', description: 'API v1' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/health': { get: { summary: 'Health check', security: [], responses: { '200': { description: 'OK' } } } },
    '/auth/register': { post: { summary: 'Register account', security: [], responses: { '201': { description: 'Created' } } } },
    '/auth/login': { post: { summary: 'Login', security: [], responses: { '200': { description: 'Authenticated' } } } },
    '/auth/refresh': { post: { summary: 'Rotate refresh token', security: [], responses: { '200': { description: 'New tokens' } } } },
    '/auth/logout': { post: { summary: 'Revoke session', responses: { '200': { description: 'Logged out' } } } },
    '/auth/me': { get: { summary: 'Current user profile', responses: { '200': { description: 'User profile' } } } },
    '/auth/forgot-password': { post: { summary: 'Request password reset', security: [], responses: { '200': { description: 'Sent' } } } },
    '/auth/reset-password': { post: { summary: 'Reset password', security: [], responses: { '200': { description: 'Reset' } } } },
    '/auth/verify-email': { post: { summary: 'Verify email code', security: [], responses: { '200': { description: 'Verified' } } } },
    '/devices/register': { post: { summary: 'Register Linux device', responses: { '201': { description: 'Registered' } } } },
    '/devices': { get: { summary: 'List devices', responses: { '200': { description: 'Devices' } } } },
    '/devices/{deviceId}': {
      get: { summary: 'Get device', responses: { '200': { description: 'Device' } } },
      patch: { summary: 'Update device', responses: { '200': { description: 'Updated' } } },
      delete: { summary: 'Delete device', responses: { '200': { description: 'Deleted' } } },
    },
    '/devices/{deviceId}/heartbeat': { post: { summary: 'Device heartbeat', responses: { '200': { description: 'OK' } } } },
    '/applications/sync': { post: { summary: 'Sync device applications', responses: { '200': { description: 'Synced' } } } },
    '/applications': { get: { summary: 'Query applications', responses: { '200': { description: 'Paginated apps' } } } },
    '/applications/{deviceId}': {
      get: { summary: 'List device apps', responses: { '200': { description: 'Apps' } } },
      delete: { summary: 'Clear device apps', responses: { '200': { description: 'Deleted' } } },
    },
    '/environments/sync': { post: { summary: 'Sync environments', responses: { '200': { description: 'Synced' } } } },
    '/environments': { get: { summary: 'List environments', responses: { '200': { description: 'Environments' } } } },
    '/backups': {
      post: { summary: 'Create backup manifest', responses: { '201': { description: 'Created' } } },
      get: { summary: 'List backups', responses: { '200': { description: 'Backups' } } },
    },
    '/backups/{backupId}/upload-session': { post: { summary: 'Create R2 pre-signed or multipart upload session', responses: { '200': { description: 'Upload session' } } } },
    '/backups/{backupId}/upload-complete': { post: { summary: 'Verify R2 upload & finalize backup', responses: { '200': { description: 'Verified' } } } },
    '/backups/{backupId}/download-url': { post: { summary: 'Generate short-lived R2 GET URL', responses: { '200': { description: 'Signed URL' } } } },
    '/backups/{backupId}/compare': { post: { summary: 'Compare two backup manifests', responses: { '200': { description: 'Diff' } } } },
    '/restores/plan': { post: { summary: 'Store restoration plan metadata', responses: { '201': { description: 'Planned' } } } },
    '/restores': {
      post: { summary: 'Start restoration job tracking', responses: { '201': { description: 'Running' } } },
      get: { summary: 'List restore jobs', responses: { '200': { description: 'Jobs' } } },
    },
    '/restores/{restoreId}/progress': { patch: { summary: 'Update restore progress', responses: { '200': { description: 'Updated' } } } },
    '/restores/{restoreId}/complete': { post: { summary: 'Complete restore job', responses: { '200': { description: 'Completed' } } } },
    '/restores/{restoreId}/fail': { post: { summary: 'Mark restore job failed', responses: { '200': { description: 'Failed' } } } },
    '/activities': {
      get: { summary: 'List activity logs', responses: { '200': { description: 'Logs' } } },
      post: { summary: 'Record activity log', responses: { '201': { description: 'Created' } } },
    },
    '/ai/diagnose': { post: { summary: 'Redacted AI Linux troubleshooting', responses: { '200': { description: 'Diagnosis' } } } },
  },
};
