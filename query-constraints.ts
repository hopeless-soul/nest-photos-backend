import { DataSource } from "typeorm";
import * as dotenv from "dotenv";

dotenv.config();

const dataSource = new DataSource({
    type: "postgres",
    host: process.env.DB_HOST ?? "localhost",
    port: parseInt(process.env.DB_PORT ?? "5432"),
    username: process.env.DB_USERNAME ?? "postgres",
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    entities: [],
    synchronize: false,
    ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : false,
});

dataSource.initialize().then(async () => {
    try {
        console.log("=== USER TABLE PRIMARY KEY CONSTRAINTS ===");
        const userPK = await dataSource.query(`SELECT constraint_name FROM information_schema.table_constraints WHERE table_name='user' AND constraint_type='PRIMARY KEY'`);
        console.log(userPK);

        console.log("\n=== PHOTO TABLE PRIMARY KEY CONSTRAINTS ===");
        const photoPK = await dataSource.query(`SELECT constraint_name FROM information_schema.table_constraints WHERE table_name='photo' AND constraint_type='PRIMARY KEY'`);
        console.log(photoPK);

        console.log("\n=== ALL CONSTRAINTS ON USER TABLE ===");
        const userConstraints = await dataSource.query(`SELECT constraint_name, constraint_type FROM information_schema.table_constraints WHERE table_name='user' ORDER BY constraint_type`);
        console.log(userConstraints);

        console.log("\n=== ALL CONSTRAINTS ON PHOTO TABLE ===");
        const photoConstraints = await dataSource.query(`SELECT constraint_name, constraint_type FROM information_schema.table_constraints WHERE table_name='photo' ORDER BY constraint_type`);
        console.log(photoConstraints);
    } catch(e) {
        console.error("Error querying constraints:", e);
    }
    await dataSource.destroy();
}).catch(error => {
    console.error("Error connecting to database:", error);
    process.exit(1);
});
