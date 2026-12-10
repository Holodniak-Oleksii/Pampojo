-- Spec 30: the owner foreign key keeps exercises that were public once (`set null`).
-- This trigger deletes the never-public exercises of a deleted user, as the old cascade did.
CREATE OR REPLACE FUNCTION delete_private_exercises_of_user() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM exercise WHERE owner_id = OLD.id AND published_at IS NULL;
  RETURN OLD;
END $$;
--> statement-breakpoint
CREATE TRIGGER user_delete_private_exercises
  BEFORE DELETE ON "user"
  FOR EACH ROW EXECUTE FUNCTION delete_private_exercises_of_user();
