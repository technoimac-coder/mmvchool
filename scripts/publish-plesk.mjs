import { access, cp, mkdtemp, readdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";

// Only publish in the school's production document root.
if (process.cwd() === "/var/www/vhosts/mmvschool.ac.th/httpdocs") {
  const entries = await readdir("out");
  await access("out/index.html");
  await access("out/_next/static");
  await access("out/api/line-delivery.php");
  const staging = await mkdtemp(".publish-");
  try {
    for (const name of entries) {
      if (["_next", "_not-found", "404", "eoffice-share", "index.txt"].includes(name)
          || /^(404|eoffice-share|_not-found)\.(html|txt)$/.test(name)
          || /^__next[\w.]*\.txt$/.test(name)) {
        await cp(join("out", name), name, { recursive: true });
      }
    }
    for (const file of ["api/line-delivery.php", "index.html"]) {
      const staged = join(staging, file.split("/").pop());
      await cp(join("out", file), staged);
      await rename(staged, file);
    }
    console.log("Published the school website to httpdocs.");
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
