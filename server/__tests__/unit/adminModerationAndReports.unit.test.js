const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const mockDbState = {
  tables: {},
  columns: { listings: { deleted_at: true }, users: { created_by_admin_id: true, token_version: true } },
  inserts: [],
  updates: [],
  increments: [],
  deletes: [],
  emailCalls: [],
  queries: []
};

function mockMatchesFilters(row, filters) {
  const getCol = (col) => {
    if (col in row) return row[col];
    if (typeof col === 'string' && col.includes('.')) {
      return row[col.split('.').pop()];
    }
    return undefined;
  };

  return filters.every((f) => {
    if (f.type === 'eq') {
      return getCol(f.col) === f.val;
    }
    if (f.type === 'eqLower') {
      return String(getCol(f.col) || '').toLowerCase() === f.val;
    }
    if (f.type === 'in') {
      return f.vals.includes(getCol(f.col));
    }
    if (f.type === 'isNull') {
      const v = getCol(f.col);
      return v === null || v === undefined;
    }
    if (f.type === 'not') {
      return getCol(f.col) !== f.val;
    }
    if (f.type === 'orEq') {
      return f.clauses.some((c) => {
        if (c.type === 'eqLower') {
          return String(getCol(c.col) || '').toLowerCase() === c.val;
        }
        return getCol(c.col) === c.val;
      });
    }
    return true;
  });
}

function mockCreateQueryBuilder(rawTable) {
  const table = String(rawTable || '').split(/\s+as\s+/i)[0].trim();
  const buildInstance = (initialFilters = []) => {
    const localFilters = [...initialFilters];
    let isFirst = false;
    let isCount = false;
    let isCountDistinct = false;
    let limitVal = null;
    let pendingWrite = null;

    const resolveRows = () => {
      const raw = (mockDbState.tables[table] || []).map((r) => ({ ...r }));
      let filtered = raw.filter((r) => mockMatchesFilters(r, localFilters));
      mockDbState.queries.push({ table, localFilters: [...localFilters], matched: filtered.length });
      if (limitVal !== null) {
        filtered = filtered.slice(0, limitVal);
      }
      return filtered;
    };

    const qb = {
      where(colOrObjOrFn, opOrVal, maybeVal) {
        if (typeof colOrObjOrFn === 'function') {
          colOrObjOrFn(qb);
          return qb;
        }
        if (colOrObjOrFn && typeof colOrObjOrFn === 'object') {
          Object.entries(colOrObjOrFn).forEach(([k, v]) => {
            localFilters.push({ type: 'eq', col: k, val: v });
          });
          return qb;
        }
        if (maybeVal !== undefined) {
          if (opOrVal === '=' || opOrVal === '==') {
            localFilters.push({ type: 'eq', col: colOrObjOrFn, val: maybeVal });
          } else if (opOrVal === '!=' || opOrVal === '<>') {
            localFilters.push({ type: 'not', col: colOrObjOrFn, val: maybeVal });
          }
          return qb;
        }
        localFilters.push({ type: 'eq', col: colOrObjOrFn, val: opOrVal });
        return qb;
      },
      orWhere(col, val) {
        const prev = localFilters[localFilters.length - 1];
        if (prev && prev.type === 'eq') {
          localFilters[localFilters.length - 1] = {
            type: 'orEq',
            clauses: [{ col: prev.col, val: prev.val }, { col, val }]
          };
        } else {
          localFilters.push({ type: 'eq', col, val });
        }
        return qb;
      },
      whereRaw(sql, bindings = []) {
        const match = String(sql || '').match(/LOWER\((?:[\w]+\.)?([\w]+)\)\s*=\s*\?/i);
        if (match && bindings.length > 0) {
          localFilters.push({ type: 'eqLower', col: match[1], val: String(bindings[0]).toLowerCase() });
        }
        return qb;
      },
      andWhere(...args) {
        return qb.where(...args);
      },
      orWhereRaw(sql, bindings = []) {
        const match = String(sql || '').match(/LOWER\((?:[\w]+\.)?([\w]+)\)\s*=\s*\?/i);
        if (match && bindings.length > 0 && localFilters.length > 0) {
          const prev = localFilters[localFilters.length - 1];
          if (prev.type === 'eq' || prev.type === 'eqLower') {
            localFilters[localFilters.length - 1] = {
              type: 'orEq',
              clauses: [
                prev,
                { type: 'eqLower', col: match[1], val: String(bindings[0]).toLowerCase() }
              ]
            };
            return qb;
          }
        }
        return qb.whereRaw(sql, bindings);
      },
      clone() { return buildInstance(localFilters); },
      clearSelect() { return qb; },
      clearOrder() { return qb; },
      whereIn(col, vals) {
        localFilters.push({ type: 'in', col, vals });
        return qb;
      },
      whereNull(col) {
        localFilters.push({ type: 'isNull', col });
        return qb;
      },
      whereNotNull() {
        return qb;
      },
      whereNot(colOrObj, val) {
        if (colOrObj && typeof colOrObj === 'object') {
          Object.entries(colOrObj).forEach(([k, v]) => localFilters.push({ type: 'not', col: k, val: v }));
        } else {
          localFilters.push({ type: 'not', col: colOrObj, val });
        }
        return qb;
      },
      select() { return qb; },
      leftJoin() { return qb; },
      join() { return qb; },
      orderBy() { return qb; },
      groupBy() { return qb; },
      offset() { return qb; },
      limit(n) {
        limitVal = n;
        return qb;
      },
      count() {
        isCount = true;
        return qb;
      },
      countDistinct() {
        isCountDistinct = true;
        return qb;
      },
      first() {
        isFirst = true;
        return qb;
      },
      insert(payload) {
        const items = Array.isArray(payload) ? payload : [payload];
        mockDbState.inserts.push({ table, items });
        if (!mockDbState.tables[table]) mockDbState.tables[table] = [];
        items.forEach((item) => mockDbState.tables[table].push({ ...item }));
        pendingWrite = items;
        return qb;
      },
      update(payload) {
        mockDbState.updates.push({ table, filters: [...localFilters], payload });
        const rows = mockDbState.tables[table] || [];
        let updatedCount = 0;
        rows.forEach((row) => {
          if (mockMatchesFilters(row, localFilters)) {
            Object.entries(payload).forEach(([k, v]) => {
              if (v && typeof v === 'object' && v.__rawIncrement) {
                row[k] = Number(row[k] || 0) + v.__rawIncrement;
              } else {
                row[k] = v;
              }
            });
            updatedCount += 1;
          }
        });
        pendingWrite = updatedCount;
        return qb;
      },
      increment(col, amt = 1) {
        mockDbState.increments.push({ table, filters: [...localFilters], col, amt });
        const rows = mockDbState.tables[table] || [];
        rows.forEach((row) => {
          if (mockMatchesFilters(row, localFilters)) {
            row[col] = Number(row[col] || 0) + amt;
          }
        });
        pendingWrite = 1;
        return qb;
      },
      del() {
        mockDbState.deletes.push({ table, filters: [...localFilters] });
        mockDbState.tables[table] = (mockDbState.tables[table] || []).filter((r) => !mockMatchesFilters(r, localFilters));
        pendingWrite = 1;
        return qb;
      },
      delete() {
        return qb.del();
      },
      then(resolve, reject) {
        try {
          if (pendingWrite !== null) {
            return Promise.resolve(pendingWrite).then(resolve, reject);
          }
          const rows = resolveRows();
          if (isCount || isCountDistinct) {
            const val = isFirst ? { count: rows.length } : [{ count: rows.length }];
            return Promise.resolve(val).then(resolve, reject);
          }
          if (isFirst) {
            return Promise.resolve(rows[0]).then(resolve, reject);
          }
          return Promise.resolve(rows).then(resolve, reject);
        } catch (err) {
          return Promise.reject(err).catch(reject);
        }
      },
      catch(onRejected) {
        return qb.then(undefined, onRejected);
      }
    };

    return qb;
  };

  return buildInstance([]);
}

jest.mock('../../src/config/db', () => {
  const dbProxy = (table) => mockCreateQueryBuilder(table);
  dbProxy.fn = { now: () => new Date('2026-12-17T08:00:00.000Z') };
  dbProxy.raw = (sql) => {
    const match = String(sql || '').match(/(\w+)\s*\+\s*(\d+)/);
    return match ? { __rawIncrement: Number(match[2]), sql } : sql;
  };
  dbProxy.schema = {
    hasColumn: (table, col) => Promise.resolve(Boolean(mockDbState.columns[table]?.[col]))
  };
  dbProxy.transaction = async (callback) => {
    const trx = (table) => mockCreateQueryBuilder(table);
    trx.fn = dbProxy.fn;
    trx.raw = dbProxy.raw;
    return callback(trx);
  };
  return dbProxy;
});

jest.mock('../../src/services/email.service', () => {
  const record = (type) => (...args) => {
    mockDbState.emailCalls.push({ type, args });
    return Promise.resolve({ ok: true, id: `mock-${type}` });
  };
  return {
    sendAdminPasswordResetEmail: record('sendAdminPasswordResetEmail'),
    sendAdminAccountCreatedEmail: record('sendAdminAccountCreatedEmail'),
    sendPasswordResetCodeEmail: record('sendPasswordResetCodeEmail'),
    sendPasswordResetRequestAckEmail: record('sendPasswordResetRequestAckEmail'),
    sendVerificationDecisionEmail: record('sendVerificationDecisionEmail'),
    sendAccountWarnedEmail: record('sendAccountWarnedEmail'),
    sendAccountBannedEmail: record('sendAccountBannedEmail')
  };
});

jest.mock('../../src/controllers/admin/verification.controller', () => ({
  logAdminAction: (...args) => {
    mockDbState.inserts.push({ table: 'admin_audit_logs_hook', args });
    return Promise.resolve();
  }
}));

const env = require('../../src/config/env');
const adminAuthController = require('../../src/controllers/admin/adminAuth.controller');
const authController = require('../../src/controllers/auth.controller');
const moderationController = require('../../src/controllers/admin/moderation.controller');
const reportsController = require('../../src/controllers/admin/reports.controller');
const actualEmailService = jest.requireActual('../../src/services/email.service');

async function invokeController(handler, reqOverrides = {}) {
  const req = {
    body: {},
    params: {},
    query: {},
    cookies: {},
    headers: {},
    ip: '127.0.0.1',
    get: () => null,
    user: { id: 'user-admin-main', name: 'Root Administrator', email: 'uc.tradelink@gmail.com', role: 'admin' },
    ...reqOverrides
  };

  return new Promise((resolve) => {
    let settled = false;
    const finish = (nextErr = null) => {
      if (settled) return;
      settled = true;
      // Allow any microtask chain inside controller catch/finally to flush
      setImmediate(() => resolve({ req, res, nextErr }));
    };

    const res = {
      statusCode: 200,
      body: null,
      cookies: {},
      clearedCookies: [],
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(data) {
        this.body = data;
        finish(null);
        return this;
      },
      send(data) {
        this.body = data;
        finish(null);
        return this;
      },
      end() {
        finish(null);
        return this;
      },
      cookie(name, val, opts) {
        this.cookies[name] = { val, opts };
        return this;
      },
      clearCookie(name) {
        this.clearedCookies.push(name);
        return this;
      }
    };

    Promise.resolve(handler(req, res, (err) => finish(err || null)))
      .catch((err) => finish(err));

    setTimeout(() => finish(new Error('Controller response timed out')), 4000);
  });
}

describe('Unit Test: Admin Moderation, Root Recovery & Exportable Reports', () => {
  beforeEach(() => {
    mockDbState.tables = {
      users: [],
      listings: [],
      transactions: [],
      verification_requests: [],
      flagged_listings: [],
      trade_disputes: [],
      site_visits: [],
      admin_audit_logs: []
    };
    mockDbState.inserts = [];
    mockDbState.updates = [];
    mockDbState.increments = [];
    mockDbState.deletes = [];
    mockDbState.emailCalls = [];
    mockDbState.queries = [];
  });

  describe('Root-Email Admin Forgot Password Routing', () => {
    it('routes created-admin forgot-password 6-digit OTP strictly to root admin email (uc.tradelink@gmail.com)', async () => {
      mockDbState.tables.users.push({
        id: 'admin-sub-001',
        name: 'Banilad Moderator',
        email: 'mod.banilad@uc.edu.ph',
        student_id: '20261234',
        role: 'admin',
        campus: 'UC Banilad',
        is_banned: false,
        created_by_admin_id: 'user-admin-main'
      });

      const { res, nextErr } = await invokeController(adminAuthController.forgotPassword, {
        body: { email: 'mod.banilad@uc.edu.ph' }
      });

      expect(nextErr).toBeNull();
      expect(res.statusCode).toBe(200);

      expect(mockDbState.emailCalls).toHaveLength(1);
      const call = mockDbState.emailCalls[0];
      expect(call.type).toBe('sendAdminPasswordResetEmail');
      expect(call.args[0]).toBe('uc.tradelink@gmail.com');
      expect(call.args[1]).toMatchObject({
        isRootRecovery: true,
        targetAdmin: expect.objectContaining({
          email: 'mod.banilad@uc.edu.ph',
          name: 'Banilad Moderator'
        })
      });
      expect(call.args[1].code).toMatch(/^\d{6}$/);

      // Ensure reset_code_hash and reset_code_exp (~10 min TTL) were saved on the created admin record
      const userUpdate = mockDbState.updates.find((u) => u.table === 'users' && u.payload.reset_code_hash);
      expect(userUpdate).toBeDefined();
      expect(userUpdate.payload.reset_code_exp).toBeInstanceOf(Date);
      expect(userUpdate.payload.reset_code_exp.getTime()).toBeGreaterThan(Date.now());
    });

    it('sends root admin forgot-password OTP directly to root admin email with isRootRecovery=false', async () => {
      mockDbState.tables.users.push({
        id: 'user-admin-main',
        name: 'Root Admin',
        email: 'uc.tradelink@gmail.com',
        student_id: '99999999',
        role: 'admin',
        campus: 'UC Main',
        is_banned: false
      });

      const { res, nextErr } = await invokeController(adminAuthController.forgotPassword, {
        body: { email: 'uc.tradelink@gmail.com' }
      });

      expect(nextErr).toBeNull();
      expect(res.statusCode).toBe(200);
      expect(mockDbState.emailCalls).toHaveLength(1);
      const call = mockDbState.emailCalls[0];
      expect(call.args[0]).toBe('uc.tradelink@gmail.com');
      expect(call.args[1].isRootRecovery).toBe(false);
      expect(call.args[1].code).toMatch(/^\d{6}$/);
    });

    it('formats real sendAdminPasswordResetEmail templates without parameter swap', async () => {
      const result = await actualEmailService.sendAdminPasswordResetEmail('uc.tradelink@gmail.com', {
        code: '654321',
        targetAdmin: { name: 'Banilad Moderator', email: 'mod.banilad@uc.edu.ph', campus: 'UC Banilad', student_id: '20261234' },
        isRootRecovery: true
      });
      expect(result).toHaveProperty('ok', true);
    });
  });

  describe('Auth Boundary & Token Audience Separation', () => {
    it('rejects admin accounts on student verifyResetCode and resetPassword endpoints', async () => {
      mockDbState.tables.users.push({
        id: 'admin-sub-002',
        name: 'Sub Admin',
        email: 'sub.admin@uc.edu.ph',
        role: 'admin',
        is_banned: false,
        reset_code_hash: bcrypt.hashSync('123456', 4),
        reset_code_exp: new Date(Date.now() + 600000)
      });

      mockDbState.tables.users.push({
        id: 'stu-reset-ok',
        name: 'Student Reset',
        email: 'stu.reset@uc.edu.ph',
        student_id: '20269001',
        role: 'student',
        is_banned: false,
        reset_code_hash: bcrypt.hashSync('123456', 4),
        reset_code_exp: new Date(Date.now() + 600000)
      });

      const studentVerify = await invokeController(authController.verifyResetCode, {
        body: { email: 'stu.reset@uc.edu.ph', code: '123456' }
      });
      expect(studentVerify.res.statusCode).toBe(200);

      const verifyRes = await invokeController(authController.verifyResetCode, {
        body: { email: 'sub.admin@uc.edu.ph', code: '123456' }
      });
      const verifyStatus = verifyRes.nextErr?.statusCode || verifyRes.res.statusCode;

      const resetRes = await invokeController(authController.resetPassword, {
        body: { email: 'sub.admin@uc.edu.ph', code: '123456', newPassword: 'NewPassword@2026!' }
      });
      const resetStatus = resetRes.nextErr?.statusCode || resetRes.res.statusCode;

      expect(verifyStatus).toBe(400);
      expect(resetStatus).toBe(400);
    });

    it('rejects cross-audience refresh tokens between student auth and admin auth', async () => {
      const clientRefreshSecret = env.jwt?.refreshSecret || env.jwt?.accessSecret;
      const adminRefreshSecret = env.jwt?.adminRefreshSecret || clientRefreshSecret;

      const adminToken = jwt.sign(
        { id: 'user-admin-main', role: 'admin', token_version: 1 },
        clientRefreshSecret,
        { expiresIn: '1h', audience: 'tradelink-admin' }
      );
      const studentRes = await invokeController(authController.refreshToken, {
        cookies: { tradelink_refresh: adminToken, refreshToken: adminToken },
        body: { refreshToken: adminToken }
      });
      expect(studentRes.nextErr?.statusCode || studentRes.res.statusCode).toBe(401);

      const clientToken = jwt.sign(
        { id: 'student-1', role: 'student', token_version: 1 },
        adminRefreshSecret,
        { expiresIn: '1h', audience: 'tradelink-client' }
      );
      const adminRes = await invokeController(adminAuthController.refreshToken, {
        cookies: { tradelink_admin_refresh: clientToken, adminRefreshToken: clientToken },
        body: { refreshToken: clientToken }
      });
      expect(adminRes.nextErr?.statusCode || adminRes.res.statusCode).toBe(401);
    });
  });

  describe('Admin Moderation Controller & Root Admin Protection', () => {
    it('creates a new admin with an auto-generated 8-digit numeric ID and tracks created_by_admin_id', async () => {
      mockDbState.tables.users.push({
        id: 'user-admin-main',
        name: 'Root Admin',
        email: 'uc.tradelink@gmail.com',
        student_id: '99999999',
        role: 'admin',
        campus: 'UC Main'
      });

      const { res, nextErr } = await invokeController(moderationController.createAdmin, {
        body: {
          name: 'Cebu Campus Mod',
          email: 'mod.cebu@uc.edu.ph',
          password: 'AdminPass#2026Strong',
          campus: 'UC Banilad',
          department: 'Student Affairs'
        },
        user: { id: 'user-admin-main', name: 'Root Admin', email: 'uc.tradelink@gmail.com', role: 'admin' }
      });

      expect(nextErr).toBeNull();
      expect(res.statusCode).toBe(201);
      expect(res.body.data.admin).toBeDefined();
      expect(res.body.data.admin.role).toBe('admin');
      expect(res.body.data.admin.studentId).toMatch(/^\d{8}$/);
      expect(res.body.data.admin.passwordRecoveryTarget).toBe('uc.tradelink@gmail.com');

      const inserted = mockDbState.inserts.find((i) => i.table === 'users')?.items[0];
      expect(inserted.created_by_admin_id).toBe('user-admin-main');
      expect(inserted.password_hash).not.toBe('AdminPass#2026Strong');

      expect(mockDbState.emailCalls.some((e) => e.type === 'sendAdminAccountCreatedEmail')).toBe(true);
    });

    it('lists admin accounts along with rootAdminEmail in getAdmins', async () => {
      mockDbState.tables.users.push(
        {
          id: 'user-admin-main',
          name: 'Root Admin',
          email: 'uc.tradelink@gmail.com',
          student_id: '99999999',
          role: 'admin',
          campus: 'UC Main',
          is_verified: true
        },
        {
          id: 'admin-sub-10',
          name: 'LM Mod',
          email: 'mod.lm@uc.edu.ph',
          student_id: '20260010',
          role: 'admin',
          campus: 'UC LM',
          is_verified: true,
          created_by_admin_id: 'user-admin-main'
        }
      );

      const { res, nextErr } = await invokeController(moderationController.getAdmins);
      expect(nextErr).toBeNull();
      expect(res.statusCode).toBe(200);
      expect(res.body.data.rootAdminEmail).toBe('uc.tradelink@gmail.com');
      expect(res.body.data.admins).toHaveLength(2);
      const sub = res.body.data.admins.find((a) => a.id === 'admin-sub-10');
      expect(sub.isRootAdmin).toBe(false);
      expect(sub.passwordRecoveryTarget).toBe('uc.tradelink@gmail.com');
    });

    it('sends created-admin reset code directly to root admin email via sendAdminResetCodeToRoot', async () => {
      mockDbState.tables.users.push({
        id: 'admin-sub-22',
        name: 'METC Mod',
        email: 'mod.metc@uc.edu.ph',
        student_id: '20260022',
        role: 'admin',
        campus: 'UC METC',
        created_by_admin_id: 'user-admin-main'
      });

      const { res, nextErr } = await invokeController(moderationController.sendAdminResetCodeToRoot, {
        params: { id: 'admin-sub-22' }
      });

      expect(nextErr).toBeNull();
      expect(res.statusCode).toBe(200);
      expect(mockDbState.emailCalls).toHaveLength(1);
      expect(mockDbState.emailCalls[0].args[0]).toBe('uc.tradelink@gmail.com');
      expect(mockDbState.emailCalls[0].args[1].code).toMatch(/^\d{6}$/);
      expect(mockDbState.emailCalls[0].args[1].isRootRecovery).toBe(true);
    });

    it('protects the root admin account from ban, warn, demote, delete, and trust penalty', async () => {
      mockDbState.tables.users.push({
        id: 'user-admin-main',
        name: 'Root Admin',
        email: 'uc.tradelink@gmail.com',
        student_id: '99999999',
        role: 'admin',
        campus: 'UC Main',
        trust_score: 100
      });

      const actingSubAdmin = { id: 'admin-sub-actor', name: 'Acting Admin', email: 'actor@uc.edu.ph', role: 'admin' };
      const attempts = [
        invokeController(moderationController.banUser, { params: { id: 'user-admin-main' }, body: { reason: 'Test ban' }, user: actingSubAdmin }),
        invokeController(moderationController.warnUser, { params: { id: 'user-admin-main' }, body: { reason: 'Test warn' }, user: actingSubAdmin }),
        invokeController(moderationController.demoteAdmin, { params: { id: 'user-admin-main' }, user: actingSubAdmin }),
        invokeController(moderationController.deleteUser, { params: { id: 'user-admin-main' }, user: actingSubAdmin }),
        invokeController(moderationController.adjustUserTrustScore, { params: { id: 'user-admin-main' }, body: { delta: -10, reason: 'Penalty' }, user: actingSubAdmin })
      ];

      const results = await Promise.all(attempts);
      results.forEach(({ res, nextErr }) => {
        const status = nextErr?.statusCode || res.statusCode;
        expect(status).toBe(403);
      });
    });

    it('bumps token_version and clears refresh_token_hash on banUser and demoteAdmin', async () => {
      mockDbState.tables.users.push(
        {
          id: 'student-bad-1',
          name: 'Suspended Student',
          email: 'bad.student@uc.edu.ph',
          role: 'student',
          campus: 'UC Main',
          token_version: 2,
          refresh_token_hash: 'hashed-refresh-1',
          is_banned: false
        },
        {
          id: 'admin-sub-99',
          name: 'Sub Admin Demote',
          email: 'sub99@uc.edu.ph',
          role: 'admin',
          campus: 'UC Main',
          token_version: 4,
          refresh_token_hash: 'hashed-refresh-2',
          is_banned: false
        }
      );

      const banRes = await invokeController(moderationController.banUser, {
        params: { id: 'student-bad-1' },
        body: { reason: 'Repeated scam behavior' }
      });
      expect(banRes.nextErr).toBeNull();
      expect(banRes.res.statusCode).toBe(200);
      const bannedRow = mockDbState.tables.users.find((u) => u.id === 'student-bad-1');
      expect(bannedRow.is_banned).toBe(true);
      expect(bannedRow.refresh_token_hash).toBeNull();
      expect(bannedRow.token_version).toBeGreaterThan(2);

      const demoteRes = await invokeController(moderationController.demoteAdmin, {
        params: { id: 'admin-sub-99' }
      });
      expect(demoteRes.nextErr).toBeNull();
      expect(demoteRes.res.statusCode).toBe(200);
      const demotedRow = mockDbState.tables.users.find((u) => u.id === 'admin-sub-99');
      expect(demotedRow.role).toBe('student');
      expect(demotedRow.refresh_token_hash).toBeNull();
      expect(demotedRow.token_version).toBeGreaterThan(4);
    });
  });

  describe('Reports Controller (Summary, Details & Audit Trail)', () => {
    it('computes KPIs and 8-campus distribution in getSummaryReport', async () => {
      mockDbState.tables.users.push(
        { id: 'stu-1', role: 'student', campus: 'UC Main', is_verified: true, is_banned: false, created_at: '2026-12-01T10:00:00Z' },
        { id: 'adm-1', role: 'admin', campus: 'UC Main', is_verified: true, is_banned: false, created_at: '2026-12-01T10:00:00Z' }
      );
      mockDbState.tables.listings.push({
        id: 'lst-1',
        title: 'Engineering Calculus Book',
        category: 'Books',
        trade_mode: 'buy_sell',
        price: 450,
        quantity: 2,
        status: 'active',
        campus: 'UC Main',
        deleted_at: null,
        created_at: '2026-12-02T10:00:00Z'
      });
      mockDbState.tables.transactions.push({
        id: 'tx-1',
        trade_mode: 'buy_sell',
        amount: 350,
        status: 'completed',
        listing_campus: 'UC Main',
        created_at: '2026-12-03T10:00:00Z',
        completed_at: '2026-12-04T10:00:00Z'
      });
      mockDbState.tables.verification_requests.push({ status: 'pending' });
      mockDbState.tables.flagged_listings.push({ status: 'removed' });
      mockDbState.tables.trade_disputes.push({ status: 'open' });
      mockDbState.tables.site_visits.push({ visitor_hash: 'v1' }, { visitor_hash: 'v2' });

      const { res, nextErr } = await invokeController(reportsController.getSummaryReport, {
        query: {}
      });

      expect(nextErr).toBeNull();
      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(res.body.data.kpi.totalStudents).toBe(1);
      expect(res.body.data.kpi.totalAdmins).toBe(1);
      expect(res.body.data.kpi.activeListings).toBe(1);
      expect(res.body.data.kpi.grossInventoryValue).toBe(900);
      expect(res.body.data.kpi.completedTrades).toBe(1);
      expect(res.body.data.kpi.completedVolume).toBe(350);
      expect(res.body.data.campusDistribution).toHaveLength(8);
      expect(res.body.data.moderation.verifications.pending).toBe(1);
      expect(res.body.data.moderation.flags.removed).toBe(1);
      expect(res.body.data.moderation.disputes.open).toBe(1);
    });

    it('redacts password_hash, refresh_token_hash, reset_code_hash, and id_photo_url in getDetailsReport', async () => {
      mockDbState.tables.users.push({
        id: 'stu-secret-1',
        name: 'Student One',
        email: 'stu1@uc.edu.ph',
        student_id: '20261111',
        role: 'student',
        campus: 'UC Main',
        department: 'CCS',
        is_verified: true,
        trust_score: 95,
        completed_trades: 3,
        warnings_count: 0,
        is_banned: false,
        password_hash: '$2a$12$secret',
        refresh_token_hash: 'secret-refresh-hash',
        reset_code_hash: 'secret-reset-hash',
        id_photo_url: 'https://private.bucket/kyc-id.jpg',
        created_at: '2026-12-01T10:00:00Z'
      });

      const usersRes = await invokeController(reportsController.getDetailsReport, {
        query: { dataset: 'users' }
      });
      expect(usersRes.nextErr).toBeNull();
      expect(usersRes.res.statusCode).toBe(200);
      expect(usersRes.res.body.data.rows).toHaveLength(1);
      const serializedRow = JSON.stringify(usersRes.res.body.data.rows[0]);
      expect(serializedRow).not.toContain('password_hash');
      expect(serializedRow).not.toContain('refresh_token_hash');
      expect(serializedRow).not.toContain('reset_code_hash');
      expect(serializedRow).not.toContain('id_photo_url');
      expect(serializedRow).not.toContain('secret-refresh-hash');
      expect(serializedRow).not.toContain('kyc-id.jpg');

      const allRes = await invokeController(reportsController.getDetailsReport, {
        query: { dataset: 'all' }
      });
      expect(allRes.nextErr).toBeNull();
      expect(allRes.res.statusCode).toBe(200);
      expect(allRes.res.body.data.dataset).toBe('all');
      const allSerialized = JSON.stringify(allRes.res.body.data.rows);
      expect(allSerialized).not.toContain('secret-refresh-hash');
      expect(allSerialized).not.toContain('secret-reset-hash');
    });

    it('records export action via auditReportExport', async () => {
      const { res, nextErr } = await invokeController(reportsController.auditReportExport, {
        body: {
          reportType: 'summary',
          format: 'pdf',
          rowCount: 15,
          filters: { campus: 'All' }
        }
      });

      expect(nextErr).toBeNull();
      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('success');
      expect(mockDbState.inserts.some((i) => i.table === 'admin_audit_logs_hook')).toBe(true);
    });
  });
});
