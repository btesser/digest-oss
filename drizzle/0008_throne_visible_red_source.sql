-- Distinguish explicit readings from the signed-in card and the metrics API.
ALTER TABLE throne_visible_red ADD COLUMN source TEXT NOT NULL DEFAULT 'metrics'
  CHECK (source IN ('metrics', 'android_card'));
