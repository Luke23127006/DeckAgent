import { z } from 'zod'
import {
  mcpAuthModes,
  mcpOAuthStatuses,
  mcpServerIdPattern,
  mcpTemplateCategories,
  mcpTransports,
  type McpOAuthCompleteBody,
  type McpOAuthStartResponse,
  type McpServerDeleteBody,
  type McpServerListResponse,
  type McpServerSaveBody,
  type McpServerView,
  type McpTemplate,
  type McpTemplatesResponse,
  type McpTemplateField,
  type McpTestResponse,
  type McpToolView,
} from './mcp.ts'
import { isProviderBaseUrl } from './provider-validation.ts'
import { RequestValidationError } from './request-validation.ts'
import { invalidResponse, nonEmptyText, nonNegativeInt } from './validation-primitives.ts'

const mcpServerIdSchema = z.string().regex(mcpServerIdPattern)
const envKeySchema = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,127}$/)
const headerKeySchema = z.string().regex(/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,128}$/)

const headerValueSchema = z
  .string()
  .max(8192)
  .refine(value => value.isWellFormed() && !/[\r\n]/.test(value))

const envValueSchema = z
  .string()
  .max(8192)
  .refine(value => value.isWellFormed())

const mcpLabelSchema = nonEmptyText.max(200)

const cssValueSchema = z
  .string()
  .max(4096)
  .refine(value => value.isWellFormed())

function invalidBody(): never {
  throw new RequestValidationError('INVALID_REQUEST', 'Request payload is invalid')
}

function stdioSaveBodySchema() {
  return z.strictObject({
    transport: z.literal('stdio'),
    label: mcpLabelSchema,
    templateId: z.string().regex(mcpServerIdPattern).optional(),
    enabled: z.boolean(),
    timeoutMs: z.number().int().min(5_000).max(300_000).optional(),
    expectedVersion: nonNegativeInt,
    command: nonEmptyText.max(1024),
    args: z.array(cssValueSchema).max(200).optional(),
    env: z
      .record(envKeySchema, envValueSchema)
      .refine(value => Object.keys(value).length <= 100)
      .optional(),
    secretEnvKeys: z.array(envKeySchema).max(100).optional(),
  })
}

function remoteSaveBodySchema(allowedLocalHosts: readonly string[]) {
  const urlSchema = z
    .string()
    .min(1)
    .max(2048)
    .refine(value => isProviderBaseUrl(value, allowedLocalHosts))
  return z.strictObject({
    transport: z.enum(['http', 'sse']),
    label: mcpLabelSchema,
    templateId: z.string().regex(mcpServerIdPattern).optional(),
    enabled: z.boolean(),
    timeoutMs: z.number().int().min(5_000).max(300_000).optional(),
    expectedVersion: nonNegativeInt,
    url: urlSchema,
    authMode: z.enum(mcpAuthModes).optional(),
    headers: z
      .record(headerKeySchema, headerValueSchema)
      .refine(value => Object.keys(value).length <= 100)
      .optional(),
    secretHeaderKeys: z.array(headerKeySchema).max(100).optional(),
  })
}

const deleteServerBodySchema = z.strictObject({
  expectedVersion: nonNegativeInt,
})

const toolViewSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(200)
    .refine(value => value.isWellFormed()),
  description: z.string().max(4096).optional(),
  readOnlyHint: z.boolean().optional(),
  inputSchema: z.record(z.string(), z.unknown()).optional(),
})

const serverViewSchema = z.object({
  id: mcpServerIdSchema,
  label: z.string(),
  templateId: z.string().optional(),
  transport: z.enum(mcpTransports),
  enabled: z.boolean(),
  authMode: z.enum(mcpAuthModes),
  oauthStatus: z.enum(mcpOAuthStatuses),
  command: z.string().optional(),
  args: z.array(z.string()).optional(),
  envKeys: z.array(z.string()).optional(),
  secretEnvKeys: z.array(z.string()).optional(),
  url: z.string().optional(),
  headerKeys: z.array(z.string()).optional(),
  secretHeaderKeys: z.array(z.string()).optional(),
  timeoutMs: nonNegativeInt,
  lastTestedAt: z
    .string()
    .refine(value => Number.isFinite(Date.parse(value)))
    .optional(),
  toolCount: nonNegativeInt.optional(),
})

const serverListResponseSchema = z.object({
  servers: z.array(serverViewSchema),
  version: nonNegativeInt,
})

const testResponseSchema = z.object({
  ok: z.boolean(),
  latencyMs: z.number().refine(value => Number.isFinite(value) && value >= 0),
  tools: z.array(toolViewSchema),
  authRequired: z.boolean().optional(),
  errorCode: z.string().max(100).optional(),
  detail: z.string().max(4096).optional(),
})

const oauthStartResponseSchema = z.object({
  authorizeUrl: z.string().min(1).max(2048),
  state: z.string().min(1).max(512),
  redirectUri: z.string().min(1).max(2048),
})

const oauthCompleteBodySchema = z.strictObject({
  code: z
    .string()
    .min(1)
    .max(4096)
    .refine(value => value.trim().length > 0 && value.isWellFormed() && !/\s/.test(value)),
  state: z
    .string()
    .min(1)
    .max(512)
    .refine(value => value.trim().length > 0 && value.isWellFormed() && !/\s/.test(value)),
})

const templateFieldSchema = z.object({
  key: z.string().min(1).max(128),
  label: z.string().min(1).max(200),
  secret: z.boolean(),
  required: z.boolean().optional(),
  placeholder: z.string().max(200).optional(),
})

const templateSchema = z.object({
  id: z.string().min(1).max(100),
  label: z.string().min(1).max(200),
  description: z.string().max(1000),
  category: z.enum(mcpTemplateCategories),
  transport: z.enum(mcpTransports),
  authMode: z.enum(mcpAuthModes),
  command: z.string().optional(),
  args: z.array(z.string()).optional(),
  url: z.string().optional(),
  envFields: z.array(templateFieldSchema).optional(),
  headerFields: z.array(templateFieldSchema).optional(),
})

const templatesResponseSchema = z.object({
  templates: z.array(templateSchema),
})

function buildToolView(data: z.infer<typeof toolViewSchema>): McpToolView {
  return {
    name: data.name,
    ...(data.description === undefined ? {} : { description: data.description }),
    ...(data.readOnlyHint === undefined ? {} : { readOnlyHint: data.readOnlyHint }),
    ...(data.inputSchema === undefined ? {} : { inputSchema: { ...data.inputSchema } }),
  }
}

function buildServerView(data: z.infer<typeof serverViewSchema>): McpServerView {
  return {
    id: data.id,
    label: data.label,
    ...(data.templateId === undefined ? {} : { templateId: data.templateId }),
    transport: data.transport,
    enabled: data.enabled,
    authMode: data.authMode,
    oauthStatus: data.oauthStatus,
    ...(data.command === undefined ? {} : { command: data.command }),
    ...(data.args === undefined ? {} : { args: data.args }),
    ...(data.envKeys === undefined ? {} : { envKeys: data.envKeys }),
    ...(data.secretEnvKeys === undefined ? {} : { secretEnvKeys: data.secretEnvKeys }),
    ...(data.url === undefined ? {} : { url: data.url }),
    ...(data.headerKeys === undefined ? {} : { headerKeys: data.headerKeys }),
    ...(data.secretHeaderKeys === undefined ? {} : { secretHeaderKeys: data.secretHeaderKeys }),
    timeoutMs: data.timeoutMs,
    ...(data.lastTestedAt === undefined ? {} : { lastTestedAt: data.lastTestedAt }),
    ...(data.toolCount === undefined ? {} : { toolCount: data.toolCount }),
  }
}

function buildTemplateField(data: z.infer<typeof templateFieldSchema>): McpTemplateField {
  return {
    key: data.key,
    label: data.label,
    secret: data.secret,
    ...(data.required === undefined ? {} : { required: data.required }),
    ...(data.placeholder === undefined ? {} : { placeholder: data.placeholder }),
  }
}

function buildTemplate(data: z.infer<typeof templateSchema>): McpTemplate {
  return {
    id: data.id,
    label: data.label,
    description: data.description,
    category: data.category,
    transport: data.transport,
    authMode: data.authMode,
    ...(data.command === undefined ? {} : { command: data.command }),
    ...(data.args === undefined ? {} : { args: data.args }),
    ...(data.url === undefined ? {} : { url: data.url }),
    ...(data.envFields === undefined ? {} : { envFields: data.envFields.map(buildTemplateField) }),
    ...(data.headerFields === undefined ? {} : { headerFields: data.headerFields.map(buildTemplateField) }),
  }
}

export function decodeMcpServerId(value: unknown): string {
  const parsed = mcpServerIdSchema.safeParse(value)
  if (!parsed.success) invalidBody()
  return parsed.data
}

export function decodeMcpServerSaveBody(value: unknown, allowedLocalHosts: readonly string[] = []): McpServerSaveBody {
  const schema = z.union([stdioSaveBodySchema(), remoteSaveBodySchema(allowedLocalHosts)])
  const parsed = schema.safeParse(value)
  if (!parsed.success) invalidBody()
  const data = parsed.data
  if (data.transport === 'stdio') {
    return {
      transport: 'stdio',
      label: data.label,
      ...(data.templateId === undefined ? {} : { templateId: data.templateId }),
      enabled: data.enabled,
      ...(data.timeoutMs === undefined ? {} : { timeoutMs: data.timeoutMs }),
      expectedVersion: data.expectedVersion,
      command: data.command,
      ...(data.args === undefined ? {} : { args: data.args }),
      ...(data.env === undefined ? {} : { env: { ...data.env } }),
      ...(data.secretEnvKeys === undefined ? {} : { secretEnvKeys: data.secretEnvKeys }),
    }
  }
  return {
    transport: data.transport,
    label: data.label,
    ...(data.templateId === undefined ? {} : { templateId: data.templateId }),
    enabled: data.enabled,
    ...(data.timeoutMs === undefined ? {} : { timeoutMs: data.timeoutMs }),
    expectedVersion: data.expectedVersion,
    url: data.url,
    ...(data.authMode === undefined ? {} : { authMode: data.authMode }),
    ...(data.headers === undefined ? {} : { headers: { ...data.headers } }),
    ...(data.secretHeaderKeys === undefined ? {} : { secretHeaderKeys: data.secretHeaderKeys }),
  }
}

export function decodeMcpServerDeleteBody(value: unknown): McpServerDeleteBody {
  const parsed = deleteServerBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  return parsed.data
}

export function decodeMcpServerListResponse(value: unknown): McpServerListResponse {
  const parsed = serverListResponseSchema.safeParse(value)
  if (!parsed.success) invalidResponse()
  return {
    servers: parsed.data.servers.map(buildServerView),
    version: parsed.data.version,
  }
}

export function decodeMcpTestResponse(value: unknown): McpTestResponse {
  const parsed = testResponseSchema.safeParse(value)
  if (!parsed.success) invalidResponse()
  const data = parsed.data
  return {
    ok: data.ok,
    latencyMs: data.latencyMs,
    tools: data.tools.map(buildToolView),
    ...(data.authRequired === undefined ? {} : { authRequired: data.authRequired }),
    ...(data.errorCode === undefined ? {} : { errorCode: data.errorCode }),
    ...(data.detail === undefined ? {} : { detail: data.detail }),
  }
}

export function decodeMcpOAuthStartResponse(value: unknown): McpOAuthStartResponse {
  const parsed = oauthStartResponseSchema.safeParse(value)
  if (!parsed.success) invalidResponse()
  return {
    authorizeUrl: parsed.data.authorizeUrl,
    state: parsed.data.state,
    redirectUri: parsed.data.redirectUri,
  }
}

export function decodeMcpOAuthCompleteBody(value: unknown): McpOAuthCompleteBody {
  const parsed = oauthCompleteBodySchema.safeParse(value)
  if (!parsed.success) invalidBody()
  return { code: parsed.data.code, state: parsed.data.state }
}

export function decodeMcpTemplatesResponse(value: unknown): McpTemplatesResponse {
  const parsed = templatesResponseSchema.safeParse(value)
  if (!parsed.success) invalidResponse()
  return { templates: parsed.data.templates.map(buildTemplate) }
}
