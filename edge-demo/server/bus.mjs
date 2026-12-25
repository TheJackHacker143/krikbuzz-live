// Both hubs may see the same committed row. Only one publishes that sequence.
// Each hub still has SQL catch-up if a publish or a subscription is lost.
export async function connectBus(url, feed) {
  const { createClient } = await import('redis')
  const pub = createClient({ url }),
    sub = pub.duplicate(),
    channel = 'krikbuzz:demo'
  for (const c of [pub, sub]) {
    c.on('error', () => console.warn('Redis unavailable, using the SQL clock'))
    await c.connect()
  }
  await sub.subscribe(channel, (raw) => {
    try {
      const event = JSON.parse(raw)
      if (event.type === 'ball') feed.ingest(event)
      else feed.tick()
    } catch {
      console.warn('Bad event on demo channel')
    }
  })
  return {
    async publish(event) {
      if (!pub.isReady) return
      if (event.type === 'ball') {
        const first = await pub.set(channel + ':' + event.seq, '1', { NX: true, EX: 60 })
        if (!first) return
      }
      await pub.publish(channel, JSON.stringify(event))
    },
    close() {
      sub.destroy()
      pub.destroy()
    },
  }
}
