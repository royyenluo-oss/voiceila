import type { Pool } from "pg";

export type LegalConfig = {
  termsContent: string;
  privacyContent: string;
  updatedAt: string | null;
};

const DEFAULT_TERMS = `用户协议（占位）

使用本系统即表示您同意按届时公示的条款使用服务。正式售卖前请由法务提供完整《用户协议》并在管理后台配置。`;

const DEFAULT_PRIVACY = `隐私政策（占位）

我们将说明如何收集、使用与保护您的个人信息。正式售卖前请由法务提供完整《隐私政策》并在管理后台配置。`;

export const AGREEMENT_WARN_TEXT =
  "请先勾选已阅读并同意《用户协议》和《隐私政策》";

export async function getLegalConfig(pool: Pool): Promise<LegalConfig> {
  try {
    const r = await pool.query<{ terms_content: string; privacy_content: string; updated_at: string | null }>(
      `SELECT terms_content, privacy_content, updated_at::text FROM system_config WHERE id = 1 LIMIT 1`
    );
    const row = r.rows[0];
    return {
      termsContent: row?.terms_content?.trim() || DEFAULT_TERMS,
      privacyContent: row?.privacy_content?.trim() || DEFAULT_PRIVACY,
      updatedAt: row?.updated_at ?? null,
    };
  } catch {
    return { termsContent: DEFAULT_TERMS, privacyContent: DEFAULT_PRIVACY, updatedAt: null };
  }
}

export async function upsertLegalConfig(
  pool: Pool,
  patch: { termsContent?: string; privacyContent?: string }
): Promise<LegalConfig> {
  const cur = await getLegalConfig(pool);
  const terms = patch.termsContent !== undefined ? patch.termsContent : cur.termsContent;
  const privacy = patch.privacyContent !== undefined ? patch.privacyContent : cur.privacyContent;

  await pool.query(
    `INSERT INTO system_config (id, terms_content, privacy_content, updated_at)
     VALUES (1, $1, $2, now())
     ON CONFLICT (id) DO UPDATE SET
       terms_content = EXCLUDED.terms_content,
       privacy_content = EXCLUDED.privacy_content,
       updated_at = now()`,
    [terms, privacy]
  );
  return getLegalConfig(pool);
}
