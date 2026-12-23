import { useLocation } from 'react-router';

/** Email links carry the token after "#", which browsers never send to a server. */
export const useLinkToken = (): string | null => new URLSearchParams(useLocation().hash.slice(1)).get('token');
