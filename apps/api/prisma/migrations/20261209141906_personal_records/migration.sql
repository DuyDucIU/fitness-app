-- CreateEnum
CREATE TYPE "PrType" AS ENUM ('e1rm', 'weight_at_reps', 'max_reps', 'session_volume');

-- CreateTable
CREATE TABLE "personal_records" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "exercise_id" UUID NOT NULL,
    "load_input" "LoadInput" NOT NULL,
    "pr_type" "PrType" NOT NULL,
    "reps" INTEGER,
    "value" DECIMAL NOT NULL,
    "set_log_id" UUID NOT NULL,
    "achieved_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "personal_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "personal_records_user_id_exercise_id_achieved_at_idx" ON "personal_records"("user_id", "exercise_id", "achieved_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "personal_records_set_log_id_pr_type_key" ON "personal_records"("set_log_id", "pr_type");

-- AddForeignKey
ALTER TABLE "personal_records" ADD CONSTRAINT "personal_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personal_records" ADD CONSTRAINT "personal_records_exercise_id_fkey" FOREIGN KEY ("exercise_id") REFERENCES "exercises"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "personal_records" ADD CONSTRAINT "personal_records_set_log_id_fkey" FOREIGN KEY ("set_log_id") REFERENCES "set_logs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
