import { ApiProperty } from '@nestjs/swagger';

export class HealthDto {
  @ApiProperty({ enum: ['ok', 'unavailable'] })
  status!: 'ok' | 'unavailable';

  @ApiProperty({ format: 'date-time' })
  timestamp!: string;
}

const CHECK = { enum: ['ok', 'failing'] } as const;
/** Deliberately vague, because anyone can read it. The logs have the details. */
export class OperationsDto extends HealthDto {
  @ApiProperty({ ...CHECK, description: 'The worker is running' }) worker!: 'ok' | 'failing';
  @ApiProperty({ ...CHECK, description: 'No background job failed for good in the last hour' }) jobs!: 'ok' | 'failing';
  @ApiProperty({ ...CHECK, description: 'Emails are sent on time' }) emails!: 'ok' | 'failing';
}

export class ReadinessDto extends HealthDto {
  @ApiProperty({ enum: ['up', 'down'] })
  database!: 'up' | 'down';

  @ApiProperty({ enum: ['up', 'down'] })
  redis!: 'up' | 'down';
}
