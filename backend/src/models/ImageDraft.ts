import mongoose from "mongoose";

/**
 * A new (AI-upgraded) photo waiting for the team's approval. It replaces one photo of a product,
 * but nothing in the store changes until the draft is confirmed.
 */
const imageDraftSchema = new mongoose.Schema(
  {
    productId: { type: Number, required: true, index: true },
    productName: { type: String, default: "" },
    /** Place of the photo in the product's photo list when the draft was made (0 = the first photo). */
    index: { type: Number, required: true },
    oldImageId: { type: Number, required: true },
    oldSrc: { type: String, required: true },
    newUrl: { type: String, required: true },
    /** Object name in the R2 bucket, so a cancelled draft's file can be removed. */
    key: { type: String, default: "" },
    status: { type: String, enum: ["pending", "applied", "cancelled"], default: "pending", index: true },
  },
  { timestamps: true },
);

export const ImageDraft = mongoose.model("ImageDraft", imageDraftSchema);
