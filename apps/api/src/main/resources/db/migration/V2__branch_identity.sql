-- Branch heads advance; the revision from which a branch originated never changes.
CREATE FUNCTION protect_branch_origin() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.id <> OLD.id OR NEW.build_id <> OLD.build_id OR NEW.base_revision_id <> OLD.base_revision_id THEN
    RAISE EXCEPTION 'Immutable branch origin' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER immutable_branch_origin BEFORE UPDATE ON build_branches FOR EACH ROW EXECUTE FUNCTION protect_branch_origin();
CREATE TRIGGER immutable_sku BEFORE UPDATE OR DELETE ON component_skus FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
