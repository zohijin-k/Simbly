-- Reference prices retain one versioned quote; independent private user observations may coexist.
ALTER TABLE price_observations DROP CONSTRAINT price_observations_component_version_id_dataset_version_key;
CREATE UNIQUE INDEX reference_price_version_unique ON price_observations(component_version_id,dataset_version)
WHERE COALESCE(payload->>'priceType','') <> 'UserEntered';
