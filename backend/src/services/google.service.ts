import { OAuth2Client } from 'google-auth-library';

export interface GoogleProfile {
  sub: string;
  email?: string;
  emailVerified: boolean;
  name?: string;
  picture?: string;
}

/** Mockable boundary: verify() must throw on any invalid/expired/wrong-audience token. */
export interface GoogleVerifier {
  verify(idToken: string): Promise<GoogleProfile>;
}

export function createGoogleVerifier(clientId: string): GoogleVerifier {
  const client = new OAuth2Client();
  return {
    async verify(idToken) {
      const ticket = await client.verifyIdToken({ idToken, audience: clientId });
      const p = ticket.getPayload();
      if (!p?.sub) throw new Error('no sub');
      return { sub: p.sub, email: p.email, emailVerified: p.email_verified === true, name: p.name, picture: p.picture };
    },
  };
}
