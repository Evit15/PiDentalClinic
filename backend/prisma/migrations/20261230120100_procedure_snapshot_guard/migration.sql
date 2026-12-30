CREATE OR REPLACE FUNCTION guard_procedure() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Protected procedure'; END IF;
 IF TG_OP='UPDATE' AND (
   (OLD.id,OLD.encounter_id,OLD.clinic_id,OLD.author_id,OLD.created_at)
   IS DISTINCT FROM (NEW.id,NEW.encounter_id,NEW.clinic_id,NEW.author_id,NEW.created_at)
   OR OLD.status='CANCELLED' OR NEW.version<>OLD.version+1
   OR (OLD.status='COMPLETED' AND NEW.status<>'COMPLETED')
   OR (OLD.status='IN_PROGRESS' AND NEW.status='DRAFT')
   OR (OLD.status<>'DRAFT' AND NEW.service_id<>OLD.service_id)
   OR (NEW.service_id=OLD.service_id AND (NEW.service_name_snapshot,NEW.service_code_snapshot) IS DISTINCT FROM (OLD.service_name_snapshot,OLD.service_code_snapshot))
 ) THEN RAISE EXCEPTION 'Invalid procedure change'; END IF;
 PERFORM id FROM encounters WHERE id=NEW.encounter_id AND status='DRAFT' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Protected encounter'; END IF;
 RETURN NEW;
END $$;
