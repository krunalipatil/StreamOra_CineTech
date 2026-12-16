const mongoose = require("mongoose");

const playbackProgressSchema = new mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true
        },
        movie: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Movie",
            required: true
        },
        position: {
            type: Number,
            default: 0,
            min: 0
        },
        duration: {
            type: Number,
            default: 0,
            min: 0
        },
        percentage: {
            type: Number,
            default: 0,
            min: 0,
            max: 100
        },
        completed: {
            type: Boolean,
            default: false
        },
        lastWatchedAt: {
            type: Date,
            default: Date.now
        }
    },
    { timestamps: true }
);

playbackProgressSchema.index({ user: 1, movie: 1 }, { unique: true });
playbackProgressSchema.index({ user: 1, lastWatchedAt: -1 });

module.exports = mongoose.model("PlaybackProgress", playbackProgressSchema);
