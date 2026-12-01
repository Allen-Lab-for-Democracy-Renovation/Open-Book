import "./load-env";
import { prisma } from "../src/lib/db.js";
import { loadSampleData } from "./sample-data";

async function main() {
  // Refuse to touch a database that already has a town in it. The seed is
  // for demos on an empty database; run against a live portal it would
  // erase the town's real budget, and there is no undo.
  const existingTowns = await prisma.town.findMany({
    select: { name: true, slug: true, _count: { select: { budgetRows: true } } },
  });
  if (existingTowns.length > 0) {
    console.error("Refusing to seed: this database already contains data.");
    for (const t of existingTowns) {
      console.error(`  - ${t.name} (/${t.slug}), ${t._count.budgetRows} budget rows`);
    }
    console.error(
      "\nThe sample data can only be loaded into an empty database. Point\n" +
        "DATABASE_URL at a fresh one (the Local Testing Guide on the wiki shows\n" +
        "how to reset a Docker test database) and run this again."
    );
    process.exit(1);
  }

  console.log("Seeding database...");

  // Create Sutton
  const sutton = await prisma.town.create({
    data: {
      name: "Sutton",
      slug: "sutton",
      primaryColor: "#3f6522",
      inviteCode: "sutton-pilot",
      published: true,
    },
  });

  console.log("Created town:", sutton.name);

  for (const upload of await loadSampleData()) {
    const { id: uploadId } = await prisma.upload.create({
      data: {
        townId: sutton.id,
        fileName: upload.fileName,
        fileType: "csv",
        dataCategory: upload.dataCategory,
        rowCount: upload.rows.length,
        status: "published",
        rawHeaders: JSON.stringify(upload.headers),
      },
    });
    await prisma.budgetRow.createMany({
      data: upload.rows.map((row) => ({
        ...row,
        townId: sutton.id,
        uploadId,
        dataCategory: upload.dataCategory,
      })),
    });
    console.log(`Seeded ${upload.rows.length} ${upload.dataCategory} rows`);
  }

  console.log("Seeding complete!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
