import type { Types } from 'mongoose';
import { Center, type CenterDoc } from '../models/Center.js';
import { SeatLoad } from '../models/SeatLoad.js';
import { endOfDay } from './appForm.js';

type Id = Types.ObjectId | string;

/** Active master centres serving an exam: those in the exam's cities (all active centres when it lists none). */
export async function examCentres(exam: { examCenters?: string[] }): Promise<CenterDoc[]> {
  const cities = exam.examCenters || [];
  return Center.find({ active: true, ...(cities.length ? { city: { $in: cities } } : {}) }).sort({ order: 1, code: 1 });
}

/** Preferred city first, then other cities in the same district, then everything else. */
export function preferenceOrder(centres: CenterDoc[], city?: string | null): CenterDoc[] {
  if (!city) return centres;
  const own = centres.filter((c) => c.city === city);
  const districts = new Set(own.map((c) => c.district));
  return [...own, ...centres.filter((c) => c.city !== city && districts.has(c.district)), ...centres.filter((c) => c.city !== city && !districts.has(c.district))];
}

/** Takes the first free seat in `centres` (in order); null when all are full. */
export async function reserveSeat(exam: Id, centres: CenterDoc[]): Promise<{ center: CenterDoc; seatNo: number } | null> {
  for (const c of centres) {
    // Re-read so capacity changes made during a long batch apply at once.
    const fresh = await Center.findOne({ _id: c._id, active: true }).select('capacity').lean();
    const capacity = fresh?.capacity ?? 0;
    if (capacity <= 0) continue;
    try {
      await SeatLoad.updateOne({ exam, center: c._id }, { $setOnInsert: { used: 0, nextSeat: 0 } }, { upsert: true });
    } catch (e) {
      if ((e as { code?: number }).code !== 11000) throw e;
    }
    const load = await SeatLoad.findOneAndUpdate({ exam, center: c._id, used: { $lt: capacity } }, { $inc: { used: 1, nextSeat: 1 } }, { returnDocument: 'after' });
    if (load) return { center: c, seatNo: load.nextSeat };
  }
  return null;
}

export async function releaseSeat(exam: Id, center?: Id | null): Promise<void> {
  if (center) await SeatLoad.updateOne({ exam, center, used: { $gt: 0 } }, { $inc: { used: -1 } });
}

export const seatFields = (c: CenterDoc, seatNo: number, preferred?: string | null) => ({
  center: c._id,
  seatNo,
  centerOverflow: Boolean(preferred) && c.city !== preferred,
  examCenter: `${c.name} (${c.code})`,
  examCenterAddress: [c.address, c.city, c.district].filter(Boolean).join(', '),
});

export const noSeat = { center: undefined, seatNo: undefined, centerOverflow: undefined, examCenter: undefined, examCenterAddress: undefined };

export function centreChangeOpen(exam: { centerChangeStart?: Date | null; centerChangeEnd?: Date | null }, now = new Date()): boolean {
  return Boolean(exam.centerChangeStart && exam.centerChangeEnd && now >= exam.centerChangeStart && now <= endOfDay(exam.centerChangeEnd)!);
}
