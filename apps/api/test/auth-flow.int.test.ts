import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findSessionByTokenHash, findUserById } from '@hanji/db';
import { DELETE_ACCOUNT_CONFIRMATION } from '@hanji/schemas';
import { hashToken, SESSION_COOKIE_NAME } from '../src/auth/session.js';
import { TestClient } from './test-client.js';
import { createTestApp, type TestApp } from './app.js';

const REGISTRATION_CODE = 'test-invite-code';
const AUTH_PREFIX = '/api/v1/auth';
const LOGOUT_URL = `${AUTH_PREFIX}/logout`;
const ME_URL = '/api/v1/me';

const TEST_EMAIL = 'test@example.com';
const TEST_PASSWORD = 'thisIsALongEnoughPassword';

describe('authentication flow', () => {
  let testApp: TestApp;
  let testClient: TestClient;

  beforeAll(async () => {
    testApp = await createTestApp({
      env: { REGISTRATION_CODE },
    });
    testClient = new TestClient(testApp.app, testApp.config.WEB_ORIGIN);
  });

  afterAll(async () => {
    await testApp.dispose();
  });

  it('should register, access the current user, log out, and reject subsequent access', async () => {
    // 1. register user
    const registerRes = await testClient.registerAndLogin({
      email: TEST_EMAIL,
      password: TEST_PASSWORD,
      inviteCode: REGISTRATION_CODE,
    });
    expect(registerRes.statusCode).toBe(201);

    // 2. access /me
    const meRes = await testClient.request({
      method: 'GET',
      url: ME_URL,
    });
    expect(meRes.statusCode).toBe(200);

    // 3. logout
    const logoutRes = await testClient.request({
      method: 'POST',
      url: LOGOUT_URL,
    });
    expect(logoutRes.statusCode).toBe(204);

    // 4. try to access /me again, verify old token no longer works
    const afterLogoutRes = await testClient.request({
      method: 'GET',
      url: ME_URL,
    });
    expect(afterLogoutRes.statusCode).toBe(401);
  });

  it('persists the provided timeZone on registration', async () => {
    const registerRes = await testClient.registerAndLogin({
      email: 'tz-user@example.com',
      password: TEST_PASSWORD,
      inviteCode: REGISTRATION_CODE,
      timeZone: 'America/Vancouver',
    });
    expect(registerRes.statusCode).toBe(201);

    const meRes = await testClient.request({
      method: 'GET',
      url: ME_URL,
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json<{ user: { settings: { timeZone: string } } }>().user.settings.timeZone).toBe(
      'America/Vancouver'
    );
  });

  it('rejects DELETE /me without valid confirmation and deletes the account when confirmed', async () => {
    const deleteEmail = 'delete-me@example.com';
    const registerRes = await testClient.registerAndLogin({
      email: deleteEmail,
      password: TEST_PASSWORD,
      inviteCode: REGISTRATION_CODE,
    });
    expect(registerRes.statusCode).toBe(201);
    const {
      user: { id: userId },
    } = registerRes.json<{ user: { id: string } }>();

    const sessionCookie = registerRes.cookies.find((cookie) => cookie.name === SESSION_COOKIE_NAME);
    expect(sessionCookie?.value).toBeTruthy();
    const tokenHash = hashToken(sessionCookie!.value);
    expect(await findSessionByTokenHash(testApp.db, tokenHash)).toBeDefined();

    const missingBodyRes = await testClient.request({
      method: 'DELETE',
      url: ME_URL,
    });
    expect(missingBodyRes.statusCode).toBe(400);

    const wrongConfirmationRes = await testClient.request({
      method: 'DELETE',
      url: ME_URL,
      payload: { confirmation: 'WRONG' },
    });
    expect(wrongConfirmationRes.statusCode).toBe(400);

    const stillThereRes = await testClient.request({
      method: 'GET',
      url: ME_URL,
    });
    expect(stillThereRes.statusCode).toBe(200);

    const deleteRes = await testClient.request({
      method: 'DELETE',
      url: ME_URL,
      payload: { confirmation: DELETE_ACCOUNT_CONFIRMATION },
    });
    expect(deleteRes.statusCode).toBe(204);

    const afterDeleteRes = await testClient.request({
      method: 'GET',
      url: ME_URL,
    });
    expect(afterDeleteRes.statusCode).toBe(401);

    expect(await findUserById(testApp.db, userId)).toBeUndefined();
    expect(await findSessionByTokenHash(testApp.db, tokenHash)).toBeUndefined();
  });
});
