

const mongoose = require("mongoose");

const ALLOWED_MOODS = [
    "feel-good",
    "relaxing",
    "funny",
    "motivational",
    "emotional"
];

const movieSchema = new mongoose.Schema(
    {
        title: {
            type: String,
            required: [true, "Title is required"],
            trim: true
        },
        genre: {
            type: String,
            required: [true, "Genre is required"],
            trim: true
        },
        language: {
            type: String,
            default: "English",
            trim: true
        },
        year: {
            type: Number,
            min: [1888, "Year must be 1888 or later"],
            max: [2100, "Year must be 2100 or earlier"]
        },
        description: {
            type: String,
            default: "",
            trim: true
        },
        poster: {
            type: String,
            default: "",
            trim: true
        },
        videoUrl: {
            type: String,
            default: "",
            trim: true
        },
        trailerUrl: {
            type: String,
            default: "",
            trim: true
        },
        rating: {
            type: Number,
            min: [0, "Rating must be between 0 and 10"],
            max: [10, "Rating must be between 0 and 10"],
            default: 0
        },
        type: {
            type: String,
            enum: {
                values: ["movie", "series"],
                message: "Type must be 'movie' or 'series'"
            },
            default: "movie",
            lowercase: true,
            trim: true
        },
        moods: {
            type: [String],
            enum: {
                values: ALLOWED_MOODS,
                message: "Invalid mood tag"
            },
            default: []
        },
        featured: {
            type: Boolean,
            default: false
        },
        trending: {
            type: Boolean,
            default: false
        },
        active: {
            type: Boolean,
            default: true
        },
        duration: {
            type: String,
            default: "",
            trim: true
        },
        ageRating: {
            type: String,
            default: "",
            trim: true
        },
        cast: {
            type: String,
            default: "",
            trim: true
        },
        quality: {
            type: String,
            enum: ["HD", "Full HD", "4K", ""],
            default: "HD"
        }
    },
    { timestamps: true }
);

movieSchema.index({ title: 1, year: 1, type: 1 });
movieSchema.index({ active: 1, featured: 1, trending: 1 });
movieSchema.index({ moods: 1 });

module.exports = mongoose.model("Movie", movieSchema);
module.exports.ALLOWED_MOODS = ALLOWED_MOODS;
