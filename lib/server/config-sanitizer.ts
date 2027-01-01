import type { MfsGatewayConfig, SmsGatewayConfig } from '../types.ts';

/**
 * Strips internal merchant/app identifiers from public (unauthenticated or student/teacher)
 * responses while preserving non-sensitive display values needed for checkout instructions.
 */
export function sanitizeMfsConfigForScope(
  config: MfsGatewayConfig,
  isAdmin: boolean
): MfsGatewayConfig {
  if (isAdmin) return config;
  return {
    defaultMonthlyFee: config.defaultMonthlyFee,
    onlineCheckoutMode: config.onlineCheckoutMode,
    bkash: {
      enabled: config.bkash?.enabled ?? false,
      merchantNumber: config.bkash?.merchantNumber || '',
      appKey: '',
      mode: config.bkash?.mode || 'Sandbox',
    },
    nagad: {
      enabled: config.nagad?.enabled ?? false,
      merchantNumber: config.nagad?.merchantNumber || '',
      merchantId: '',
      mode: config.nagad?.mode || 'Sandbox',
    },
    rocket: {
      enabled: config.rocket?.enabled ?? false,
      merchantNumber: config.rocket?.merchantNumber || '',
      billerId: '',
      mode: config.rocket?.mode || 'Sandbox',
    },
  };
}

/**
 * Hides SMS provider endpoint URLs and sender IDs from non-admin callers.
 */
export function sanitizeSmsConfigForScope(
  config: SmsGatewayConfig,
  isAdmin: boolean
): SmsGatewayConfig {
  if (isAdmin) return config;
  return {
    provider: config.provider,
    senderId: '',
    endpointUrl: '',
    apiKeyConfigured: Boolean(config.apiKeyConfigured),
    autoResultSms: Boolean(config.autoResultSms),
    autoFeeReceiptSms: Boolean(config.autoFeeReceiptSms),
  };
}
