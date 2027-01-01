ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "pay_with" text DEFAULT 'cash' NOT NULL;
--> statement-breakpoint
-- Rocket joins the ways to pay. The old rule is found by what it checks, because its name depends on which version made it.
DO $$ DECLARE rule text; BEGIN
  FOR rule IN SELECT conname FROM pg_constraint WHERE conrelid = 'bookings'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%pay_method%' LOOP
    EXECUTE format('ALTER TABLE bookings DROP CONSTRAINT %I', rule);
  END LOOP;
END $$;
--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_pay_method_check" CHECK (pay_method IN ('cash', 'bkash', 'nagad', 'rocket'));
