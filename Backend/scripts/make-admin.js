require("dotenv").config({ path: require("path").join(__dirname, "../.env") });

const mongoose = require("mongoose");
const User = require("../models/User");

async function main() {
    const emailArg = process.argv[2];
    if (!emailArg) {
        console.error("Usage: node scripts/make-admin.js <user-email>");
        process.exit(1);
    }

    await mongoose.connect(process.env.MONGO_URI, {
        autoSelectFamily: false,
        serverSelectionTimeoutMS: 15000
    });

    const user = await User.findOneAndUpdate(
        { email: emailArg.toLowerCase().trim() },
        { $set: { role: "admin" } },
        { new: true }
    );

    if (!user) {
        console.error(`No user found with email: ${emailArg}`);
        await mongoose.disconnect();
        process.exit(1);
    }

    console.log(`Updated ${user.name} (${user.email}) to role: ${user.role}`);
    await mongoose.disconnect();
}

main().catch(err => {
    console.error("Failed to promote admin:", err.message);
    process.exit(1);
});
