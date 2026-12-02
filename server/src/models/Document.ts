import mongoose from 'mongoose';
import { DOC_KINDS } from './constants.js';

// Uploaded files are small (KB-sized JPEG/PNG/PDF), so they live in MongoDB: no shared disk/volume needed when hosting.
const documentSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    kind: { type: String, enum: DOC_KINDS, required: true },
    originalName: { type: String },
    mime: { type: String, required: true },
    size: { type: Number, required: true },
    width: { type: Number },
    height: { type: Number },
    sha256: { type: String },
    data: { type: Buffer, required: true, select: false },
  },
  {
    timestamps: true,
    methods: {
      toMeta() {
        return { id: String(this._id), kind: this.kind, originalName: this.originalName, mime: this.mime, size: this.size, width: this.width, height: this.height, createdAt: this.get('createdAt') as Date };
      },
    },
  },
);

export const Document = mongoose.model('Document', documentSchema);
export type DocumentDoc = InstanceType<typeof Document>;
