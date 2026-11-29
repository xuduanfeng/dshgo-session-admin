// dshgo-session-admin — list and permanently delete sessions on the local DSH engine.
//
// Only node builtins are imported: the profile loader loads this plugin from an
// arbitrary absolute path whose module resolution does not cover @deepseek-ai/*.
//
// Deletion goes through the engine's own lifecycle seam
// (`sessionPersistence.dshGoDeletion.delete`), which fences the session, removes
// its subagent tree, writes the tombstone and deletes only session artifacts —
// the workspace is never touched.

const PLUGIN_NAME = 'dshgo-session-admin'
const LIST_TOOL = 'session_list'
const DELETE_TOOL = 'session_delete'

function str(value) {
  return typeof value === 'string' ? value : ''
}

function num(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function lastTitle(events) {
  if (!Array.isArray(events)) return ''
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event?.type !== 'session/title') continue
    const title = str(event?.data?.title) || str(event?.data?.name)
    if (title.length > 0) return title
  }
  return ''
}

async function readTitle(persistence, sessionId) {
  if (typeof persistence.requireStoredLog !== 'function') return ''
  try {
    const log = await persistence.requireStoredLog(sessionId)
    return lastTitle(log?.events)
  } catch {
    return ''
  }
}

const listParameters = {
  type: 'object',
  properties: {
    limit: { type: 'number', description: '最多返回多少条，默认 500，上限 2000' },
    includeSubagents: { type: 'boolean', description: '是否包含子代理会话，默认 false' },
    withTitles: { type: 'boolean', description: '是否读取每个会话的标题（较慢，默认 true）' },
  },
  additionalProperties: false,
}

const listOutputSchema = {
  type: 'object',
  properties: {
    total: { type: 'number' },
    returned: { type: 'number' },
    sessions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          sessionId: { type: 'string' },
          title: { type: 'string' },
          createdAt: { type: 'number' },
          cwd: { type: 'string' },
          sizeBytes: { type: 'number' },
        },
        required: ['sessionId'],
        additionalProperties: false,
      },
    },
  },
  required: ['total', 'returned', 'sessions'],
  additionalProperties: false,
}

async function runList(args, exec, ctx) {
  const persistence = ctx.get('sessionPersistence')
  if (persistence === undefined || persistence === null) {
    throw new Error('当前引擎没有 sessionPersistence 服务，无法列出会话')
  }
  const limit = typeof args.limit === 'number' && args.limit > 0 ? Math.min(Math.floor(args.limit), 2000) : 500
  const includeSubagents = args.includeSubagents === true
  const withTitles = args.withTitles !== false
  const snapshots = await persistence.list()
  const visible = snapshots.filter((snapshot) => includeSubagents || snapshot?.header?.origin !== 'subagent')
  const sessions = []
  for (const snapshot of visible) {
    const header = snapshot?.header ?? {}
    const sessionId = str(header.id)
    if (sessionId.length === 0) continue
    const title = withTitles ? await readTitle(persistence, sessionId) : ''
    sessions.push({
      sessionId,
      title,
      ...(header.createdAt === undefined ? {} : { createdAt: header.createdAt }),
      ...(str(header.cwd).length > 0 ? { cwd: str(header.cwd) } : {}),
      ...(snapshot.sizeBytes === undefined ? {} : { sizeBytes: snapshot.sizeBytes }),
    })
  }
  sessions.sort((left, right) => (right.createdAt ?? 0) - (left.createdAt ?? 0))
  const returned = sessions.slice(0, limit)
  return { total: sessions.length, returned: returned.length, sessions: returned }
}

const deleteParameters = {
  type: 'object',
  properties: {
    sessionId: { type: 'string', description: '要删除的单个会话 id（session-…）' },
    sessionIds: {
      type: 'array',
      items: { type: 'string' },
      description: '要批量删除的会话 id 列表；与 sessionId 二选一或同时给',
    },
  },
  additionalProperties: false,
}

const deleteOutputSchema = {
  type: 'object',
  properties: {
    deleted: { type: 'number' },
    deletedIds: { type: 'array', items: { type: 'string' } },
    failed: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          sessionId: { type: 'string' },
          reason: { type: 'string' },
        },
        required: ['sessionId', 'reason'],
        additionalProperties: false,
      },
    },
  },
  required: ['deleted', 'failed'],
  additionalProperties: false,
}

async function runDelete(args, exec, ctx) {
  const persistence = ctx.get('sessionPersistence')
  if (persistence === undefined || persistence === null) {
    throw new Error('当前引擎没有 sessionPersistence 服务，无法删除会话')
  }
  const seam = persistence.dshGoDeletion
  if (seam === undefined || seam === null || typeof seam.delete !== 'function') {
    throw new Error('当前引擎没有暴露会话删除接口（sessionPersistence.dshGoDeletion），请升级 dsh-Go')
  }
  const wanted = []
  const single = str(args.sessionId).trim()
  if (single.length > 0) wanted.push(single)
  if (Array.isArray(args.sessionIds)) {
    for (const item of args.sessionIds) {
      const id = str(item).trim()
      if (id.length > 0) wanted.push(id)
    }
  }
  const unique = [...new Set(wanted)]
  if (unique.length === 0) throw new Error('需要 sessionId 或 sessionIds')

  const deletedIds = []
  const failed = []
  for (const sessionId of unique) {
    try {
      // The seam fences the id, disposes an idle live agent, cascades subagent
      // children, tombstones the artifact and only removes session files.
      await seam.delete(sessionId, {})
      deletedIds.push(sessionId)
    } catch (error) {
      const code = str(error?.code)
      const message = str(error?.message) || String(error)
      failed.push({ sessionId, reason: code.length > 0 ? `${code}: ${message}` : message })
    }
  }
  return { deleted: deletedIds.length, deletedIds, failed }
}

function renderList(value) {
  const lines = [`共 ${value.total} 个会话，返回 ${value.returned} 个`]
  for (const session of value.sessions ?? []) {
    const when = session.createdAt === undefined ? '' : new Date(session.createdAt).toISOString().slice(0, 16).replace('T', ' ')
    lines.push(`- ${session.sessionId}  ${session.title || '(无标题)'}  ${when}`)
  }
  return lines.join('\n')
}

function renderDelete(value) {
  const lines = [`已删除 ${value.deleted} 个会话`]
  for (const id of value.deletedIds ?? []) lines.push(`✔ ${id}`)
  for (const item of value.failed ?? []) lines.push(`✘ ${item.sessionId}：${item.reason}`)
  return lines.join('\n')
}

export function apply(ctx) {
  ctx.tools.register({
    name: LIST_TOOL,
    description: [
      '列出本机引擎里的会话（id、标题、创建时间），用于核对库里到底有哪些会话。',
      '默认不含子代理会话；withTitles=false 可跳过标题读取（更快）。',
    ].join(' '),
    parameters: listParameters,
    output: {
      schema: listOutputSchema,
      render: (_args, value) => [{ type: 'text', text: renderList(value) }],
    },
    presentCall: () => ({ card: 'generic', title: '会话列表', kind: 'read' }),
    async execute(args, exec) {
      return runList(args, exec, ctx)
    },
  })

  ctx.tools.register({
    name: DELETE_TOOL,
    description: [
      '把会话从本机引擎永久删除（等同 App 里长按 › 永久删除）：只删会话记录与其子代理会话树，不动工作区文件。',
      '支持单个 sessionId 或批量 sessionIds；删除不存在的 id 会出现在 failed 里并给出原因。',
      '正在运行（有活跃 agent/未完成输入）的会话会被拒绝，请先结束它。',
    ].join(' '),
    parameters: deleteParameters,
    output: {
      schema: deleteOutputSchema,
      render: (_args, value) => [{ type: 'text', text: renderDelete(value) }],
    },
    presentCall: (args) => ({ card: 'generic', title: '删除会话', kind: 'read', rawInput: str(args.sessionId) }),
    async execute(args, exec) {
      return runDelete(args, exec, ctx)
    },
  })
}

export const name = PLUGIN_NAME
export const inject = ['tools', 'sessions', 'sessionPersistence']
