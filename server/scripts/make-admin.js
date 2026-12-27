// Usage: npm run make-admin -- <email>
require("dotenv").config({ quiet: true });
const prisma = require("../db");

async function main() {
    const email = (process.argv[2] || "").trim().toLowerCase();
    if (!email) throw new Error("Usage: npm run make-admin -- <email>");

    const { count } = await prisma.user.updateMany({
        where: { email }, data: { role: "ADMIN" }
    });
    if (!count) throw new Error(`No account for ${email}. Sign up first.`);
    console.log(`${email} is now an admin.`);
}

main()
    .catch(error => { console.error(error.message); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());
