// 反恐大战 · 区内连锁对枪 + 包逻辑 + 回合结算（GDD §4.3 / §6.2 / §6.3 / §6.4）
// 流程：① 非包区连锁 → ② 包区连锁（含包转移）→ ③ 包区最终对决（条件触发）
// 任一步骤出现一方全灭 → 立即按 §4.3 判胜负；包丢失 → 守方立即胜。

import { duel } from './duel.js';
import { REGIONS } from '../config/constants.js';

// 区内列表：按出战顺序排列
export function regionList(fighters, region) {
  return fighters.filter((f) => f.region === region).sort((x, y) => x.order - y.order);
}

// 区内连锁对枪（GDD §6.4 伪代码）：首对首，胜者留场挑战对方下一位，败者阵亡。
// 击杀归属由连锁顺序自然产生；胜者疲劳跨场累计（chain 自增，供 6.1 疲劳系数使用）。
// ctx: { mapId, region, stage, isBombRegion, bombHolderIndex? }
// 返回 { attkAlive, deffAlive, events, bomb }；bomb 仅包区返回 { held, holder?, holderIndex }。
export function resolveRegion(attk, deff, ctx, rng, duelFn = duel) {
  const events = [];
  let i = 0;
  let j = 0;
  let holderIdx = ctx.isBombRegion ? (ctx.bombHolderIndex ?? 0) : -1;

  while (i < attk.length && j < deff.length) {
    const ev = duelFn(attk[i], deff[j], ctx, rng);
    const aWon = ev.winner === 'a';
    const winner = aWon ? attk[i] : deff[j];
    const loser = aWon ? deff[j] : attk[i];
    winner.kills += 1;
    winner.chain += 1; // 疲劳计数：下轮对枪按 0.92^(chain−1) 衰减
    loser.alive = false;
    loser.deaths += 1;
    events.push({
      type: 'DUEL',
      region: ctx.region,
      stage: ctx.stage || 'REGION',
      winnerSide: winner.side,
      winnerCard: winner.cardId,
      winnerIdx: winner.idx,
      loserCard: loser.cardId,
      loserIdx: loser.idx,
      p: ev.p,
      detail: { a: ev.a, b: ev.b },
    });
    if (aWon) {
      j += 1;
    } else {
      if (ctx.isBombRegion && holderIdx === i) holderIdx = i + 1; // 带包人阵亡 → 包按出战顺序转移
      i += 1;
    }
  }

  const attkAlive = attk.slice(i);
  const deffAlive = deff.slice(j);

  let bomb = null;
  if (ctx.isBombRegion) {
    if (holderIdx < attk.length) {
      bomb = { held: true, holder: attk[holderIdx], holderIndex: holderIdx };
    } else {
      bomb = { held: false }; // 同区无攻方存活 → 包被回收
    }
  }
  return { attkAlive, deffAlive, events, bomb };
}

function finishRound(round, r) {
  const kills = { T: 0, CT: 0 };
  for (const side of ['T', 'CT']) {
    for (const f of round.sides[side].fighters) kills[side] += f.kills;
  }
  round.result = { attackerSide: round.attackerSide, ...r, kills };
  return round.result;
}

// 完整回合结算：非包区 → 包区 → 包区最终对决（GDD §5 GUNFIGHT）
// round: { attackerSide, sides: { T: { fighters }, CT: { fighters } } }
// 返回 round.result = { winType, winnerSide, plantHappened, plantedBy, kills, events 见 state.events }
export function resolveRound(round, ctx, rng, duelFn = duel) {
  const attackerSide = round.attackerSide;
  const defenderSide = attackerSide === 'T' ? 'CT' : 'T';
  const attkAll = round.sides[attackerSide].fighters;
  const deffAll = round.sides[defenderSide].fighters;

  const planter = attkAll.find((f) => f.planter);
  if (!planter) throw new Error('进攻方未指定带包人');
  const bombRegion = planter.region;
  const otherRegion = REGIONS.find((r) => r !== bombRegion);

  const events = [];

  // ① 非包区连锁
  const nb = resolveRegion(
    regionList(attkAll, otherRegion),
    regionList(deffAll, otherRegion),
    { ...ctx, region: otherRegion, stage: 'REGION', isBombRegion: false },
    rng,
    duelFn,
  );
  events.push(...nb.events);

  // 防守方全灭 → 进攻方胜；包仍被攻方持有 → 爆炸胜利（GDD §4.3 分支1）
  if (deffAll.every((f) => !f.alive)) {
    events.push({ type: 'BOMB', event: 'HELD_ELIMINATION' });
    return finishRound(round, {
      winType: 'ELIM_DEFENDERS', winnerSide: attackerSide,
      plantHappened: false, plantedBy: null, events,
    });
  }

  // ② 包区连锁（带包人阵亡 → 按出战顺序转移同区下一位）
  const bombAttk = regionList(attkAll, bombRegion);
  const bombDeff = regionList(deffAll, bombRegion);
  const holderIndexInList = bombAttk.findIndex((f) => f.planter);
  const br = resolveRegion(
    bombAttk, bombDeff,
    { ...ctx, region: bombRegion, stage: 'REGION', isBombRegion: true, bombHolderIndex: holderIndexInList },
    rng,
    duelFn,
  );
  events.push(...br.events);

  // 包丢失：同区无攻方存活 → 回合立即结束，防守方胜（GDD §6.3.2 / §4.3 分支4）
  if (!br.bomb.held) {
    events.push({ type: 'BOMB', event: 'LOST' });
    return finishRound(round, {
      winType: 'BOMB_LOST', winnerSide: defenderSide,
      plantHappened: false, plantedBy: null, events,
    });
  }

  // 下包：包区连锁结束仍有攻方存活 → 下包成功（+$300/人，无论最终输赢）
  const plantedBy = br.bomb.holder.idx;
  br.bomb.holder.planted = true;
  events.push({ type: 'BOMB', event: 'PLANT', by: br.bomb.holder.cardId, byIdx: plantedBy });

  // 防守方全灭 → 进攻方爆炸胜利（GDD §4.3 分支1）
  const deffAlive = deffAll.filter((f) => f.alive);
  if (deffAlive.length === 0) {
    return finishRound(round, {
      winType: 'ELIM_DEFENDERS', winnerSide: attackerSide,
      plantHappened: true, plantedBy, events,
    });
  }

  // ③ 包区最终对决：双方幸存 → 全体幸存者（不分 A/B）在包区对决，疲劳跨阶段延续（GDD §6.3.3）
  // 幸存者合并顺序：包区幸存者在前、非包区在后，各自保持区内出战顺序
  const attkFinale = [...br.attkAlive, ...nb.attkAlive];
  const deffFinale = [...br.deffAlive, ...nb.deffAlive];
  const fin = resolveRegion(
    attkFinale, deffFinale,
    { ...ctx, region: bombRegion, stage: 'FINALE', isBombRegion: false },
    rng,
    duelFn,
  );
  events.push(...fin.events);

  if (fin.deffAlive.length === 0) {
    // 攻胜 = 爆炸（GDD §4.3 分支3）
    return finishRound(round, {
      winType: 'EXPLOSION', winnerSide: attackerSide,
      plantHappened: true, plantedBy, events,
    });
  }
  // 守胜 = 拆包
  return finishRound(round, {
    winType: 'DEFUSE', winnerSide: defenderSide,
    plantHappened: true, plantedBy, events,
  });
}
