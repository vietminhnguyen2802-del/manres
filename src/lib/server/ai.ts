import { db } from "./db";

export interface QuotaCheckResult {
  allowed: boolean;
  reason?: "subscription_expired" | "subscription_cancelled" | "quota_exceeded" | "feature_locked";
  planCode?: string;
  planName?: string;
  status?: string;
  used?: number;
  quota?: number;
}

export async function checkAiQuota(restaurantId: number, requiredFeature?: string): Promise<QuotaCheckResult> {
  const sub = await db.one<any>(
    `SELECT s.*, p.code AS plan_code, p.name AS plan_name, p.ai_quota_monthly, p.enabled_features_json
     FROM subscriptions s
     JOIN subscription_plans p ON p.id = s.plan_id
     WHERE s.restaurant_id = $1`,
    [restaurantId],
  );
  if (!sub) return { allowed: true, planCode: "starter", used: 0, quota: 500 };

  const status = String(sub.status);
  if (status === "expired") {
    return { allowed: false, reason: "subscription_expired", planCode: sub.plan_code, planName: sub.plan_name, status, used: Number(sub.ai_used_count), quota: Number(sub.ai_quota_monthly) };
  }
  if (status === "cancelled") {
    return { allowed: false, reason: "subscription_cancelled", planCode: sub.plan_code, planName: sub.plan_name, status, used: Number(sub.ai_used_count), quota: Number(sub.ai_quota_monthly) };
  }
  const used = Number(sub.ai_used_count || 0);
  const quota = Number(sub.ai_quota_monthly || 500);
  if (used >= quota) {
    return { allowed: false, reason: "quota_exceeded", planCode: sub.plan_code, planName: sub.plan_name, status, used, quota };
  }
  if (requiredFeature) {
    const feats: string[] = Array.isArray(sub.enabled_features_json) ? sub.enabled_features_json : [];
    if (!feats.includes(requiredFeature)) {
      return { allowed: false, reason: "feature_locked", planCode: sub.plan_code, planName: sub.plan_name, status, used, quota };
    }
  }
  return { allowed: true, planCode: sub.plan_code, planName: sub.plan_name, status, used, quota };
}

export async function logAiUsage(params: {
  restaurantId: number;
  userId?: number | null;
  toolName: string;
  provider: string;
  promptTokens: number;
  completionTokens: number;
}): Promise<void> {
  // Gemini 2.5 Flash blended estimate ~$0.15/1M input, ~$0.60/1M output; fallback engine ~$0.00015 nominal overhead
  const costUsd =
    params.provider === "rule-engine"
      ? 0.00012
      : Number(((params.promptTokens * 0.15 + params.completionTokens * 0.6) / 1_000_000).toFixed(6));

  await db.query(
    `UPDATE subscriptions SET ai_used_count = ai_used_count + 1, updated_at = now() WHERE restaurant_id = $1`,
    [params.restaurantId],
  );
  await db.query(
    `INSERT INTO ai_usage_logs(restaurant_id,user_id,tool_name,provider,prompt_tokens,completion_tokens,estimated_cost_usd)
     VALUES($1,$2,$3,$4,$5,$6,$7)`,
    [params.restaurantId, params.userId ?? null, params.toolName, params.provider, params.promptTokens, params.completionTokens, costUsd],
  );
}

export async function generateWithAi(params: {
  systemPrompt: string;
  userPrompt: string;
  fallbackText: string;
  restaurantId: number;
  userId?: number | null;
  toolName: string;
}): Promise<{ text: string; provider: "gemini" | "claude" | "demo" }> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    try {
      const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: params.systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: params.userPrompt }] }],
          generationConfig: { temperature: 0.4, maxOutputTokens: 700 },
        }),
      });
      if (res.ok) {
        const j = await res.json();
        const text = j?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) {
          const pt = Number(j?.usageMetadata?.promptTokenCount || Math.ceil((params.systemPrompt.length + params.userPrompt.length) / 4));
          const ct = Number(j?.usageMetadata?.candidatesTokenCount || Math.ceil(text.length / 4));
          await logAiUsage({ restaurantId: params.restaurantId, userId: params.userId, toolName: params.toolName, provider: model, promptTokens: pt, completionTokens: ct });
          return { text, provider: "gemini" };
        }
      }
    } catch {
      // Fall back safely
    }
  }

  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (anthropicKey) {
    try {
      const model = process.env.ANTHROPIC_MODEL?.trim() || "claude-sonnet-4-20250514";
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": anthropicKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model,
          max_tokens: 700,
          system: params.systemPrompt,
          messages: [{ role: "user", content: params.userPrompt }],
        }),
      });
      if (res.ok) {
        const j = await res.json();
        const text = j?.content?.[0]?.text?.trim();
        if (text) {
          const pt = Number(j?.usage?.input_tokens || 300);
          const ct = Number(j?.usage?.output_tokens || 180);
          await logAiUsage({ restaurantId: params.restaurantId, userId: params.userId, toolName: params.toolName, provider: model, promptTokens: pt, completionTokens: ct });
          return { text, provider: "claude" };
        }
      }
    } catch {
      // Fall back safely
    }
  }

  await logAiUsage({
    restaurantId: params.restaurantId,
    userId: params.userId,
    toolName: params.toolName,
    provider: "rule-engine",
    promptTokens: Math.ceil(params.userPrompt.length / 4),
    completionTokens: Math.ceil(params.fallbackText.length / 4),
  });
  return { text: params.fallbackText, provider: "demo" };
}
