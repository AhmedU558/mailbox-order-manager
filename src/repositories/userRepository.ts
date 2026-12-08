import type { Db } from "@/server/db";

export const userRepository = {
  findByEmail(db: Db, email: string) {
    return db.user.findUnique({ where: { email } });
  },
};
