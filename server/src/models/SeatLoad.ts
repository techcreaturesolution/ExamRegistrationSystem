import mongoose from 'mongoose';

// Seats taken per (exam, centre); updated atomically so concurrent allocations never exceed capacity.
const seatLoadSchema = new mongoose.Schema({
  exam: { type: mongoose.Schema.Types.ObjectId, ref: 'Exam', required: true },
  center: { type: mongoose.Schema.Types.ObjectId, ref: 'Center', required: true },
  used: { type: Number, default: 0 },
  nextSeat: { type: Number, default: 0 },
});
seatLoadSchema.index({ exam: 1, center: 1 }, { unique: true });

export const SeatLoad = mongoose.model('SeatLoad', seatLoadSchema);
