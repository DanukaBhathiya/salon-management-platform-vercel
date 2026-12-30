import { Body, Controller, Get, Header, Headers, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { type AuthContext, Public, PublicOrSignedIn, VisitorAuth } from '../access/access.decorators.js';
import { ApiEnvelope } from '../common/api/response.js';
import { RateLimit } from '../common/rate-limit/rate-limit.guard.js';
import { AvailabilityDto, AvailabilityQuery, CreateBookingDto, CustomerBookingDto, NewAvailabilityQuery, NewBookingDto, ReasonDto, RescheduleDto } from './appointment.dto.js';
import { CustomerBookingsService } from './customer-bookings.service.js';

const HOUR = 3600;
// A header, because addresses are saved in logs and browser history.
const TOKEN_HEADER = 'X-Booking-Token';
const BookingToken = () => ApiHeader({ name: TOKEN_HEADER, required: true, description: 'The secret given when the booking was made' });
const GUEST_READ = { by: 'ip', limit: 300, windowSeconds: HOUR } as const;
const GUEST_CHANGE = { by: 'ip', limit: 60, windowSeconds: HOUR } as const;

@ApiTags('public')
@Controller('public')
export class PublicBookingsController {
  constructor(private readonly bookings: CustomerBookingsService) {}

  @Get('salons/:slug/availability')
  @Public()
  @RateLimit({ by: 'ip', limit: 600, windowSeconds: HOUR })
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope(AvailabilityDto)
  availability(@Param('slug') slug: string, @Query() query: NewAvailabilityQuery): Promise<AvailabilityDto> {
    return this.bookings.availability(slug, query);
  }

  /** Works for guests. When signed in, the booking also appears in the person's account. */
  @Post('appointments')
  @PublicOrSignedIn()
  @RateLimit({ by: 'ip', limit: 60, windowSeconds: HOUR }, { by: 'user', limit: 20, windowSeconds: HOUR })
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope(NewBookingDto, HttpStatus.CREATED)
  create(@Body() dto: CreateBookingDto, @VisitorAuth() auth: AuthContext | null): Promise<NewBookingDto> {
    return this.bookings.create(dto, auth?.userId ?? null);
  }

  @Get('appointments/:reference')
  @Public()
  @RateLimit(GUEST_READ)
  @Header('Cache-Control', 'no-store')
  @BookingToken()
  @ApiEnvelope(CustomerBookingDto)
  get(@Param('reference') reference: string, @Headers(TOKEN_HEADER) token?: string): Promise<CustomerBookingDto> {
    return this.bookings.get({ reference, token });
  }

  @Get('appointments/:reference/availability')
  @Public()
  @RateLimit(GUEST_READ)
  @Header('Cache-Control', 'no-store')
  @BookingToken()
  @ApiEnvelope(AvailabilityDto)
  rescheduleAvailability(
    @Param('reference') reference: string,
    @Query() query: AvailabilityQuery,
    @Headers(TOKEN_HEADER) token?: string,
  ): Promise<AvailabilityDto> {
    return this.bookings.rescheduleAvailability({ reference, token }, query);
  }

  @Post('appointments/:reference/cancel')
  @HttpCode(HttpStatus.OK)
  @Public()
  @RateLimit(GUEST_CHANGE)
  @BookingToken()
  @ApiEnvelope(CustomerBookingDto)
  cancel(
    @Param('reference') reference: string,
    @Body() { reason }: ReasonDto,
    @Headers(TOKEN_HEADER) token?: string,
  ): Promise<CustomerBookingDto> {
    return this.bookings.cancel({ reference, token }, null, reason);
  }

  @Post('appointments/:reference/reschedule')
  @HttpCode(HttpStatus.OK)
  @Public()
  @RateLimit(GUEST_CHANGE)
  @BookingToken()
  @ApiEnvelope(CustomerBookingDto)
  reschedule(
    @Param('reference') reference: string,
    @Body() dto: RescheduleDto,
    @Headers(TOKEN_HEADER) token?: string,
  ): Promise<CustomerBookingDto> {
    return this.bookings.reschedule({ reference, token }, null, dto);
  }
}
