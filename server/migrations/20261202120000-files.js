import { DataTypes } from '@sequelize/core'

export async function up ({ context: queryInterface }) {
  // mariadb/mysql BLOB is limited to 64KB, use LONGBLOB there (postgres uses BYTEA, sqlite BLOB)
  const dialect = queryInterface.sequelize.dialect.name
  const blob = ['mariadb', 'mysql'].includes(dialect) ? DataTypes.BLOB('long') : DataTypes.BLOB
  await queryInterface.createTable('files', {
    path: { type: DataTypes.STRING, primaryKey: true },
    mime_type: { type: DataTypes.STRING, allowNull: false },
    size: { type: DataTypes.INTEGER, allowNull: false },
    data: { type: blob, allowNull: false },
    createdAt: { type: DataTypes.DATE, allowNull: false },
    updatedAt: { type: DataTypes.DATE, allowNull: false }
  })
}

export async function down ({ context: queryInterface }) {
  await queryInterface.dropTable('files')
}
