import mongoose from 'mongoose';

// Exam centre master. `capacity` is seats per exam sitting; `order` decides overflow order within a district.
const centerSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    address: { type: String, trim: true, default: '' },
    city: { type: String, required: true, trim: true, index: true },
    district: { type: String, required: true, trim: true },
    capacity: { type: Number, required: true, min: 0 },
    order: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export const Center = mongoose.model('Center', centerSchema);
export type CenterDoc = InstanceType<typeof Center>;
