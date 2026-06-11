import { describe, it, expect } from 'vitest';
import { isDisposableEmail } from '../../../src/utils/disposable-email.js';

describe('isDisposableEmail', () => {
  it('should return true for mailinator.com', () => {
    expect(isDisposableEmail('test@mailinator.com')).toBe(true);
  });

  it('should return true for 10minutemail.com', () => {
    expect(isDisposableEmail('test@10minutemail.com')).toBe(true);
  });

  it('should return true for guerrillamail.com', () => {
    expect(isDisposableEmail('test@guerrillamail.com')).toBe(true);
  });

  it('should return true for yopmail.com', () => {
    expect(isDisposableEmail('test@yopmail.com')).toBe(true);
  });

  it('should return true for tempmail.dev', () => {
    expect(isDisposableEmail('test@tempmail.dev')).toBe(true);
  });

  it('should return true for maildrop.cc', () => {
    expect(isDisposableEmail('test@maildrop.cc')).toBe(true);
  });

  it('should return false for gmail.com', () => {
    expect(isDisposableEmail('test@gmail.com')).toBe(false);
  });

  it('should return false for outlook.com', () => {
    expect(isDisposableEmail('test@outlook.com')).toBe(false);
  });

  it('should return false for company domain', () => {
    expect(isDisposableEmail('user@flux.app')).toBe(false);
  });

  it('should handle uppercase domain', () => {
    expect(isDisposableEmail('test@MAILINATOR.COM')).toBe(true);
  });

  it('should return false for email without @', () => {
    expect(isDisposableEmail('notanemail')).toBe(false);
  });

  it('should handle subdomains correctly', () => {
    // Only exact match — subdomain of disposable is NOT blocked
    expect(isDisposableEmail('test@sub.mailinator.com')).toBe(false);
  });
});
