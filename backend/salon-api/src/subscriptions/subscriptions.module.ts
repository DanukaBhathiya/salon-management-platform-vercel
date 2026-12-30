import { Module } from '@nestjs/common';
import { BankTransferProvider, PaymentProvider } from './payment-provider.js';
import { SubscriptionsController } from './subscriptions.controller.js';
import { SubscriptionsService } from './subscriptions.service.js';

@Module({
  controllers: [SubscriptionsController],
  providers: [SubscriptionsService, { provide: PaymentProvider, useClass: BankTransferProvider }],
  exports: [SubscriptionsService],
})
export class SubscriptionsModule {}
