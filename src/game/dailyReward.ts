import type { DailyReward, Profile } from './model'

const ranges = [[100, 199], [200, 299], [300, 499], [500, 899], [900, 1000]] as const
const weights = [
  [67, 22, 7, 3, 1],
  [59, 24, 10, 4, 3],
  [49, 26, 13, 6, 6],
  [41, 26, 15, 8, 10],
  [33, 25, 16, 11, 15],
] as const

export function dailyRewardDay(now: number) {
  const date = new Date(now)
  // Number local calendar dates using UTC so daylight-saving changes do not interrupt a streak.
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000
}

export function dailyRewardForLogin(profile: Pick<Profile, 'dailyReward' | 'lastDaily'>, now: number, random = Math.random): DailyReward {
  const day = dailyRewardDay(now)
  const previous = profile.dailyReward
  if (previous && previous.day >= day) return previous

  const streak = previous?.day === day - 1 ? previous.streak + 1 : 1
  const odds = weights[Math.min(streak, weights.length) - 1]
  let roll = Math.floor(random() * 100)
  let band = 0
  while (roll >= odds[band]) {
    roll -= odds[band]
    band++
  }
  const [min, max] = ranges[band]
  const amount = min + Math.floor(random() * (max - min + 1))
  const date = new Date(now)
  const legacyDay = [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-')
  return { day, streak, amount, claimed: !previous && profile.lastDaily === legacyDay }
}
