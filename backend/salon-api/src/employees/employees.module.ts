import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module.js';
import { EmployeesController } from './employees.controller.js';
import { EmployeesService } from './employees.service.js';
import { MyScheduleController } from './my-schedule.controller.js';
import { SchedulesService } from './schedules.service.js';

@Module({
  imports: [MediaModule],
  controllers: [EmployeesController, MyScheduleController],
  providers: [EmployeesService, SchedulesService],
})
export class EmployeesModule {}
