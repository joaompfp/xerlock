import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { expect, it } from 'vitest'
import { makeActivity } from '../testing/factories'
import ActivityDetailDock from './ActivityDetailDock.vue'

it('renders relationships when mounted without an XER resource provider', async () => {
  const activity = makeActivity()
  const app = createSSRApp({ render: () => h(ActivityDetailDock, { activity, lookup: new Map(), withNotes: false }) })
  expect(await renderToString(app)).toContain('Predecessors')
})
