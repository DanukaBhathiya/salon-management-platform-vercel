import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module.js';
import { PublicSalonsController } from './public-salons.controller.js';
import { SalonController } from './salon.controller.js';
import { SalonService } from './salon.service.js';

@Module({ imports: [MediaModule], controllers: [SalonController, PublicSalonsController], providers: [SalonService] })
export class SalonModule {}
