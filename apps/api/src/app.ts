import "reflect-metadata"
import cookie from "@fastify/cookie"
import helmet from "@fastify/helmet"
import { NestFactory } from "@nestjs/core"
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify"
import { FILE_MIME_TYPES } from "@clinic/contracts"
import { SafeExceptionFilter } from "./common/exception.filter.js"
import { setupSwagger } from "./common/openapi.js"
import { swaggerEnabled, type Env } from "./config/env.js"
import { AppModule } from "./modules.js"

export const API_PREFIX = "api/v1"

/** Builds the HTTP app; shared by main.ts and the integration tests. */
export async function createApp(env: Env): Promise<NestFastifyApplication> {
  const hops = env.TRUST_PROXY_HOPS
  const adapter = new FastifyAdapter({
    // Behind Cloudflare → kamal-proxy; req.ip comes from X-Forwarded-For,
    // counting only the hops we control (TRUST_PROXY_HOPS).
    trustProxy: hops ? (_addr: string, hop: number) => hop < hops : true,
    bodyLimit: 1024 * 1024,
    // Signed local-store tokens (K-035) are a few hundred characters.
    routerOptions: { maxParamLength: 2048 },
    // Request logs never include bodies or query strings (PHI, KVKK).
    logger: false,
  })
  const app = await NestFactory.create<NestFastifyApplication>(AppModule.forRoot(env), adapter, {
    logger: env.NODE_ENV === "test" ? false : ["error", "warn", "log"],
  })
  // File bodies (local object store, K-035) reach the handler as a stream;
  // the store enforces the signed size limit. JSON routes refuse them.
  app
    .getHttpAdapter()
    .getInstance()
    .addContentTypeParser([...FILE_MIME_TYPES], (_req, payload, done) => done(null, payload))
  await app.register(cookie)
  await app.register(helmet, { contentSecurityPolicy: false })
  app.setGlobalPrefix(API_PREFIX)
  app.useGlobalFilters(new SafeExceptionFilter())
  if (swaggerEnabled(env)) setupSwagger(app)
  app.enableShutdownHooks()
  return app
}
