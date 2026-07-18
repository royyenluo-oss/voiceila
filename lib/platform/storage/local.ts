/**
 * Phase 3 Task P3.5: 本地文件系统存储适配器（开发/测试用）
 * 生产环境使用 S3 兼容适配器。
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { ObjectStorageAdapter, StorageObject } from "./types";

export class LocalStorageAdapter implements ObjectStorageAdapter {
  constructor(private rootDir: string) {}

  async put(opts: { bucket: string; key: string; body: Buffer; contentType: string }): Promise<StorageObject> {
    const dir = path.join(this.rootDir, opts.bucket, path.dirname(opts.key));
    await fs.mkdir(dir, { recursive: true });
    const fullPath = path.join(this.rootDir, opts.bucket, opts.key);
    await fs.writeFile(fullPath, opts.body);
    return {
      key: opts.key,
      size: opts.body.length,
      contentType: opts.contentType,
      createdAt: new Date().toISOString(),
    };
  }

  async get(opts: { bucket: string; key: string }): Promise<Buffer> {
    const fullPath = path.join(this.rootDir, opts.bucket, opts.key);
    return fs.readFile(fullPath);
  }

  async signGetUrl(opts: { bucket: string; key: string; expiresInSeconds: number }): Promise<string> {
    // 本地存储返回 API 路由路径（需鉴权）
    return `/api/storage/raw/${opts.bucket}/${opts.key}`;
  }

  async delete(opts: { bucket: string; key: string }): Promise<void> {
    const fullPath = path.join(this.rootDir, opts.bucket, opts.key);
    await fs.unlink(fullPath).catch(() => {});
  }
}
