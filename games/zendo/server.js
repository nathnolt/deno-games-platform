import { hasHumanMaster, MACHINE, masterSeat, meta, MONDO_SECONDS } from './shared.js';
import { analyzeKoan, koanSize, mutateKoan, normalizeKoan, randomKoan } from './geometry.js';
import { evalRule, randomRule, ruleText, sanitizeRule, usesSymmetry } from './rules.js';

const MAX_KOANS = 160;
const SEARCH_BUDGET = 2400; // candidate koans tried before a guess is accepted
const SEARCH_PER_TICK = 120; // keeps each tick short (~30 ms), so other rooms never stutter
const SEARCH_MIN_SECONDS = 1.2; // the master "contemplates" at least this long
const BOT_INTERVAL = { slow: 40, normal: 20 };

class ZendoGame {
  constructor(ctx) {
    this.ctx = ctx;
    this.s = ctx.settings;
    this.W = this.s.gridW;
    this.H = this.s.gridH;
    this.rng = Math.random;
    this.time = 0;
    this.finished = false;
    this.rev = 1;
    this.cache = null;

    this.slotOf = new Map(); // playerId -> slot
    this.humans = new Set(); // slots
    for (const p of ctx.players) {
      this.slotOf.set(p.id, p.slot);
      this.humans.add(p.slot);
    }
    this.bots = [...ctx.bots];
    this.masterSlot = hasHumanMaster(this.s) ? masterSeat(ctx.players) : -1;
    this.outLoud = this.s.master === 'friends'; // no guesses in the game: people talk, the master says who got it
    this.stonesOn = this.s.stones && !this.outLoud; // stones only pay for guesses

    this.koans = []; // { id, by, k, m: 1 | 0 | null, note, truth? }
    this.nextId = 1;
    this.log = [];
    this.stones = Array(meta.maxPlayers).fill(0);
    this.mondo = null;
    this.guess = null;
    this.giveUp = new Set();
    this.botTimer = this.#botDelay();

    this.rule = null; // formal rule (machine, or set by a human master with the builder)
    this.ruleWords = ''; // a human master's own wording
    if (this.masterSlot < 0) this.#inventRule();
    else this.#say(`{p${this.masterSlot}} is the master. Master: build one koan that follows your rule and one that does not.${this.outLoud ? ' Everyone else: say your guesses out loud.' : ''}`);
  }

  // ── GameInstance ──────────────────────────────────────────────────────────────────────────────────

  onInput(playerId, data) {
    const slot = this.slotOf.get(playerId);
    if (slot === undefined || this.finished || !data || typeof data !== 'object') return;
    const isMaster = slot === this.masterSlot;
    switch (data.a) {
      case 'koan':
        return this.#onKoan(slot, isMaster, data);
      case 'mark':
        return isMaster && this.#onMark(data);
      case 'answer':
        return this.#onAnswer(slot, data);
      case 'guess':
        return !isMaster && !this.outLoud && this.#onGuess(slot, data);
      case 'solved': // Friends mode: the master says who guessed the rule out loud
        if (!isMaster || !this.outLoud || data.slot === slot || !this.humans.has(data.slot)) return;
        return this.#finish({ reason: 'solved', winner: data.slot });
      case 'judge':
        return isMaster && this.#onJudge(data);
      case 'setRule':
        return isMaster && this.#onSetRule(data);
      case 'giveUp':
        if (isMaster) return this.#finish({ reason: 'revealed', winner: -1 });
        if (data.on) this.giveUp.add(slot);
        else this.giveUp.delete(slot);
        this.#touch();
        return this.#checkGiveUp();
    }
  }

  onLeave(playerId) {
    const slot = this.slotOf.get(playerId);
    if (slot === undefined) return;
    this.slotOf.delete(playerId);
    this.humans.delete(slot);
    this.giveUp.delete(slot);
    if (this.mondo) this.mondo.who.delete(slot);
    this.#say(`{p${slot}} left.`);
    if (this.finished) return;
    if (slot === this.masterSlot) return this.#finish({ reason: 'masterLeft', winner: -1 });
    if (![...this.humans].some((s) => s !== this.masterSlot)) return this.#finish({ reason: 'empty', winner: -1 });
    this.#checkGiveUp();
  }

  update(dt) {
    if (this.finished) return;
    try {
      this.time += dt;
      if (this.mondo) this.#stepMondo();
      if (this.guess?.search) this.#stepSearch();
      this.#stepBots(dt);
    } catch (err) {
      // never let an exception escape a tick (it would take the whole server down)
      console.error('zendo update error', err);
    }
  }

  snapshot() {
    if (this.cache && this.cache.rev === this.rev) return this.cache;
    const m = this.mondo;
    const g = this.guess;
    this.cache = {
      rev: this.rev,
      W: this.W,
      H: this.H,
      masterSlot: this.masterSlot,
      auto: !!this.rule, // koans are marked automatically
      stonesOn: this.stonesOn,
      stones: [...this.stones],
      koans: this.koans.map(({ id, by, k, m, note }) => ({ id, by, k, m: m ?? -1, note })),
      mondo: m && { id: m.koan.id, by: m.koan.by, left: Math.max(0, Math.ceil(m.deadline - this.time)), who: [...m.who], answered: [...m.answers.keys()], waitingForMaster: m.waitingForMaster },
      guess: g && { by: g.slot, text: g.text, formal: !!g.rule, state: g.search ? 'checking' : 'judging', progress: g.search ? Math.min(1, g.search.tried / SEARCH_BUDGET) : 0 },
      giveUp: [...this.giveUp],
      bots: this.bots,
      log: this.log.slice(-40),
    };
    return this.cache;
  }

  // ── koans and marking ─────────────────────────────────────────────────────────────────────────────

  #onKoan(slot, isMaster, data) {
    if (this.koans.length >= MAX_KOANS) throw new Error('The table is full.');
    const k = normalizeKoan(data.k, this.W, this.H);
    if (isMaster) {
      if (data.mark !== 0 && data.mark !== 1) return;
      const koan = this.#addKoan(slot, k, data.mark, data.cx ? 'cx' : '');
      this.#say(`The master placed koan #${koan.id}: ${data.mark ? 'it follows the rule' : 'it does not follow the rule'}.`);
      return;
    }
    if (data.mondo && this.stonesOn) {
      if (this.mondo) throw new Error('Wait: a Mondo is already running.');
      const koan = this.#addKoan(slot, k, null, 'mondo');
      const who = new Set([...this.humans].filter((s) => s !== this.masterSlot));
      this.mondo = { koan, deadline: this.time + MONDO_SECONDS, who, answers: new Map(), mark: null, waitingForMaster: false };
      this.#say(`{p${slot}} built koan #${koan.id} and called MONDO! Does it follow the rule?`);
      return;
    }
    const pending = this.koans.filter((x) => x.m === null && x.note !== 'mondo').length;
    if (!this.rule && pending >= 6) throw new Error('The master has 6 koans to mark already. Give them a moment.');
    const koan = this.#addKoan(slot, k, this.rule ? this.#truth(k) : null, '');
    this.#say(koan.m === null ? `{p${slot}} built koan #${koan.id}. Waiting for the master.` : `{p${slot}} built koan #${koan.id}: ${koan.m ? 'follows' : 'does not follow'}.`);
  }

  #onMark({ id, m }) {
    if (m !== 0 && m !== 1) return;
    const koan = this.koans.find((x) => x.id === id);
    if (!koan || koan.m !== null) return;
    if (this.mondo?.koan === koan) {
      this.mondo.mark = m;
      this.#touch();
      return;
    }
    koan.m = m;
    this.#say(`Koan #${koan.id} ${m ? 'follows' : 'does not follow'} the rule.`);
  }

  #onSetRule(data) {
    if (typeof data.text === 'string') this.ruleWords = data.text.slice(0, 300);
    if (data.rule !== undefined) {
      const rule = data.rule === null ? null : sanitizeRule(data.rule);
      if (data.rule !== null && !rule) throw new Error('That rule is not valid.');
      const previous = this.rule;
      this.rule = rule;
      if (rule) {
        // marks the master made by hand must agree with the formal rule
        const clash = this.koans.find((x) => x.m !== null && x.m !== this.#truth(x.k));
        if (clash) {
          this.rule = previous;
          throw new Error(`Koan #${clash.id} is marked differently from what that rule says. Pick another rule or keep marking by hand.`);
        }
        for (const koan of this.koans) if (koan.m === null && koan.note !== 'mondo') koan.m = this.#truth(koan.k);
        this.#say('The master wrote the rule down formally: koans are now marked automatically.');
      }
    }
    this.#touch();
  }

  #truth(k) {
    const { facts } = analyzeKoan(k, this.W, this.H, { symmetry: usesSymmetry(this.rule) });
    return evalRule(this.rule, facts) ? 1 : 0;
  }

  #addKoan(by, k, m, note) {
    const koan = { id: this.nextId++, by, k, m, note };
    this.koans.push(koan);
    this.#touch();
    return koan;
  }

  // ── mondo ─────────────────────────────────────────────────────────────────────────────────────────

  #onAnswer(slot, { m }) {
    const md = this.mondo;
    if (!md || !md.who.has(slot) || (m !== 0 && m !== 1) || md.answers.has(slot)) return;
    md.answers.set(slot, m);
    this.#touch();
  }

  #stepMondo() {
    const md = this.mondo;
    const left = Math.ceil(md.deadline - this.time);
    if (left !== md.lastLeft) (md.lastLeft = left), this.#touch();
    const closed = this.time >= md.deadline || [...md.who].every((s) => md.answers.has(s));
    if (!closed) return;
    if (md.mark === null) {
      if (this.rule) md.mark = this.#truth(md.koan.k);
      else {
        if (!md.waitingForMaster) (md.waitingForMaster = true), this.#touch();
        return;
      }
    }
    md.koan.m = md.mark;
    md.koan.note = '';
    const winners = [...md.answers].filter(([, a]) => a === md.mark).map(([s]) => s);
    for (const s of winners) this.stones[s]++;
    this.#say(
      `Mondo on koan #${md.koan.id}: it ${md.mark ? 'follows' : 'does not follow'} the rule. ` +
        (winners.length ? `${winners.map((s) => `{p${s}}`).join(', ')} earned a guessing stone.` : 'Nobody earned a stone.'),
    );
    this.mondo = null;
  }

  // ── guesses ───────────────────────────────────────────────────────────────────────────────────────

  #onGuess(slot, data) {
    if (this.guess) throw new Error('Another guess is being considered right now.');
    if (this.stonesOn && this.stones[slot] < 1) throw new Error('You need a guessing stone. Earn one by answering a Mondo correctly.');
    const rule = data.rule == null ? null : sanitizeRule(data.rule);
    if (data.rule != null && !rule) throw new Error('That guess is not a valid rule.');
    const words = typeof data.text === 'string' ? data.text.trim().slice(0, 300) : '';
    if (!rule && !words) return;
    if (!rule && this.masterSlot < 0) throw new Error('The machine master only understands guesses made with the rule builder.');
    if (this.stonesOn) this.stones[slot]--;
    const text = rule ? ruleText(rule) : words;
    this.guess = { slot, rule, text, started: this.time, search: null };
    this.#say(`{p${slot}} guesses: “${text}”`);
    if (rule && this.rule) this.guess.search = { tried: 0, found: [], stage: 0, sym: usesSymmetry(this.rule) || usesSymmetry(rule) };
    this.#touch();
  }

  #onJudge({ correct }) {
    const g = this.guess;
    if (!g || g.search) return;
    if (correct) return this.#finish({ reason: 'solved', winner: g.slot, guess: g.text });
    this.#say(`The master says no. Master: build a counterexample, a koan that shows the guess is wrong.`);
    this.guess = null;
    this.#touch();
  }

  /** Look for a koan on which the guess and the secret rule disagree, a slice per tick. */
  #stepSearch() {
    const g = this.guess;
    const sr = g.search;
    const disagrees = (k) => {
      const { facts } = analyzeKoan(k, this.W, this.H, { symmetry: sr.sym });
      const truth = evalRule(this.rule, facts);
      return truth !== evalRule(g.rule, facts) ? (truth ? 1 : 0) : -1;
    };
    if (sr.stage === 0) {
      sr.stage = 1;
      if (JSON.stringify(g.rule) === JSON.stringify(this.rule)) sr.tried = SEARCH_BUDGET; // literally the rule
      for (const koan of this.koans) {
        if (koan.m === null) continue;
        const { facts } = analyzeKoan(koan.k, this.W, this.H, { symmetry: sr.sym });
        if ((evalRule(g.rule, facts) ? 1 : 0) !== koan.m) {
          sr.existing = koan;
          sr.tried = SEARCH_BUDGET;
          break;
        }
      }
    }
    const known = this.koans.filter((x) => x.m !== null);
    for (let i = 0; i < SEARCH_PER_TICK && sr.tried < SEARCH_BUDGET && sr.found.length < 6; i++) {
      sr.tried++;
      const k = known.length && this.rng() < 0.5
        ? mutateKoan(known[Math.floor(this.rng() * known.length)].k, this.rng, this.W, this.H)
        : randomKoan(this.rng, this.W, this.H, this.rng() * this.rng() * 1.2);
      const m = disagrees(k);
      if (m >= 0) sr.found.push({ k, m });
    }
    this.#touch();
    const done = sr.tried >= SEARCH_BUDGET || sr.found.length >= 6;
    if (!done || this.time - g.started < SEARCH_MIN_SECONDS) return;

    this.guess = null;
    if (sr.existing) {
      this.#say(`No: koan #${sr.existing.id} already shows that guess is wrong (it ${sr.existing.m ? 'follows' : 'does not follow'} the rule).`);
      return;
    }
    if (!sr.found.length) return this.#finish({ reason: 'solved', winner: g.slot, guess: g.text });
    sr.found.sort((a, b) => koanSize(a.k) - koanSize(b.k));
    const { k, m } = sr.found[0];
    const koan = this.#addKoan(MACHINE, k, m, 'cx');
    this.#say(`No. The master built koan #${koan.id} as a counterexample: it ${m ? 'follows the rule, but the guess says it should not' : 'does not follow the rule, but the guess says it should'}.`);
  }

  // ── machine master ────────────────────────────────────────────────────────────────────────────────

  #inventRule() {
    const samples = [];
    for (let i = 0; i < 220; i++) samples.push(randomKoan(this.rng, this.W, this.H, (i % 11) / 10));
    const analysed = samples.map((k) => ({ k, facts: analyzeKoan(k, this.W, this.H).facts }));
    for (let tries = 0; tries < 400; tries++) {
      const rule = randomRule(this.rng, this.s.difficulty);
      const marks = analysed.map(({ facts }) => evalRule(rule, facts));
      const share = marks.filter(Boolean).length / marks.length;
      if (share < 0.22 || share > 0.78) continue; // too rare or too common to be fun
      this.rule = rule;
      const pickSmall = (want) => analysed.filter((_, i) => marks[i] === want).sort((a, b) => koanSize(a.k) - koanSize(b.k))[0].k;
      this.#addKoan(MACHINE, pickSmall(true), 1, 'start');
      this.#addKoan(MACHINE, pickSmall(false), 0, 'start');
      this.#say('The machine master has thought of a rule. Koan #1 follows it, koan #2 does not.');
      return;
    }
    // practically never reached; a safe fallback
    this.rule = { k: 'count', f: 'circles', op: '>=', n: 2 };
    this.#addKoan(MACHINE, normalizeKoan({ c: [[1, 1, 0], [3, 1, 1]] }, this.W, this.H), 1, 'start');
    this.#addKoan(MACHINE, normalizeKoan({ c: [[1, 1, 0]] }, this.W, this.H), 0, 'start');
    this.#say('The machine master has thought of a rule. Koan #1 follows it, koan #2 does not.');
  }

  // ── bots ──────────────────────────────────────────────────────────────────────────────────────────

  #botDelay() {
    const base = BOT_INTERVAL[this.s.botPace];
    return base ? base * (0.6 + Math.random() * 0.8) : Infinity;
  }

  #stepBots(dt) {
    if (!this.bots.length || !BOT_INTERVAL[this.s.botPace]) return;
    this.botTimer -= dt;
    if (this.botTimer > 0) return;
    this.botTimer = this.#botDelay();
    if (this.koans.length >= MAX_KOANS) return;
    if (!this.rule && this.koans.filter((x) => x.m === null).length >= 3) return; // don't flood a human master
    const slot = this.bots[Math.floor(this.rng() * this.bots.length)];
    const known = this.koans.filter((x) => x.m !== null);
    const k = known.length && this.rng() < 0.75
      ? mutateKoan(known[Math.floor(this.rng() * known.length)].k, this.rng, this.W, this.H)
      : randomKoan(this.rng, this.W, this.H, this.rng() * 0.6);
    const koan = this.#addKoan(slot, k, this.rule ? this.#truth(k) : null, '');
    this.#say(koan.m === null ? `{p${slot}} built koan #${koan.id}.` : `{p${slot}} built koan #${koan.id}: ${koan.m ? 'follows' : 'does not follow'}.`);
  }

  // ── ending ────────────────────────────────────────────────────────────────────────────────────────

  #checkGiveUp() {
    const students = [...this.humans].filter((s) => s !== this.masterSlot);
    if (students.length && students.every((s) => this.giveUp.has(s))) this.#finish({ reason: 'revealed', winner: -1 });
  }

  #finish({ reason, winner, guess = null }) {
    if (this.finished) return;
    this.finished = true;
    this.#touch();
    const rule = this.rule ? ruleText(this.rule) : null;
    this.ctx.end({ reason, winner, guess, rule, words: this.ruleWords || null, koans: this.koans.length });
  }

  #say(text) {
    this.log.push(text);
    if (this.log.length > 60) this.log.splice(0, this.log.length - 60);
    this.#touch();
  }

  #touch() {
    this.rev++;
  }
}

// The guide says canStart gets lists of players and bots, but some platform versions pass head counts (or a Map).
const listOf = (v) => (Array.isArray(v) ? v : v instanceof Map || v instanceof Set ? [...v.values()] : null);
const countOf = (v) => (typeof v === 'number' ? v : listOf(v)?.filter((p) => !(p?.slot < 0)).length ?? 0);

/** @type {import('../../shared/contracts.js').ServerGame} */
export const zendo = {
  meta,
  create: (ctx) => new ZendoGame(ctx),
  canStart({ players, bots, settings }) {
    if (!hasHumanMaster(settings)) return null;
    // only checkable when the platform tells us the seats; otherwise the lowest seated person is the master
    const people = listOf(players);
    if (people?.length && people.every((p) => Number.isInteger(p?.slot)) && !people.some((p) => p.slot === 0)) {
      return 'Seat 1 is the master: a person has to sit there (or let the machine be the master).';
    }
    if (countOf(players) + countOf(bots) < 2) return 'A human master needs at least one student (a person or a bot).';
    return null;
  },
};
