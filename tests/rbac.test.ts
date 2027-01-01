import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_ADMIN_TAB_IDS,
  DEFAULT_ROLE_PERMISSIONS,
  getDefaultLandingTab,
  getRequiredModuleForMutation,
  resolveEffectivePermissions,
} from '../lib/rbac.ts';

test('Role defaults follow strict least-privilege assignments', () => {
  assert.deepEqual(resolveEffectivePermissions('Accountant'), ['billing']);
  assert.deepEqual(resolveEffectivePermissions('Exam Controller'), ['examinations']);
  assert.deepEqual(resolveEffectivePermissions('Institute Manager'), [
    'students',
    'documents',
    'cms',
  ]);
  assert.equal(resolveEffectivePermissions('Admin').length, ALL_ADMIN_TAB_IDS.length);
  assert.equal(getDefaultLandingTab('Accountant'), 'billing');
  assert.equal(getDefaultLandingTab('Exam Controller'), 'examinations');
  assert.equal(getDefaultLandingTab('Institute Manager'), 'students');
});

test('Custom permissions override defaults, strip system, and allow deny-all', () => {
  assert.deepEqual(
    resolveEffectivePermissions('Institute Manager', ['students', 'system', 'invalid_tab', 'students']),
    ['students']
  );
  assert.deepEqual(resolveEffectivePermissions('Accountant', []), []);
  assert.equal(getDefaultLandingTab('Accountant', []), null);
  // Admin always retains full access even if an empty array is passed
  assert.equal(resolveEffectivePermissions('Admin', []).length, ALL_ADMIN_TAB_IDS.length);
  assert.equal(DEFAULT_ROLE_PERMISSIONS.Accountant.includes('system'), false);
});

test('Mutation module map fails closed to super_admin for unknown and sensitive actions', () => {
  assert.equal(getRequiredModuleForMutation('deleteExam'), 'examinations');
  assert.equal(getRequiredModuleForMutation('createInvoice'), 'billing');
  assert.equal(getRequiredModuleForMutation('updateCMSConfig'), 'cms');
  assert.equal(getRequiredModuleForMutation('addStudent'), 'students');
  assert.equal(getRequiredModuleForMutation('addAdminUser'), 'super_admin');
  assert.equal(getRequiredModuleForMutation('updateInstituteRules'), 'super_admin');
  assert.equal(getRequiredModuleForMutation('unknownFutureAction'), 'super_admin');
});
