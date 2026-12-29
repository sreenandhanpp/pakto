import { Router } from 'express';
import { z } from 'zod';
import { runAiDiagnosis } from '../../integrations/ai-provider/ai.service.js';
import { requireAuth } from '../../middleware/auth.js';
import { aiRateLimiter } from '../../middleware/rateLimit.js';
import { validateBody } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/http.js';

const diagnoseSchema = z.object({
  distribution: z.string().min(1).max(120),
  packageManager: z.string().min(1).max(64),
  errorMessage: z.string().min(1).max(4000),
  logs: z.array(z.string().max(1000)).max(50).optional(),
  failedOperation: z.string().max(200).optional(),
  applicationMetadata: z.record(z.unknown()).optional(),
  dependencyContext: z.record(z.unknown()).optional(),
});

export const aiRouter = Router();
aiRouter.use(requireAuth);

aiRouter.post(
  '/diagnose',
  aiRateLimiter,
  validateBody(diagnoseSchema),
  asyncHandler(async (req, res) => {
    const diagnosis = await runAiDiagnosis(req.body);
    res.json({
      ...diagnosis,
      disclaimer: 'Pakto never executes AI-generated commands automatically. Review and authorize locally.',
    });
  })
);
