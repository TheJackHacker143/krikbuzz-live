// Local development and tests only. A real MongoDB replica set, with one member.
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'

export async function localMongo(persist = false) {
  const options = {}
  if (persist) {
    options.dbPath = resolve('data/mongo')
    options.port = 27117
    await mkdir(options.dbPath, { recursive: true })
  }
  const args = ['--wiredTigerCacheSizeGB', '0.25']
  if (process.platform !== 'win32') args.push('--nounixsocket')
  return MongoMemoryReplSet.create({
    binary: { version: process.env.MONGOMS_VERSION || '7.0.24' },
    instanceOpts: [options],
    replSet: { count: 1, storageEngine: 'wiredTiger', args },
  })
}
