import { applyDecorators, Body, Query } from "@nestjs/common"
import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import {
  ApiBody,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiQuery,
  ApiSecurity,
  ApiUnauthorizedResponse,
  DocumentBuilder,
  SwaggerModule,
  type OpenAPIObject,
} from "@nestjs/swagger"
import { z } from "zod"
import { ZodPipe } from "./zod.pipe.js"

export const DOCS_PATH = "api/docs"

type JsonSchema = {
  type?: string
  properties?: Record<string, JsonSchema>
  required?: string[]
  description?: string
}

/** The request shape (before transforms/defaults) as OpenAPI 3.0 JSON schema. */
const toOpenApi = (schema: z.ZodType) =>
  z.toJSONSchema(schema, {
    target: "openapi-3.0",
    io: "input",
    unrepresentable: "any",
  }) as JsonSchema

/** Applies a method decorator from inside a parameter decorator. */
const onMethod = (target: object, key: string | symbol | undefined, decorator: MethodDecorator) => {
  if (key === undefined) return
  decorator(target, key, Object.getOwnPropertyDescriptor(target, key)!)
}

/**
 * Validated request body. One zod schema drives both validation (ZodPipe) and
 * the OpenAPI document, so the two cannot drift apart.
 */
export const ZodBody =
  (schema: z.ZodType): ParameterDecorator =>
  (target, key, index) => {
    Body(new ZodPipe(schema))(target, key, index)
    onMethod(target, key, ApiBody({ schema: toOpenApi(schema) as never }))
  }

/** Validated query string; each property becomes a documented query parameter. */
export const ZodQuery =
  (schema: z.ZodType): ParameterDecorator =>
  (target, key, index) => {
    Query(new ZodPipe(schema))(target, key, index)
    const json = toOpenApi(schema)
    const required = new Set(json.required ?? [])
    for (const [name, prop] of Object.entries(json.properties ?? {}))
      onMethod(
        target,
        key,
        ApiQuery({
          name,
          required: required.has(name),
          schema: prop as never,
          description: prop.description,
        }),
      )
  }

const AUTH_ERRORS = "UNAUTHENTICATED — no valid session cookie"
const FORBIDDEN_ERRORS =
  "PERMISSION_DENIED · MFA_REQUIRED · CLINIC_NOT_SELECTED · CLINIC_SUSPENDED · CSRF_FAILED"

/** Swagger side of clinic auth; used by the auth decorators in decorators.ts. */
export const ApiClinicAuth = () =>
  applyDecorators(
    ApiCookieAuth("clinic-session"),
    ApiSecurity("csrf"),
    ApiUnauthorizedResponse({ description: AUTH_ERRORS }),
    ApiForbiddenResponse({ description: FORBIDDEN_ERRORS }),
  )

export const ApiPlatformAuth = () =>
  applyDecorators(
    ApiCookieAuth("platform-session"),
    ApiSecurity("platform-csrf"),
    ApiUnauthorizedResponse({ description: AUTH_ERRORS }),
    ApiForbiddenResponse({ description: "MFA_REQUIRED · CSRF_FAILED · NO_SUPPORT_GRANT" }),
  )

export function buildOpenApi(app: NestFastifyApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle("Clinic CRM API")
    .setVersion("v1")
    .setDescription(
      [
        "Diş kliniği SaaS API'si. Oturum httpOnly cookie ile taşınır; state değiştiren her istekte",
        "`csrf` cookie'sinin değeri `x-csrf-token` header'ında gönderilmelidir.",
        "Hatalar `{ code: string }` gövdesiyle döner (ör. `VALIDATION_FAILED`, `VERSION_CONFLICT`).",
        "Bu doküman production'da kapalıdır (`SWAGGER_ENABLED`).",
      ].join(" "),
    )
    .addCookieAuth("at", { type: "apiKey", in: "cookie", name: "at" }, "clinic-session")
    .addApiKey({ type: "apiKey", in: "header", name: "x-csrf-token" }, "csrf")
    .addCookieAuth("pat", { type: "apiKey", in: "cookie", name: "pat" }, "platform-session")
    .addApiKey({ type: "apiKey", in: "header", name: "x-csrf-token" }, "platform-csrf")
    .build()
  return SwaggerModule.createDocument(app, config)
}

export function setupSwagger(app: NestFastifyApplication): void {
  SwaggerModule.setup(DOCS_PATH, app, () => buildOpenApi(app), {
    jsonDocumentUrl: `${DOCS_PATH}/openapi.json`,
    // Lets "Try it out" send the session and CSRF cookies.
    swaggerOptions: { withCredentials: true, persistAuthorization: true },
  })
}
