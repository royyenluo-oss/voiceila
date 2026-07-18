/**
 * Phase 3 Task P3.5: 对象存储适配器契约
 * 本地测试使用文件系统，生产使用 S3 兼容存储（腾讯云 COS / AWS S3 / MinIO）。
 */
export type StorageObject = {
  key: string;
  size: number;
  contentType: string;
  createdAt: string;
};

export interface ObjectStorageAdapter {
  /** 上传对象（返回对象 key） */
  put(opts: {
    bucket: string;
    key: string;
    body: Buffer;
    contentType: string;
  }): Promise<StorageObject>;

  /** 下载对象 */
  get(opts: { bucket: string; key: string }): Promise<Buffer>;

  /** 生成签名下载 URL（有效期 limited by expiresInSeconds） */
  signGetUrl(opts: { bucket: string; key: string; expiresInSeconds: number }): Promise<string>;

  /** 删除对象 */
  delete(opts: { bucket: string; key: string }): Promise<void>;
}

/** 生成随机对象 key（租户前缀 + 随机 UUID，防遍历） */
export function generateObjectKey(tenantPrefix: string, ext: string): string {
  const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${tenantPrefix}/${id}.${ext}`;
}
