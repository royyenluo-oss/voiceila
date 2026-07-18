import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "../..");
const nginxConf = fs.readFileSync(path.join(ROOT, "deploy", "nginx", "voiceila.conf"), "utf-8");
const dockerCompose = fs.readFileSync(path.join(ROOT, "postgres", "docker-compose.yml"), "utf-8");

describe("deployment security (Task 7 + 11 + 12)", () => {
  describe("Nginx /uploads/ removal (Task 7)", () => {
    it("does not expose /uploads/ as public alias", () => {
      expect(nginxConf).not.toMatch(/location\s+\/uploads\//);
    });
  });

  describe("edge resource controls (Task 11)", () => {
    it("defines limit_req_zone for auth", () => {
      expect(nginxConf).toMatch(/limit_req_zone.*zone=auth_zone/);
    });

    it("defines limit_req_zone for paid services", () => {
      expect(nginxConf).toMatch(/limit_req_zone.*zone=paid_zone/);
    });

    it("defines limit_conn_zone", () => {
      expect(nginxConf).toMatch(/limit_conn_zone.*zone=conn_zone/);
    });

    it("has conservative default body limit (1m)", () => {
      expect(nginxConf).toMatch(/client_max_body_size\s+1m/);
    });

    it("has upload route body limit override (20m)", () => {
      expect(nginxConf).toMatch(/client_max_body_size\s+20m/);
    });

    it("applies rate limit to auth routes", () => {
      expect(nginxConf).toMatch(/location ~ \^\/api\/auth\//);
      expect(nginxConf).toMatch(/limit_req zone=auth_zone/);
    });

    it("applies rate limit to paid AI routes", () => {
      expect(nginxConf).toMatch(/limit_req zone=paid_zone/);
    });
  });

  describe("PostgREST containment (Task 12)", () => {
    it("binds gateway to loopback only", () => {
      expect(dockerCompose).toMatch(/127\.0\.0\.1:4000:80/);
      expect(dockerCompose).not.toMatch(/"4000:80"/);
    });

    it("does not use wildcard CORS", () => {
      expect(dockerCompose).not.toMatch(/CORS_ALLOWED_ORIGINS:\s*"\*"/);
    });

    it("does not use postgres as anon role", () => {
      expect(dockerCompose).not.toMatch(/PGRST_DB_ANON_ROLE:\s*postgres\b/);
    });
  });
});
