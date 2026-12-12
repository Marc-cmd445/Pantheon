import { withFailover } from './failover.mjs';
import { loadProviders } from './providers.mjs';

export const getMatches = (league, providers = loadProviders(), failover = withFailover) =>
  failover(providers, (p, key) => p.matches(key, league));
export const getScorers = (league, providers = loadProviders(), failover = withFailover) =>
  failover(providers, (p, key) => p.scorers(key, league));
