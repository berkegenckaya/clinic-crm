import "reflect-metadata"
import cookie from "@fastify/cookie"
import helmet from "@fastify/helmet"
import { NestFactory } from "@nestjs/core"
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify"
import { SafeExceptionFilter } from "./common/exception.filter.js"
import { setupSwagger } from "./common/openapi.js"
import { swaggerEnabled, type Env } from "./config/env.js"
import { AppModule } from "./modules.js"

export const API_PREFIX = "api/v1"

/** Builds the HTTP app; shared by main.ts and the integration tests. */
export async function createApp(env: Env): Promise<NestFastifyApplication> {
  const adapter = new FastifyAdapter({
    // Behind Cloudflare → kamal-proxy; req.ip comes from X-Forwarded-For.
    trustProxy: true,
    bodyLimit: 1024 * 1024,
    // Request logs never include bodies or query strings (PHI, KVKK).
    logger: false,
  })
  const app = await NestFactory.create<NestFastifyApplication>(AppModule.forRoot(env), adapter, {
    logger: env.NODE_ENV === "test" ? false : ["error", "warn", "log"],
  })
  await app.register(cookie)
  await app.register(helmet, { contentSecurityPolicy: false })
  app.setGlobalPrefix(API_PREFIX)
  app.useGlobalFilters(new SafeExceptionFilter())
  if (swaggerEnabled(env)) setupSwagger(app)
  app.enableShutdownHooks()
  return app
}
