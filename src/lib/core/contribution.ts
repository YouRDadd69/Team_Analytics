/**
 * BALANCED CONTRIBUTION (as specified):
 *   contribution = (damageShare + killShare) / 2
 *   damageShare  = playerDamage / teamDamage
 *   killShare    = playerKills  / teamKills
 *
 * Team totals are the sum over players VISIBLE in that match's screenshot
 * (absent players are not counted as zero, they are simply not in the match).
 *
 * Edge cases (documented behaviour):
 *  - teamKills == 0  -> killShare unavailable; contribution = damageShare.
 *  - teamDamage == 0 -> damageShare unavailable; contribution = killShare.
 *  - both totals 0   -> contribution unavailable (null).
 *  - a player's own damage/kills missing/uncertain -> that player's share for
 *    the metric is unavailable and excluded from the totals' denominator
 *    only if the value itself is missing; if ANY player's value in the match
 *    is missing/uncertain for a metric, that metric is unavailable for the
 *    whole match (otherwise shares would not be comparable).
 *
 * This is a team-internal share, NOT a team performance score and NOT an
 * official PUBG Mobile rating. Shares sum to 100% across visible players.
 */
export interface ContributionInput {
  id: string;
  damage: number | null;
  kills: number | null;
}

export interface ContributionResult {
  id: string;
  damageShare: number | null; // 0..1
  killShare: number | null; // 0..1
  contribution: number | null; // 0..1
}

function sumIfComplete(values: (number | null)[]): number | null {
  let t = 0;
  for (const v of values) {
    if (v === null) return null;
    t += v;
  }
  return t;
}

export function computeContributions(
  players: ContributionInput[],
): ContributionResult[] {
  const teamDamage = sumIfComplete(players.map((p) => p.damage));
  const teamKills = sumIfComplete(players.map((p) => p.kills));
  const dmgOk = teamDamage !== null && teamDamage > 0;
  const killOk = teamKills !== null && teamKills > 0;

  return players.map((p) => {
    const damageShare = dmgOk && p.damage !== null ? p.damage / teamDamage! : null;
    const killShare = killOk && p.kills !== null ? p.kills / teamKills! : null;
    let contribution: number | null = null;
    if (damageShare !== null && killShare !== null)
      contribution = (damageShare + killShare) / 2;
    else if (damageShare !== null) contribution = damageShare;
    else if (killShare !== null) contribution = killShare;
    return { id: p.id, damageShare, killShare, contribution };
  });
}
