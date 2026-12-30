import { z } from 'zod';

// Its faster mode builds code from text, which the Content Security Policy forbids.
z.config({ jitless: true });
