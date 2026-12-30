import { Injectable } from '@nestjs/common';
import type { BillingSettings } from './billing-settings.js';

/**
 * How a business pays an invoice. An online gateway would implement this, return an address
 * to send the owner to, and confirm payments through a webhook with a verified signature.
 * None is chosen yet, so payments are made by bank transfer and recorded by a Super Admin.
 */
export abstract class PaymentProvider {
  /** Null when payment is not possible at the moment. */
  abstract instructions(settings: BillingSettings): string | null;
}

@Injectable()
export class BankTransferProvider extends PaymentProvider {
  instructions({ paymentInstructions }: BillingSettings): string | null {
    return paymentInstructions;
  }
}
