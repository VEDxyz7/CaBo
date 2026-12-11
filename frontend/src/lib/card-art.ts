import type { CardIdentity } from '@/game/types';

/** Shared presentation artwork only; identities must already be authorized by the viewer projection. */
export const CARD_BACK_ART = '/cinematic/cards/cabo-back-v2.webp';
export const cardFaceArt = (identity: CardIdentity, bodyOnly=false) => `/cinematic/cards/faces-v3/${identity.rank}-${identity.suit}${bodyOnly?'-body':''}.svg`;
