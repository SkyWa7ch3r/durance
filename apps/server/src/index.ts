import { Hono } from 'hono'
import { serverHandler } from '@quiz/api'
import { serve } from '@hono/node-server'

const app = new Hono()

app.use('/rpc/*', async (c, next) => {
  const { matched, response } = await serverHandler.handle(c.req.raw, {
    prefix: '/rpc',
    context: {
      headers: c.req.raw.headers
    },
  })

  if (matched) {
    return c.newResponse(response.body, response)
  }

  await next()
})

serve({ fetch: app.fetch, port: 3000 })