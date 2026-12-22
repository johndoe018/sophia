import fs from "node:fs";
import { createHash, randomBytes } from "node:crypto";
fs.mkdirSync("private", { recursive: true, mode: 0o700 });
const code = randomBytes(16).toString("base64url");
const hashed = createHash("sha256").update(code).digest("hex");
const file = "private/invite-" + Date.now();
const query = `do $$
declare g uuid;
begin
 select id into strict g from private.study_groups where name='Study group';
 insert into private.group_invites(digest,group_id,expires_at,remaining) values(decode('${hashed}','hex'),g,now()+interval '90 days',100);
end $$;`;
fs.writeFileSync(file + ".txt", code + "\n", { mode: 0o600, flag: "wx" });
fs.writeFileSync(file + ".sql", query, { mode: 0o600, flag: "wx" });
console.log(
  "Saved " + file + ".txt and the paired SQL. Only share the code privately.",
);
