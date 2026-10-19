import { speechCostUsd } from '../../config/voice-pricing.js'
import { AppError } from '../../utils/AppError.js'
import { notifications } from '../notifications/notifications.factory.js'
import { planFor, regionFor } from '../plans/plan-catalog.js'
import type { SpeechRoute } from '../tts/providers/tts-provider.js'
import type { ServerTier, VoiceDefinition } from '../voices/voice-catalog.js'
import type { BudgetService, SpendBucket } from './budget.service.js'
import type { UsageRepository } from './usage.repository.js'

const currentPeriod = () => new Date().toISOString().slice(0, 7)

/** First day of next month, when monthly allowances reset ("YYYY-MM-DD") */
const resetDate = () => {
  const d = new Date()
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString().slice(0, 10)
}

const LIMIT_MESSAGES = {
  natural: "You've used this month's Natural-voice minutes. They reset on the 1st.",
  expressive: "You've used this month's Expressive minutes. Pick a Natural voice, or upgrade for more.",
  trial: 'Your free Expressive minutes are used up. Natural voices still work, or upgrade for more.',
} as const

const limitReached = (kind: keyof typeof LIMIT_MESSAGES) => new AppError(LIMIT_MESSAGES[kind], 402, 'USAGE_LIMIT_REACHED')

// Listeners hear their minutes are running low when this share of the month's is left
const LOW_SHARE = 0.1

/**
 * Speech allowances from the user's plan, in seconds of newly made audio per
 * voice level. Natural minutes are monthly. Expressive minutes are monthly on
 * paid plans and a one-time trial on Free; Studio-pack minutes are spent after
 * either runs out. Every new clip also counts toward the daily spending caps.
 */
export class UsageService {
  constructor(
    private readonly usageRepository: UsageRepository,
    private readonly budget: BudgetService,
  ) {}

  async summary(userId: string) {
    const period = currentPeriod()
    const [month, user] = await Promise.all([this.usageRepository.find(userId, period), this.usageRepository.findUser(userId)])
    const plan = planFor(user?.plan)
    const region = regionFor(user?.billingCountry)
    const allowance = plan.allowances[region]
    const trial = !!allowance.expressiveTrial
    const bonusSec = user?.bonusExpressiveSec ?? 0

    const naturalUsed = month?.naturalSec ?? 0
    // Rewarded ads add Natural seconds to this month only
    const naturalBonusSec = month?.bonusNaturalSec ?? 0
    const naturalLimit = allowance.naturalMinutes * 60 + naturalBonusSec
    const expressiveUsed = trial ? (user?.expressiveTrialUsedSec ?? 0) : (month?.expressiveSec ?? 0)
    const expressiveLimit = allowance.expressiveMinutes * 60
    const translatedUsed = month?.translatedChars ?? 0
    const ocrUsed = month?.ocrPages ?? 0
    const digestsUsed = month?.digests ?? 0

    return {
      period,
      resetsOn: resetDate(),
      plan: {
        id: plan.id,
        name: plan.name,
        /** When the paid period ends, and whether it renews then */
        expiresAt: user?.planExpiresAt?.toISOString() ?? null,
        renews: user?.planRenews ?? false,
      },
      region,
      natural: { usedSec: naturalUsed, limitSec: naturalLimit, remainingSec: Math.max(naturalLimit - naturalUsed, 0), bonusSec: naturalBonusSec },
      expressive: {
        usedSec: expressiveUsed,
        limitSec: expressiveLimit,
        remainingSec: Math.max(expressiveLimit - expressiveUsed, 0) + bonusSec,
        bonusSec,
        /** The Expressive minutes are a one-time trial (Free) */
        trial,
      },
      translation: {
        usedChars: translatedUsed,
        limitChars: allowance.translateChars,
        remainingChars: Math.max(allowance.translateChars - translatedUsed, 0),
      },
      /** Pages read with OCR this month; no limit (null) on paid plans */
      ocr: { usedPages: ocrUsed, limitPages: plan.monthlyOcrPages, remainingPages: plan.monthlyOcrPages === null ? null : Math.max(plan.monthlyOcrPages - ocrUsed, 0) },
      digests: { used: digestsUsed, limit: plan.monthlyDigests, remaining: plan.monthlyDigests === null ? null : Math.max(plan.monthlyDigests - digestsUsed, 0) },
    }
  }

  private bucket(planId: string): SpendBucket {
    return planId === 'free' ? 'free' : 'paid'
  }

  /**
   * Before voicing a clip: some allowance must be left for its voice level (the
   * last clip may run slightly over) and the daily spending cap must allow it.
   */
  async assertAvailable(userId: string, voice: VoiceDefinition & { tier: ServerTier }, estimatedSec: number, characters: number) {
    const s = await this.summary(userId)
    if (s[voice.tier].remainingSec <= 0) throw limitReached(voice.tier === 'expressive' && s.expressive.trial ? 'trial' : voice.tier)
    await this.budget.assertCanSpend(this.bucket(s.plan.id), speechCostUsd(voice.model, characters, estimatedSec), 'speech', userId)
  }

  /** Before voicing many clips at once (MP3 export): the allowance must cover all of them */
  async assertCovers(userId: string, neededSec: Record<ServerTier, number>) {
    const s = await this.summary(userId)
    for (const tier of ['natural', 'expressive'] as const) {
      if (neededSec[tier] > s[tier].remainingSec) {
        throw new AppError(
          "There isn't enough listening time left this month to voice the rest of this document. It resets on the 1st.",
          402,
          'USAGE_LIMIT_REACHED',
        )
      }
    }
  }

  /** Before translating a document: this month's translation allowance must cover it */
  async assertCanTranslate(userId: string, characters: number) {
    const { translation } = await this.summary(userId)
    if (characters > translation.remainingChars) {
      throw new AppError(
        translation.remainingChars > 0
          ? "This document is longer than this month's translation allowance. Upgrade for more, or try a shorter one."
          : "You've used this month's translations. They reset on the 1st.",
        402,
        'TRANSLATION_LIMIT_REACHED',
      )
    }
  }

  /** Before reading a scan, photo or legacy-font PDF with OCR: Free reads a few hundred pages a month */
  async assertOcrPages(userId: string, pages: number) {
    const { ocr } = await this.summary(userId)
    if (ocr.remainingPages === null || pages <= ocr.remainingPages) return
    throw new AppError(
      ocr.remainingPages > 0
        ? `The Free plan reads up to ${ocr.limitPages} scanned pages a month, and this has ${pages}. You have ${ocr.remainingPages} left this month; Plus has no limit.`
        : `You've used this month's ${ocr.limitPages} scanned pages on the Free plan. They reset on the 1st; Plus has no limit.`,
      402,
      'OCR_LIMIT_REACHED',
    )
  }

  async recordOcrPages(userId: string, pages: number) {
    await this.usageRepository.add(userId, currentPeriod(), { characters: 0, naturalSec: 0, expressiveSec: 0, ocrPages: pages })
  }

  /** Before writing a daily digest: Free gets a few a month */
  async assertCanDigest(userId: string) {
    const { digests } = await this.summary(userId)
    if (digests.remaining === null || digests.remaining > 0) return
    throw new AppError(`That's this month's ${digests.limit} digests on the Free plan. They reset on the 1st; Plus has one every day.`, 402, 'DIGEST_LIMIT_REACHED')
  }

  async recordDigest(userId: string) {
    await this.usageRepository.add(userId, currentPeriod(), { characters: 0, naturalSec: 0, expressiveSec: 0, digests: 1 })
  }

  async recordTranslation(userId: string, characters: number) {
    await this.usageRepository.add(userId, currentPeriod(), { characters: 0, naturalSec: 0, expressiveSec: 0, translatedChars: characters })
  }

  /** After a clip is made: counts its real length and its estimated cost */
  async record(userId: string, voice: VoiceDefinition & { tier: ServerTier }, seconds: number, characters: number, route?: SpeechRoute, madeSeconds = seconds) {
    const s = await this.summary(userId)
    const sec = Math.round(seconds)
    const expressive = voice.tier === 'expressive'

    await this.usageRepository.add(userId, s.period, {
      characters,
      naturalSec: expressive ? 0 : sec,
      expressiveSec: expressive ? sec : 0,
    })
    if (expressive) {
      if (s.expressive.trial) await this.usageRepository.addTrial(userId, sec)
      // Whatever this clip takes beyond the plan's minutes comes out of Studio-pack minutes
      const { usedSec, limitSec, bonusSec } = s.expressive
      const overflow = Math.max(usedSec + sec - limitSec, 0) - Math.max(usedSec - limitSec, 0)
      if (overflow > 0 && bonusSec > 0) await this.usageRepository.spendBonus(userId, overflow)
    }
    // What it cost follows all the speech that was made: a line that's checked can take two or three takes
    await this.budget.record(this.bucket(s.plan.id), voice.model, seconds, characters, speechCostUsd(voice.model, characters, Math.max(madeSeconds, seconds), { route }), userId)
    await this.warnIfLow(userId, s, voice.tier, sec)
  }

  /** Once a month per voice level, when this clip leaves less than a tenth of the month's minutes */
  private async warnIfLow(userId: string, s: Awaited<ReturnType<UsageService['summary']>>, tier: ServerTier, sec: number) {
    const { limitSec, remainingSec } = s[tier]
    // Free's Expressive minutes are a one-time trial, too few to warn about
    if (limitSec <= 0 || (tier === 'expressive' && s.expressive.trial)) return
    const threshold = limitSec * LOW_SHARE
    if (remainingSec <= threshold || remainingSec - sec > threshold) return
    const left = Math.max(Math.round((remainingSec - sec) / 60), 0)
    const level = tier === 'expressive' ? 'Expressive' : 'Natural'
    await notifications.notifyQuietly(userId, {
      kind: 'updates',
      topic: 'minutes-low',
      title: `${level} minutes running low`,
      body: `${left <= 1 ? 'About a minute' : `About ${left} minutes`} left this month. They reset on the 1st, or get more in Plans.`,
      url: '/plans',
      dedupeKey: `minutes-low:${tier}:${s.period}`,
    })
  }
}
