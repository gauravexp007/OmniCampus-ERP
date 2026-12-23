import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPortalLoginUrl,
  extractPortalLoginParamsFromLocation,
} from '../src/utils/portalUrlHelpers.ts';

describe('Approval Email Forced-Login & Password Generation URL Helpers', () => {
  it('builds a forced-login portal URL with prefilled email and rewrites ais-dev to ais-pre', () => {
    const url = buildPortalLoginUrl({
      email: 'Student.One@Example.edu',
      role: 'Student',
      overrideOrigin: 'https://ais-dev-abc123.run.app',
      pathname: '/',
    });

    assert.equal(
      url,
      'https://ais-pre-abc123.run.app/?mode=portalLogin&email=student.one%40example.edu&role=Student'
    );
  });

  it('builds a Generate New Password URL with action=resetPassword while preserving custom domains', () => {
    const url = buildPortalLoginUrl({
      email: 'faculty@omnicampus.edu',
      role: 'Faculty',
      action: 'resetPassword',
      overrideOrigin: 'https://erp.omnicampus.edu',
      pathname: '/',
    });

    assert.equal(
      url,
      'https://erp.omnicampus.edu/?mode=portalLogin&email=faculty%40omnicampus.edu&role=Faculty&action=resetPassword'
    );
  });

  it('extracts forced login and reset-modal parameters cleanly from both portalLogin and legacy studentLogin modes', () => {
    const parsedLogin = extractPortalLoginParamsFromLocation(
      '?mode=portalLogin&email=alice%40uni.edu&role=Student'
    );
    assert.deepEqual(parsedLogin, {
      email: 'alice@uni.edu',
      role: 'Student',
      openReset: false,
    });

    const parsedReset = extractPortalLoginParamsFromLocation(
      '?mode=studentLogin&email=bob%40uni.edu&action=resetPassword'
    );
    assert.deepEqual(parsedReset, {
      email: 'bob@uni.edu',
      role: 'Student',
      openReset: true,
    });

    assert.equal(extractPortalLoginParamsFromLocation('?mode=qrAttendance&sid=1&tok=2'), null);
    assert.equal(extractPortalLoginParamsFromLocation(''), null);
  });
});
