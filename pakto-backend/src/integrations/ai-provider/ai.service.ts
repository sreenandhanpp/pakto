import { env } from '../../config/env.js';
import { Errors } from '../../utils/errors.js';
import { redactSecrets } from '../../utils/security.js';

export interface DiagnoseInput {
  distribution: string;
  packageManager: string;
  errorMessage: string;
  logs?: string[];
  failedOperation?: string;
  applicationMetadata?: Record<string, unknown>;
  dependencyContext?: Record<string, unknown>;
}

export interface DiagnosisResult {
  summary: string;
  probableCause: string;
  suggestedFix: string;
  commands: Array<{
    command: string;
    explanation: string;
    riskLevel: 'low' | 'medium' | 'high';
    requiresAdmin: boolean;
  }>;
  riskLevel: 'low' | 'medium' | 'high';
  requiresAdmin: boolean;
  explanation: string;
}

const SYSTEM_PROMPT = `You are Pakto's Linux systems troubleshooting assistant.
Respond ONLY with valid JSON matching this exact shape:
{
  "summary": "short summary",
  "probableCause": "technical cause",
  "suggestedFix": "step by step fix",
  "commands": [{"command": "safe command", "explanation": "what it does", "riskLevel": "low|medium|high", "requiresAdmin": false}],
  "riskLevel": "low|medium|high",
  "requiresAdmin": false,
  "explanation": "clear explanation"
}
Never suggest destructive commands like rm -rf /, mkfs, or dd onto block devices. Commands are reviewed by the user before local execution.`;

export async function runAiDiagnosis(input: DiagnoseInput): Promise<DiagnosisResult> {
  if (env.AI_PROVIDER === 'disabled' || !env.AI_API_KEY) {
    throw Errors.serviceUnavailable(
      'AI troubleshooting provider is not configured. Set AI_PROVIDER and AI_API_KEY on the server.'
    );
  }

  // Strictly redact any credentials/tokens before sending externally
  const safePayload = {
    distribution: redactSecrets(input.distribution),
    packageManager: redactSecrets(input.packageManager),
    errorMessage: redactSecrets(input.errorMessage),
    logs: (input.logs || []).slice(0, 40).map((l) => redactSecrets(l)),
    failedOperation: input.failedOperation ? redactSecrets(input.failedOperation) : undefined,
    applicationMetadata: input.applicationMetadata,
    dependencyContext: input.dependencyContext,
  };

  const userPrompt = `Diagnose this Linux package/environment issue:\n${JSON.stringify(safePayload, null, 2)}`;

  let rawText = '';
  if (env.AI_PROVIDER === 'gemini') {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.AI_MODEL)}:generateContent?key=${encodeURIComponent(env.AI_API_KEY)}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    });
    if (!res.ok) {
      throw Errors.serviceUnavailable(`AI provider returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    rawText = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
  } else {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.AI_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.AI_MODEL,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (!res.ok) {
      throw Errors.serviceUnavailable(`AI provider returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    rawText = json.choices?.[0]?.message?.content || '';
  }

  try {
    return JSON.parse(rawText) as DiagnosisResult;
  } catch {
    throw Errors.serviceUnavailable('AI provider returned an unparseable diagnosis response');
  }
}
