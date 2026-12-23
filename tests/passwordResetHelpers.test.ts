import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidEmailAddress,
  validateDirectPasswordResetInput,
  formatPasswordResetAuthError,
} from '../src/utils/passwordResetHelpers.ts';

describe('Password Reset Validation & Firebase Auth Error Formatting', () => {
  it('validates email addresses accurately', () => {
    assert.equal(isValidEmailAddress('student@university.edu'), true);
    assert.equal(isValidEmailAddress('  user.name+1@gmail.com  '), true);
    assert.equal(isValidEmailAddress('invalid-email'), false);
    assert.equal(isValidEmailAddress(''), false);
  });

  it('validates direct password reset inputs and rejects weak, missing, or mismatched passwords', () => {
    assert.equal(
      validateDirectPasswordResetInput({
        email: 'bad-email',
        currentPassword: 'OldPassword1!',
        newPassword: 'NewPassword2!',
        confirmPassword: 'NewPassword2!',
      }),
      'Please enter a valid email address.'
    );

    assert.equal(
      validateDirectPasswordResetInput({
        email: 'student@uni.edu',
        currentPassword: '',
        newPassword: 'NewPassword2!',
        confirmPassword: 'NewPassword2!',
      }),
      'Please enter your current or emailed password.'
    );

    assert.equal(
      validateDirectPasswordResetInput({
        email: 'student@uni.edu',
        currentPassword: 'OldPassword1!',
        newPassword: '123',
        confirmPassword: '123',
      }),
      'New password must be at least 6 characters.'
    );

    assert.equal(
      validateDirectPasswordResetInput({
        email: 'student@uni.edu',
        currentPassword: 'OldPassword1!',
        newPassword: 'NewPassword2!',
        confirmPassword: 'DifferentPassword3!',
      }),
      'New passwords do not match.'
    );

    assert.equal(
      validateDirectPasswordResetInput({
        email: 'student@uni.edu',
        currentPassword: 'SamePassword1!',
        newPassword: 'SamePassword1!',
        confirmPassword: 'SamePassword1!',
      }),
      'Please choose a new password different from your current password.'
    );

    assert.equal(
      validateDirectPasswordResetInput({
        email: 'student@uni.edu',
        currentPassword: 'TempPassword1!',
        newPassword: 'MyNewPassword2!',
        confirmPassword: 'MyNewPassword2!',
      }),
      null
    );
  });

  it('formats Firebase Auth password reset error codes into clear user guidance', () => {
    assert.match(
      formatPasswordResetAuthError({ code: 'auth/invalid-credential' }, 'fallback'),
      /Current password is incorrect/
    );
    assert.match(
      formatPasswordResetAuthError({ code: 'auth/expired-action-code' }, 'fallback'),
      /expired/i
    );
    assert.match(
      formatPasswordResetAuthError({ code: 'auth/user-not-found' }, 'fallback'),
      /No account was found/
    );
    assert.equal(formatPasswordResetAuthError({}, 'Custom fallback'), 'Custom fallback');
  });
});
