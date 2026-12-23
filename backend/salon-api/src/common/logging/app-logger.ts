import { ConsoleLogger } from '@nestjs/common';
import { getRequestContext } from './request-context.js';

/** JSON logs in production, with the request, user and tenant IDs on every line. */
export class AppLogger extends ConsoleLogger {
  constructor() {
    super({ json: process.env.NODE_ENV === 'production' });
  }

  protected override getJsonLogObject(...args: Parameters<ConsoleLogger['getJsonLogObject']>) {
    return Object.assign(super.getJsonLogObject(...args), getRequestContext());
  }
}
