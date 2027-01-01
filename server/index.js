import { createServer } from 'node:http';
import { start } from './config.js';

const port = Number(process.env.PORT || 3000);
const { handler, firstLogin } = await start();
if (firstLogin) console.log(`\n  First run: admin login  ${firstLogin.email}  /  ${firstLogin.password}\n  (set ADMIN_EMAIL and ADMIN_PASSWORD to choose your own)\n`);
createServer(handler).listen(port, () => console.log(`CampusCruise running on http://localhost:${port}`));
