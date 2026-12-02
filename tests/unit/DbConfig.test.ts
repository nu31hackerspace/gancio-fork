import { describe, expect, it } from 'vitest'
import { resolve } from 'node:path'
import { Sequelize, type AbstractDialect, type Options } from '@sequelize/core'
import { ConfigSchema, DbSchema, parseEnvDb } from '../../server/services/config'

const baseDir = process.env.GANCIO_DATA || process.cwd()

describe('Database URL configuration', () => {
  it('parses postgres and postgresql URLs (string and object)', () => {
    const fromString = DbSchema.parse('postgres://alice:secret@db.example.com:5432/gancio?ssl=true')
    expect(fromString).toEqual({
      dialect: 'postgres',
      url: 'postgres://alice:secret@db.example.com:5432/gancio?ssl=true'
    })

    const sequelize = new Sequelize(fromString as Options<AbstractDialect>)
    expect(sequelize.dialect.name).toBe('postgres')
    expect(sequelize.options.replication.write).toMatchObject({
      host: 'db.example.com',
      port: 5432,
      user: 'alice',
      password: 'secret',
      database: 'gancio',
      ssl: true
    })

    const fromObject = DbSchema.parse({
      dialect: 'postgresql',
      url: 'postgresql://bob:pw@localhost:5433/mydb?sslmode=require'
    })
    expect(fromObject).toEqual({
      dialect: 'postgres',
      url: 'postgresql://bob:pw@localhost:5433/mydb?ssl=true'
    })
    const sequelizeSslMode = new Sequelize(fromObject as Options<AbstractDialect>)
    expect(sequelizeSslMode.options.replication.write).toMatchObject({
      host: 'localhost',
      port: 5433,
      user: 'bob',
      password: 'pw',
      database: 'mydb',
      ssl: true
    })
  })

  it('parses mariadb URLs and initializes Sequelize', () => {
    const db = DbSchema.parse({ url: 'mariadb://gancio:pass@127.0.0.1:3306/gancio?connectTimeout=2000' })
    expect(db).toEqual({
      dialect: 'mariadb',
      url: 'mariadb://gancio:pass@127.0.0.1:3306/gancio?connectTimeout=2000'
    })

    const sequelize = new Sequelize(db as Options<AbstractDialect>)
    expect(sequelize.dialect.name).toBe('mariadb')
    expect(sequelize.options.replication.write).toMatchObject({
      host: '127.0.0.1',
      port: 3306,
      user: 'gancio',
      password: 'pass',
      database: 'gancio',
      connectTimeout: 2000
    })
  })

  it('converts sqlite URLs to storage paths and connects to in-memory sqlite', async () => {
    for (const memUrl of ['sqlite::memory:', 'sqlite://:memory:', 'sqlite3::memory:']) {
      const memDb = DbSchema.parse(memUrl)
      expect(memDb).toEqual({
        dialect: 'sqlite3',
        storage: ':memory:'
      })
      expect('url' in memDb).toBe(false)
    }

    const sequelize = new Sequelize({
      ...DbSchema.parse('sqlite::memory:'),
      pool: { max: 1, idle: Infinity, maxUses: Infinity }
    } as Options<AbstractDialect>)
    await sequelize.authenticate()
    await sequelize.close()

    expect(DbSchema.parse('sqlite:./data/gancio.sqlite')).toEqual({
      dialect: 'sqlite3',
      storage: resolve(baseDir, './data/gancio.sqlite')
    })

    expect(DbSchema.parse('sqlite://gancio.sqlite')).toEqual({
      dialect: 'sqlite3',
      storage: resolve(baseDir, 'gancio.sqlite')
    })

    expect(DbSchema.parse('sqlite:///tmp/gancio.sqlite')).toEqual({
      dialect: 'sqlite3',
      storage: '/tmp/gancio.sqlite'
    })
  })

  it('accepts db URL string or object in ConfigSchema', () => {
    const baseConfig = {
      baseurl: 'http://localhost:13120',
      log_path: 'logs',
      user_locale: 'user_locale',
      upload_path: 'uploads',
      plugins_path: 'plugins'
    }

    const withStringDb = ConfigSchema.parse({
      ...baseConfig,
      db: 'postgres://gancio:gancio@localhost:5432/gancio'
    })
    expect(withStringDb.db).toEqual({
      dialect: 'postgres',
      url: 'postgres://gancio:gancio@localhost:5432/gancio'
    })

    const withObjectDb = ConfigSchema.parse({
      ...baseConfig,
      db: { url: 'mariadb://gancio:gancio@localhost:3306/gancio' }
    })
    expect(withObjectDb.db).toEqual({
      dialect: 'mariadb',
      url: 'mariadb://gancio:gancio@localhost:3306/gancio'
    })
  })

  it('reads GANCIO_DB_URL and DATABASE_URL from environment variables', () => {
    expect(parseEnvDb({
      GANCIO_DB_URL: 'postgres://envuser:envpass@pg.internal:5432/gancio_prod'
    })).toEqual({
      dialect: 'postgres',
      url: 'postgres://envuser:envpass@pg.internal:5432/gancio_prod'
    })

    expect(parseEnvDb({
      DATABASE_URL: 'mariadb://paas:secret@db.internal:3306/app'
    })).toEqual({
      dialect: 'mariadb',
      url: 'mariadb://paas:secret@db.internal:3306/app'
    })

    // GANCIO_DB_URL takes precedence over DATABASE_URL
    expect(parseEnvDb({
      GANCIO_DB_URL: 'sqlite::memory:',
      DATABASE_URL: 'postgres://other@localhost/other'
    })).toEqual({
      dialect: 'sqlite3',
      storage: ':memory:'
    })

    // Defaults to sqlite when no env vars are provided
    expect(parseEnvDb({})).toEqual({
      dialect: 'sqlite3',
      storage: resolve(baseDir, 'gancio.sqlite')
    })
  })

  it('rejects invalid URLs, unsupported protocols, and mismatched dialects', () => {
    expect(() => DbSchema.parse('not-a-valid-url')).toThrow(/Invalid database URL/)
    expect(() => DbSchema.parse({ url: 'mysql://localhost:3306/gancio' })).toThrow(/Unsupported database URL protocol/)
    expect(() => DbSchema.parse({ url: 'http://localhost:13120/gancio' })).toThrow(/Unsupported database URL protocol/)
    expect(() => DbSchema.parse({ dialect: 'mariadb', url: 'postgres://localhost:5432/gancio' })).toThrow(/does not match URL protocol/)
    expect(() => DbSchema.parse('sqlite:')).toThrow(/SQLite database URL must specify a storage path/)
  })
})
