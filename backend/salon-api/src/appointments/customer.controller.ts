import { Body, Controller, Get, Header, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type AuthContext, CurrentAuth, SignedIn } from '../access/access.decorators.js';
import { ApiEnvelope } from '../common/api/response.js';
import { RateLimit } from '../common/rate-limit/rate-limit.guard.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AvailabilityDto, AvailabilityQuery, CustomerAppointmentQuery, CustomerBookingDto, CustomerBookingPageDto, CustomerProfileDto, ReasonDto, RescheduleDto } from './appointment.dto.js';
import { CustomerBookingsService } from './customer-bookings.service.js';

const PROFILE = { fullName: true, phone: true } as const;

/** The signed-in person's own details and bookings, at every salon. */
@ApiTags('customer')
@Controller('customers/me')
export class CustomerController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: CustomerBookingsService,
  ) {}

  @Get()
  @SignedIn()
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope(CustomerProfileDto)
  profile(@CurrentAuth() { userId }: AuthContext): Promise<CustomerProfileDto> {
    return this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: PROFILE });
  }

  @Put()
  @SignedIn()
  @ApiEnvelope(CustomerProfileDto)
  updateProfile(@CurrentAuth() { userId }: AuthContext, @Body() { fullName, phone }: CustomerProfileDto): Promise<CustomerProfileDto> {
    return this.prisma.user.update({ where: { id: userId }, data: { fullName, phone }, select: PROFILE });
  }

  @Get('appointments')
  @SignedIn()
  @ApiEnvelope(CustomerBookingPageDto)
  list(@CurrentAuth() { userId }: AuthContext, @Query() query: CustomerAppointmentQuery): Promise<CustomerBookingPageDto> {
    return this.bookings.list(userId, query);
  }

  @Get('appointments/:id')
  @SignedIn()
  @ApiEnvelope(CustomerBookingDto)
  get(@CurrentAuth() { userId }: AuthContext, @Param('id', ParseUUIDPipe) id: string): Promise<CustomerBookingDto> {
    return this.bookings.get({ userId, id });
  }

  @Get('appointments/:id/availability')
  @SignedIn()
  @ApiEnvelope(AvailabilityDto)
  availability(
    @CurrentAuth() { userId }: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: AvailabilityQuery,
  ): Promise<AvailabilityDto> {
    return this.bookings.rescheduleAvailability({ userId, id }, query);
  }

  @Post('appointments/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @SignedIn()
  @RateLimit({ by: 'user', limit: 30, windowSeconds: 3600 })
  @ApiEnvelope(CustomerBookingDto)
  cancel(
    @CurrentAuth() { userId }: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { reason }: ReasonDto,
  ): Promise<CustomerBookingDto> {
    return this.bookings.cancel({ userId, id }, userId, reason);
  }

  @Post('appointments/:id/reschedule')
  @HttpCode(HttpStatus.OK)
  @SignedIn()
  @RateLimit({ by: 'user', limit: 30, windowSeconds: 3600 })
  @ApiEnvelope(CustomerBookingDto)
  reschedule(
    @CurrentAuth() { userId }: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RescheduleDto,
  ): Promise<CustomerBookingDto> {
    return this.bookings.reschedule({ userId, id }, userId, dto);
  }
}
