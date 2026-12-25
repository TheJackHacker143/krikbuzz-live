// The normal single-server demo needs only MongoDB. Redis is optional for two hubs.
import { randomUUID } from 'node:crypto'
export async function connectBus(url, receive) {
  if (!url) return { publish() {}, close() {} }
  const { createClient } = await import('redis')
  const id = randomUUID()
  const channel = 'krikbuzz:demo'
  const writer = createClient({ url, disableOfflineQueue: true })
  const reader = writer.duplicate()
  for (const client of [writer, reader]) {
    client.on('error', () => console.warn('Redis connection interrupted'))
    await client.connect()
  }
  await reader.subscribe(channel, (raw) => {
    try {
      const packet = JSON.parse(raw)
      if (packet.from !== id) receive(packet.event)
    } catch {
      console.warn('Invalid Redis event')
    }
  })
  return {
    publish(event) {
      if (writer.isReady)
        writer
          .publish(channel, JSON.stringify({ from: id, event }))
          .catch(() => console.warn('Publish missed'))
    },
    close() {
      writer.destroy()
      reader.destroy()
    },
  }
}
