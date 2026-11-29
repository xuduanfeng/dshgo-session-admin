import { apply } from './plugin.js'

const calls = []
const tools = []

const persistence = {
  async list() {
    return [
      { header: { id: 'session-1', createdAt: 1000, cwd: '/w' }, sizeBytes: 10 },
      { header: { id: 'session-2', createdAt: 2000, cwd: '/w', origin: 'subagent', parentSession: 'session-1' }, sizeBytes: 20 },
      { header: { id: 'session-3', createdAt: 3000 }, sizeBytes: 30 },
    ]
  },
  async requireStoredLog(id) {
    if (id === 'session-3') throw new Error('decode failed')
    return { events: [{ type: 'message' }, { type: 'session/title', data: { title: id === 'session-1' ? '旧标题' : '子会话' } }] }
  },
  dshGoDeletion: {
    async delete(id) {
      if (id === 'session-404') throw Object.assign(new Error('no such session'), { code: 'not-found' })
      if (id === 'session-live') throw Object.assign(new Error('writer-held'), { code: 'writer-held' })
      calls.push(id)
    },
  },
}

const ctx = {
  get(name) {
    if (name === 'sessionPersistence') return persistence
    return undefined
  },
  tools: { register(definition) { tools.push(definition) } },
}

apply(ctx)
console.log('tools:', tools.map((tool) => tool.name).join(','))

const listed = await tools[0].execute({ limit: 10 }, {})
console.log('list:', JSON.stringify(listed))
console.log('render:', tools[0].output.render({}, listed)[0].text)

const deleted = await tools[1].execute({ sessionIds: ['session-1', 'session-404', 'session-live'] }, {})
console.log('delete:', JSON.stringify(deleted))
console.log('render:', tools[1].output.render({}, deleted)[0].text)
console.log('seam calls:', JSON.stringify(calls))

let error = ''
try {
  await tools[1].execute({}, {})
} catch (thrown) {
  error = thrown.message
}
console.log('empty args error:', error)
