import { Module } from '@nestjs/common';
import { NotificationOutboxModule } from '../notifications/notification-outbox.module.js';
import { AppointmentsController } from './appointments.controller.js';
import { AppointmentsService } from './appointments.service.js';
import { BookingEngine } from './booking-engine.js';
import { CustomerBookingsService } from './customer-bookings.service.js';
import { CustomerController } from './customer.controller.js';
import { CustomersController } from '../customers/customers.controller.js';
import { CustomersService } from '../customers/customers.service.js';
import { PublicBookingsController } from './public-bookings.controller.js';

@Module({
  imports: [NotificationOutboxModule],
  controllers: [AppointmentsController, CustomerController, CustomersController, PublicBookingsController],
  providers: [BookingEngine, AppointmentsService, CustomerBookingsService, CustomersService],
})
export class AppointmentsModule {}
