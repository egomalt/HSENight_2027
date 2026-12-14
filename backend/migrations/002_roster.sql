CREATE OR REPLACE FUNCTION sync_registration() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  DELETE FROM night_people WHERE user_id=OLD.user_id AND team_role='';
  UPDATE night_people SET revision=revision+1 WHERE user_id=OLD.user_id;
 ELSE
  IF NEW.status <> 'confirmed' THEN DELETE FROM activity_bookings WHERE user_id=NEW.user_id; END IF;
  INSERT INTO night_people(user_id) VALUES(NEW.user_id)
  ON CONFLICT(user_id) DO UPDATE SET revision=night_people.revision+1,
    arrived_at=CASE WHEN night_people.team_role='' AND NEW.status='cancelled' THEN NULL ELSE night_people.arrived_at END;
 END IF;
 RETURN NULL;
END $$;
