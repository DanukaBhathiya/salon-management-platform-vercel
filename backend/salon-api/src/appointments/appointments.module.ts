import { Module } from '@nestjs/common';
import { AppointmentsController } from './appointments.controller.js';
import { AppointmentsService } from './appointments.service.js';
import { BookingEngine } from './booking-engine.js';
import { CustomerBookingsService } from './customer-bookings.service.js';
import { CustomerController } from './customer.controller.js';
import { PublicBookingsController } from './public-bookings.controller.js';

@Module({
  controllers: [AppointmentsController, CustomerController, PublicBookingsController],
  providers: [BookingEngine, AppointmentsService, CustomerBookingsService],
})
export class AppointmentsModule {}
