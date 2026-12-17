/**
 * Add created_by_admin_id on users to track created administrator accounts.
 */
exports.up = async function (knex) {
  const hasUsers = await knex.schema.hasTable('users');
  if (!hasUsers) return;

  const hasCol = await knex.schema.hasColumn('users', 'created_by_admin_id');
  if (!hasCol) {
    await knex.schema.alterTable('users', (table) => {
      table.string('created_by_admin_id', 36).nullable().defaultTo(null);
      table.index(['created_by_admin_id'], 'idx_users_created_by_admin');
    });
  }
};

exports.down = async function (knex) {
  const hasUsers = await knex.schema.hasTable('users');
  if (!hasUsers) return;

  const hasCol = await knex.schema.hasColumn('users', 'created_by_admin_id');
  if (hasCol) {
    await knex.schema.alterTable('users', (table) => {
      table.dropIndex(['created_by_admin_id'], 'idx_users_created_by_admin').catch(() => {});
      table.dropColumn('created_by_admin_id');
    }).catch(() => {});
  }
};
