import { Injectable } from '@nestjs/common';
import argon2 from 'argon2';
import { generateToken } from './tokens.js';

// OWASP-recommended Argon2id parameters.
const OPTIONS = { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

@Injectable()
export class PasswordService {
  private readonly decoy = argon2.hash(generateToken(), OPTIONS);

  hash(password: string): Promise<string> {
    return argon2.hash(password, OPTIONS);
  }

  /** Does the same work when there is no account, so timing does not reveal which emails exist. */
  async verify(hash: string | undefined, password: string): Promise<boolean> {
    const matches = await argon2.verify(hash ?? (await this.decoy), password);
    return hash !== undefined && matches;
  }
}
